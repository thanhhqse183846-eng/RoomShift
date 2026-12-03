import crypto from "node:crypto";
import type { Database as DatabaseSync } from "../database-contract";
import { hashPassword, verifyPassword } from "../db";
import { getFeatureLabel } from "../format";
import type { Role } from "../schemas";

export class DomainError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly code?: string
  ) {
    super(message);
    this.name = "DomainError";
  }
}

function uid(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function getAllCoordinatorIds(db: DatabaseSync): string[] {
  const rows = db.prepare("SELECT id FROM users WHERE role = 'COORDINATOR'").all() as Array<{ id: string }>;
  return rows.map((r) => r.id);
}

function insertUserNotifications(
  db: DatabaseSync,
  userIds: string[],
  payload: { requestId: string | null; eventType: string; title: string; message: string; createdAt: string }
): void {
  const stmt = db.prepare(
    `INSERT INTO user_notifications (id, user_id, request_id, event_type, title, message, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  for (const userId of userIds) {
    stmt.run(uid("untf"), userId, payload.requestId, payload.eventType, payload.title, payload.message, payload.createdAt);
  }
}

export function authenticateUser(
  db: DatabaseSync,
  email: string,
  password: string
): { id: string; name: string; email: string; role: Role } | null {
  const row = db
    .prepare("SELECT id, name, email, password_hash, role, is_active FROM users WHERE email = ?")
    .get(email.trim().toLowerCase()) as
    | { id: string; name: string; email: string; password_hash: string; role: Role; is_active: number }
    | undefined;

  if (!row) return null;
  if (row.is_active !== 1) return null;
  if (!verifyPassword(password, row.password_hash)) return null;

  if (!row.password_hash.startsWith("scrypt:")) {
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hashPassword(password), row.id);
  }

  return { id: row.id, name: row.name, email: row.email, role: row.role };
}

/** Verify the user's current password and update their stored hash with a fresh scrypt hash. */
export function changeUserPassword(
  db: DatabaseSync,
  userId: string,
  currentPassword: string,
  newPassword: string
): void {
  const row = db
    .prepare("SELECT id, password_hash, is_active FROM users WHERE id = ?")
    .get(userId) as { id: string; password_hash: string; is_active: number } | undefined;

  if (!row) {
    throw new DomainError(404, "Không tìm thấy người dùng", "USER_NOT_FOUND");
  }
  if (row.is_active !== 1) {
    throw new DomainError(403, "Tài khoản đã bị vô hiệu hóa", "ACCOUNT_DISABLED");
  }
  if (!verifyPassword(currentPassword, row.password_hash)) {
    throw new DomainError(400, "Mật khẩu hiện tại không đúng", "INVALID_CURRENT_PASSWORD");
  }
  if (currentPassword === newPassword) {
    throw new DomainError(400, "Mật khẩu mới phải khác mật khẩu hiện tại", "SAME_PASSWORD");
  }

  db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hashPassword(newPassword), row.id);
}

export function getLecturerSessions(db: DatabaseSync, lecturerId: string) {
  return db
    .prepare(
      `SELECT s.id, s.start_time, s.end_time, s.version,
              c.id as class_id, c.code as class_code, c.name as class_name,
              r.id as room_id, r.code as room_code, r.building, r.floor, r.capacity,
              cp.id as campus_id, cp.name as campus_name,
              (SELECT cr.id FROM change_requests cr
               WHERE cr.session_id = s.id AND cr.status IN ('PENDING', 'NEEDS_REVISION')
               LIMIT 1) as open_request_id,
              (SELECT cr.status FROM change_requests cr
               WHERE cr.session_id = s.id AND cr.status IN ('PENDING', 'NEEDS_REVISION')
               LIMIT 1) as open_request_status
       FROM sessions s
       JOIN classes c ON c.id = s.class_id
       JOIN rooms r ON r.id = s.room_id
       JOIN campuses cp ON cp.id = r.campus_id
       WHERE s.lecturer_id = ?
       ORDER BY s.start_time ASC`
    )
    .all(lecturerId);
}

export function createChangeRequest(
  db: DatabaseSync,
  lecturerId: string,
  input: { sessionId: string; reason: string; studentCount: number; requiredFeatures: string[] },
  options?: { referenceNowIso?: string }
) {
  const session = db
    .prepare(
      `SELECT s.id, s.lecturer_id, s.start_time, s.end_time, c.code as class_code, r.code as room_code, u.name as lecturer_name
       FROM sessions s
       JOIN classes c ON c.id = s.class_id
       JOIN rooms r ON r.id = s.room_id
       JOIN users u ON u.id = s.lecturer_id
       WHERE s.id = ?`
    )
    .get(input.sessionId) as
    | {
        id: string;
        lecturer_id: string;
        start_time: string;
        end_time: string;
        class_code: string;
        room_code: string;
        lecturer_name: string;
      }
    | undefined;

  if (!session) {
    throw new DomainError(404, "Không tìm thấy buổi học", "SESSION_NOT_FOUND");
  }
  if (session.lecturer_id !== lecturerId) {
    throw new DomainError(403, "Bạn chỉ được tạo yêu cầu cho buổi học được phân công", "FORBIDDEN");
  }

  // Only trusted callers may inject a clock; HTTP always supplies server time.
  const refMs = Date.parse(options?.referenceNowIso ?? nowIso());
  const startMs = Date.parse(session.start_time);
  if (!Number.isFinite(refMs) || !Number.isFinite(startMs)) {
    throw new DomainError(400, "Thời gian không hợp lệ", "INVALID_TIME");
  }
  if (startMs <= refMs) {
    throw new DomainError(
      409,
      "Buổi học đã diễn ra hoặc đã bắt đầu, không thể tạo yêu cầu đổi phòng",
      "SESSION_ALREADY_STARTED"
    );
  }
  const minLeadHours = getMinLeadHours(db);
  if (minLeadHours > 0 && startMs - refMs < minLeadHours * 3_600_000) {
    throw new DomainError(
      409,
      `Yêu cầu đổi phòng phải gửi trước giờ học tối thiểu ${minLeadHours} giờ`,
      "LEAD_TIME_NOT_MET"
    );
  }

  const reqId = uid("req");
  const ts = nowIso();
  db.exec("BEGIN IMMEDIATE");
  try {
    // Atomic duplicate-open-request check inside write transaction (US-05 concurrency guard)
    const existingOpen = db
      .prepare(
        "SELECT id, status FROM change_requests WHERE session_id = ? AND status IN ('PENDING', 'NEEDS_REVISION')"
      )
      .get(input.sessionId) as { id: string; status: string } | undefined;

    if (existingOpen) {
      throw new DomainError(
        409,
        "Buổi học này đã có yêu cầu đổi phòng đang mở, không thể tạo trùng",
        "DUPLICATE_OPEN_REQUEST"
      );
    }
    db.prepare(
      `INSERT INTO change_requests
       (id, session_id, requester_id, reason, student_count, required_features_json, status, created_at, updated_at, version)
       VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, 1)`
    ).run(
      reqId,
      input.sessionId,
      lecturerId,
      input.reason,
      input.studentCount,
      JSON.stringify(input.requiredFeatures),
      ts,
      ts
    );

    db.prepare(
      "INSERT INTO request_events (id, request_id, actor_id, action, comment, created_at) VALUES (?, ?, ?, 'SUBMITTED', ?, ?)"
    ).run(uid("evt"), reqId, lecturerId, input.reason, ts);

    // US-19: Notify all coordinators when a new room-change request is submitted
    const coordIds = getAllCoordinatorIds(db);
    insertUserNotifications(db, coordIds, {
      requestId: reqId,
      eventType: "REQUEST_SUBMITTED",
      title: `[${session.class_code}] Yêu cầu đổi phòng mới`,
      message: `${session.lecturer_name} gửi yêu cầu đổi phòng ${session.room_code} ngày ${session.start_time.slice(0, 10)} (${session.start_time.slice(11, 16)}–${session.end_time.slice(11, 16)}).`,
      createdAt: ts,
    });

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return getRequestDetail(db, reqId, { id: lecturerId, role: "LECTURER" });
}

export function getLecturerRequests(db: DatabaseSync, lecturerId: string) {
  return db
    .prepare(
      `SELECT cr.*, c.code as class_code, c.name as class_name,
              s.start_time, s.end_time, r.code as current_room_code,
              cp.name as campus_name
       FROM change_requests cr
       JOIN sessions s ON s.id = cr.session_id
       JOIN classes c ON c.id = s.class_id
       JOIN rooms r ON r.id = s.room_id
       JOIN campuses cp ON cp.id = r.campus_id
       WHERE cr.requester_id = ?
       ORDER BY cr.updated_at DESC, cr.rowid DESC`
    )
    .all(lecturerId);
}

export interface RequestDetailRow {
  id: string;
  session_id: string;
  requester_id: string;
  reason: string;
  student_count: number;
  required_features_json: string;
  status: string;
  created_at: string;
  updated_at: string;
  version: number;
  class_id: string;
  lecturer_id: string;
  current_room_id: string;
  start_time: string;
  end_time: string;
  class_code: string;
  class_name: string;
  current_room_code: string;
  current_building: string;
  current_floor: string;
  current_capacity: number;
  campus_id: string;
  campus_name: string;
  requester_name: string;
  claimed_by: string | null;
  claimed_at: string | null;
  claimed_by_name: string | null;
}

export function getRequestDetail(
  db: DatabaseSync,
  requestId: string,
  actor: { id: string; role: Role }
) {
  const row = db
    .prepare(
      `SELECT cr.*,
              s.class_id, s.lecturer_id, s.room_id as current_room_id, s.start_time, s.end_time,
              c.code as class_code, c.name as class_name,
              r.code as current_room_code, r.building as current_building, r.floor as current_floor,
              r.capacity as current_capacity, r.campus_id,
              cp.name as campus_name,
              u.name as requester_name,
              cu.name as claimed_by_name
       FROM change_requests cr
       JOIN sessions s ON s.id = cr.session_id
       JOIN classes c ON c.id = s.class_id
       JOIN rooms r ON r.id = s.room_id
       JOIN campuses cp ON cp.id = r.campus_id
       JOIN users u ON u.id = cr.requester_id
       LEFT JOIN users cu ON cu.id = cr.claimed_by
       WHERE cr.id = ?`
    )
    .get(requestId) as RequestDetailRow | undefined;

  if (!row) {
    throw new DomainError(404, "Không tìm thấy yêu cầu đổi phòng", "REQUEST_NOT_FOUND");
  }
  if (actor.role === "LECTURER" && row.requester_id !== actor.id) {
    throw new DomainError(403, "Không có quyền xem yêu cầu của giảng viên khác", "FORBIDDEN");
  }
  if (actor.role === "STUDENT") {
    throw new DomainError(403, "Sinh viên không có quyền truy cập yêu cầu đổi phòng", "FORBIDDEN");
  }

  const events = db
    .prepare(
      `SELECT re.*, u.name as actor_name, u.role as actor_role
       FROM request_events re
       JOIN users u ON u.id = re.actor_id
       WHERE re.request_id = ?
       ORDER BY re.created_at ASC, re.rowid ASC`
    )
    .all(requestId);

  const roomChanges = db
    .prepare(
      `SELECT rc.*, old_r.code as old_room_code, new_r.code as new_room_code, u.name as approved_by_name
       FROM room_changes rc
       JOIN rooms old_r ON old_r.id = rc.old_room_id
       JOIN rooms new_r ON new_r.id = rc.new_room_id
       JOIN users u ON u.id = rc.approved_by
       WHERE rc.request_id = ?
       ORDER BY rc.applied_at ASC, rc.rowid ASC`
    )
    .all(requestId);

  const roomChange = roomChanges.length > 0 ? roomChanges[roomChanges.length - 1] : null;

  return {
    ...row,
    requiredFeatures: JSON.parse(String(row.required_features_json ?? "[]")) as string[],
    events,
    roomChange,
    roomChanges,
  };
}

export function resubmitChangeRequest(
  db: DatabaseSync,
  lecturerId: string,
  requestId: string,
  input: { reason: string; studentCount: number; requiredFeatures: string[] }
) {
  const ts = nowIso();
  db.exec("BEGIN IMMEDIATE");
  try {
    const existing = db
      .prepare(
        `SELECT cr.id, cr.requester_id, cr.status, cr.claimed_by, s.start_time, c.code as class_code, u.name as lecturer_name
         FROM change_requests cr
         JOIN sessions s ON s.id = cr.session_id
         JOIN classes c ON c.id = s.class_id
         JOIN users u ON u.id = cr.requester_id
         WHERE cr.id = ?`
      )
      .get(requestId) as
      | { id: string; requester_id: string; status: string; claimed_by: string | null; start_time: string; class_code: string; lecturer_name: string }
      | undefined;

    if (!existing) {
      throw new DomainError(404, "Không tìm thấy yêu cầu", "REQUEST_NOT_FOUND");
    }
    if (existing.requester_id !== lecturerId) {
      throw new DomainError(403, "Không có quyền chỉnh sửa yêu cầu này", "FORBIDDEN");
    }
    if (existing.status === "APPROVED") {
      throw new DomainError(409, "Yêu cầu đã duyệt không được phép chỉnh sửa", "ALREADY_APPROVED");
    }
    if (existing.status !== "NEEDS_REVISION") {
      throw new DomainError(409, "Chỉ được bổ sung khi yêu cầu ở trạng thái NEEDS_REVISION", "INVALID_STATUS");
    }
    if (Date.parse(existing.start_time) <= Date.parse(ts)) {
      throw new DomainError(409, "Buổi học đã bắt đầu, không thể gửi lại yêu cầu", "SESSION_ALREADY_STARTED");
    }
    db.prepare(
      `UPDATE change_requests
       SET reason = ?, student_count = ?, required_features_json = ?, status = 'PENDING', updated_at = ?, version = version + 1
       WHERE id = ? AND status = 'NEEDS_REVISION'`
    ).run(input.reason, input.studentCount, JSON.stringify(input.requiredFeatures), ts, requestId);

    db.prepare(
      "INSERT INTO request_events (id, request_id, actor_id, action, comment, created_at) VALUES (?, ?, ?, 'RESUBMITTED', ?, ?)"
    ).run(uid("evt"), requestId, lecturerId, input.reason, ts);

    const coordIds = existing.claimed_by ? [existing.claimed_by] : getAllCoordinatorIds(db);
    insertUserNotifications(db, coordIds, {
      requestId,
      eventType: "REQUEST_RESUBMITTED",
      title: `[${existing.class_code}] Giảng viên đã bổ sung & gửi lại`,
      message: `${existing.lecturer_name} đã cập nhật thông tin và gửi lại yêu cầu đổi phòng cho lớp ${existing.class_code}.`,
      createdAt: ts,
    });

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return getRequestDetail(db, requestId, { id: lecturerId, role: "LECTURER" });
}

export function cancelChangeRequest(
  db: DatabaseSync,
  requestId: string,
  lecturerId: string,
  reason?: string
): { id: string; status: "CANCELLED" } {
  const ts = nowIso();
  const comment = reason?.trim() ?? "";

  db.exec("BEGIN IMMEDIATE");
  try {
    const existing = db
      .prepare(
        `SELECT cr.id, cr.requester_id, cr.status, cr.claimed_by, c.code as class_code, u.name as lecturer_name
         FROM change_requests cr
         JOIN sessions s ON s.id = cr.session_id
         JOIN classes c ON c.id = s.class_id
         JOIN users u ON u.id = cr.requester_id
         WHERE cr.id = ?`
      )
      .get(requestId) as
      | { id: string; requester_id: string; status: string; claimed_by: string | null; class_code: string; lecturer_name: string }
      | undefined;

    if (!existing) {
      throw new DomainError(404, "Không tìm thấy yêu cầu", "REQUEST_NOT_FOUND");
    }
    if (existing.requester_id !== lecturerId) {
      throw new DomainError(403, "Không có quyền hủy yêu cầu này", "FORBIDDEN");
    }
    if (existing.status !== "PENDING" && existing.status !== "NEEDS_REVISION") {
      throw new DomainError(
        409,
        "Chỉ được hủy yêu cầu ở trạng thái PENDING hoặc NEEDS_REVISION",
        "INVALID_STATUS"
      );
    }

    db.prepare(
      `UPDATE change_requests
       SET status = 'CANCELLED', claimed_by = NULL, claimed_at = NULL, updated_at = ?, version = version + 1
       WHERE id = ? AND status IN ('PENDING', 'NEEDS_REVISION')`
    ).run(ts, requestId);

    db.prepare(
      "INSERT INTO request_events (id, request_id, actor_id, action, comment, created_at) VALUES (?, ?, ?, 'CANCELLED', ?, ?)"
    ).run(uid("evt"), requestId, lecturerId, comment, ts);

    db.prepare(
      "INSERT INTO audit_logs (id, actor_id, action, target_type, target_id, detail_json, created_at) VALUES (?, ?, 'REQUEST_WITHDRAWN', 'CHANGE_REQUEST', ?, ?, ?)"
    ).run(uid("audit"), lecturerId, requestId, JSON.stringify({ fromStatus: existing.status, toStatus: "CANCELLED" }), ts);
    const coordIds = existing.claimed_by ? [existing.claimed_by] : getAllCoordinatorIds(db);
    insertUserNotifications(db, coordIds, {
      requestId,
      eventType: "REQUEST_CANCELLED",
      title: `[${existing.class_code}] Giảng viên đã hủy yêu cầu`,
      message: comment
        ? `${existing.lecturer_name} đã hủy yêu cầu đổi phòng lớp ${existing.class_code}. Lý do: ${comment}`
        : `${existing.lecturer_name} đã hủy yêu cầu đổi phòng lớp ${existing.class_code}.`,
      createdAt: ts,
    });

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return { id: requestId, status: "CANCELLED" };
}

// Both public endpoints share one transaction and preserve the established cancel API.
export function withdrawChangeRequest(db: DatabaseSync, lecturerId: string, requestId: string) {
  cancelChangeRequest(db, requestId, lecturerId);
  return getRequestDetail(db, requestId, { id: lecturerId, role: "LECTURER" });
}

export function listCoordinatorRequests(
  db: DatabaseSync,
  filters: { date?: string; campusId?: string; status?: string }
) {
  const conditions: string[] = [];
  const params: Array<string> = [];

  if (filters.status) {
    conditions.push("cr.status = ?");
    params.push(filters.status);
  }
  if (filters.campusId) {
    conditions.push("r.campus_id = ?");
    params.push(filters.campusId);
  }
  if (filters.date) {
    conditions.push("date(s.start_time, '+7 hours') = ?");
    params.push(filters.date);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  return db
    .prepare(
      `SELECT cr.*, c.code as class_code, c.name as class_name,
              s.start_time, s.end_time, r.code as current_room_code,
              cp.id as campus_id, cp.name as campus_name, u.name as requester_name,
              cu.name as claimed_by_name
       FROM change_requests cr
       JOIN sessions s ON s.id = cr.session_id
       JOIN classes c ON c.id = s.class_id
       JOIN rooms r ON r.id = s.room_id
       JOIN campuses cp ON cp.id = r.campus_id
       JOIN users u ON u.id = cr.requester_id
       LEFT JOIN users cu ON cu.id = cr.claimed_by
       ${where}
       ORDER BY CASE cr.status WHEN 'PENDING' THEN 0 WHEN 'NEEDS_REVISION' THEN 1 ELSE 2 END,
                julianday(s.start_time) ASC,
                cr.created_at ASC,
                cr.rowid ASC,
                cr.id ASC`
    )
    .all(...params);
}

export function findEligibleRooms(db: DatabaseSync, requestId: string) {
  const reqRow = db
    .prepare(
      `SELECT cr.id, cr.student_count, cr.required_features_json,
              s.id as session_id, s.room_id as current_room_id, s.start_time, s.end_time,
              r.campus_id
       FROM change_requests cr
       JOIN sessions s ON s.id = cr.session_id
       JOIN rooms r ON r.id = s.room_id
       WHERE cr.id = ?`
    )
    .get(requestId) as
    | {
        id: string;
        student_count: number;
        required_features_json: string;
        session_id: string;
        current_room_id: string;
        start_time: string;
        end_time: string;
        campus_id: string;
      }
    | undefined;

  if (!reqRow) {
    throw new DomainError(404, "Không tìm thấy yêu cầu", "REQUEST_NOT_FOUND");
  }

  const requiredFeatures = JSON.parse(reqRow.required_features_json || "[]") as string[];

  const candidateRooms = db
    .prepare(
      `SELECT r.*, cp.name as campus_name
       FROM rooms r
       JOIN campuses cp ON cp.id = r.campus_id
       WHERE r.campus_id = ?
         AND r.id != ?
         AND r.is_active = 1
         AND cp.is_active = 1
         AND r.capacity >= ?
         AND NOT EXISTS (
           SELECT 1 FROM sessions s2
           WHERE s2.room_id = r.id
             AND s2.id != ?
             AND julianday(s2.start_time) < julianday(?)
             AND julianday(s2.end_time) > julianday(?)
         )
         AND NOT EXISTS (
           SELECT 1 FROM room_maintenance rm
           WHERE rm.room_id = r.id
             AND julianday(rm.start_time) < julianday(?)
             AND julianday(rm.end_time) > julianday(?)
         )
         AND NOT EXISTS (
           SELECT 1 FROM room_maintenances m
           WHERE m.room_id = r.id
             AND m.is_active = 1
             AND julianday(m.start_time) < julianday(?)
             AND julianday(m.end_time) > julianday(?)
         )
       ORDER BY r.capacity ASC, r.code ASC`
    )
    .all(
      reqRow.campus_id,
      reqRow.current_room_id,
      reqRow.student_count,
      reqRow.session_id,
      reqRow.end_time,
      reqRow.start_time,
      reqRow.end_time,
      reqRow.start_time,
      reqRow.end_time,
      reqRow.start_time
    ) as Array<{ id: string; code: string; building: string; floor: string; capacity: number; campus_name: string }>;

  const getFeatures = db.prepare("SELECT feature_code, feature_label FROM room_features WHERE room_id = ?");

  return candidateRooms
    .map((room) => {
      const feats = getFeatures.all(room.id) as Array<{ feature_code: string; feature_label: string }>;
      const codes = new Set(feats.map((f) => f.feature_code));
      const meetsFeatures = requiredFeatures.every((reqCode) => codes.has(reqCode));
      return meetsFeatures ? { ...room, features: feats } : null;
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);
}

export function approveChangeRequest(
  db: DatabaseSync,
  coordinatorId: string,
  requestId: string,
  targetRoomId: string,
  options?: { referenceNowIso?: string }
) {
  let createdRoomChangeId: string | null = null;
  let idempotentReturn = false;

  db.exec("BEGIN IMMEDIATE");
  try {
    const reqRow = db
      .prepare(
        `SELECT cr.id, cr.requester_id, cr.status, cr.student_count, cr.required_features_json,
                cr.claimed_by, cu.name as claimed_by_name,
                s.id as session_id, s.class_id, s.room_id as current_room_id, s.start_time, s.end_time,
                r.campus_id as current_campus_id, r.code as old_room_code,
                c.code as class_code
         FROM change_requests cr
         JOIN sessions s ON s.id = cr.session_id
         JOIN rooms r ON r.id = s.room_id
         JOIN classes c ON c.id = s.class_id
         LEFT JOIN users cu ON cu.id = cr.claimed_by
         WHERE cr.id = ?`
      )
      .get(requestId) as
      | {
          id: string;
          requester_id: string;
          status: string;
          student_count: number;
          required_features_json: string;
          claimed_by: string | null;
          claimed_by_name: string | null;
          session_id: string;
          class_id: string;
          current_room_id: string;
          start_time: string;
          end_time: string;
          current_campus_id: string;
          old_room_code: string;
          class_code: string;
        }
      | undefined;

    if (!reqRow) {
      throw new DomainError(404, "Không tìm thấy yêu cầu", "REQUEST_NOT_FOUND");
    }

    // US-10: Block overlapping approval if claimed by another coordinator
    if (reqRow.claimed_by && reqRow.claimed_by !== coordinatorId) {
      throw new DomainError(
        409,
        `Yêu cầu này đang được xử lý bởi ${reqRow.claimed_by_name ?? "điều phối viên khác"}, không thể duyệt chồng`,
        "CLAIMED_BY_OTHER"
      );
    }

    // Idempotency check: if already APPROVED for the same target room, return cleanly without duplicate RoomChange
    if (reqRow.status === "APPROVED") {
      const existingRc = db
        .prepare(
          "SELECT id, new_room_id FROM room_changes WHERE request_id = ? ORDER BY applied_at DESC, rowid DESC LIMIT 1"
        )
        .get(requestId) as { id: string; new_room_id: string } | undefined;

      if (existingRc && existingRc.new_room_id === targetRoomId) {
        db.exec("COMMIT");
        idempotentReturn = true;
      } else {
        throw new DomainError(409, "Yêu cầu này đã được duyệt trước đó", "ALREADY_APPROVED");
      }
    }

    if (!idempotentReturn) {
      if (reqRow.status === "EXPIRED") {
        throw new DomainError(409, "Yêu cầu đã hết hạn (EXPIRED), không thể duyệt", "REQUEST_EXPIRED");
      }
      if (reqRow.status !== "PENDING") {
        throw new DomainError(409, "Chỉ được duyệt yêu cầu ở trạng thái PENDING", "INVALID_STATUS");
      }
      if (options?.referenceNowIso) {
        const refMs = Date.parse(options.referenceNowIso);
        const startMs = Date.parse(reqRow.start_time);
        if (!Number.isNaN(refMs) && !Number.isNaN(startMs) && startMs <= refMs) {
          throw new DomainError(
            409,
            "Buổi học đã bắt đầu hoặc đã qua, không thể duyệt đổi phòng",
            "SESSION_ALREADY_STARTED"
          );
        }
      }

      const targetRoom = db
        .prepare("SELECT id, code, campus_id, capacity, is_active FROM rooms WHERE id = ?")
        .get(targetRoomId) as
        | { id: string; code: string; campus_id: string; capacity: number; is_active: number }
        | undefined;

      if (!targetRoom || targetRoom.is_active !== 1) {
        throw new DomainError(409, "Phòng đích không tồn tại hoặc đã ngừng hoạt động", "ROOM_INACTIVE");
      }
      if (targetRoom.id === reqRow.current_room_id) {
        throw new DomainError(409, "Phòng mới phải khác phòng hiện tại", "SAME_ROOM");
      }
      if (targetRoom.campus_id !== reqRow.current_campus_id) {
        throw new DomainError(409, "Phòng mới phải cùng cơ sở với buổi học", "DIFFERENT_CAMPUS");
      }
      if (targetRoom.capacity < reqRow.student_count) {
        throw new DomainError(409, "Phòng mới không đủ sức chứa cho sĩ số lớp", "INSUFFICIENT_CAPACITY");
      }

      const requiredFeatures = JSON.parse(reqRow.required_features_json || "[]") as string[];
      if (requiredFeatures.length > 0) {
        const roomFeats = db
          .prepare("SELECT feature_code FROM room_features WHERE room_id = ?")
          .all(targetRoomId) as Array<{ feature_code: string }>;
        const codeSet = new Set(roomFeats.map((f) => f.feature_code));
        if (!requiredFeatures.every((f) => codeSet.has(f))) {
          throw new DomainError(409, "Phòng mới không đáp ứng đủ thiết bị bắt buộc", "MISSING_FEATURES");
        }
      }

      // Re-check schedule conflict at exact confirmation time
      const conflict = db
        .prepare(
          `SELECT id FROM sessions
           WHERE room_id = ?
             AND id != ?
             AND julianday(start_time) < julianday(?)
             AND julianday(end_time) > julianday(?)
           LIMIT 1`
        )
        .get(targetRoomId, reqRow.session_id, reqRow.end_time, reqRow.start_time) as
        | { id: string }
        | undefined;

      if (conflict) {
        throw new DomainError(
          409,
          "Phòng vừa được bố trí cho buổi học khác trùng giờ. Vui lòng chọn phòng khác.",
          "ROOM_CONFLICT"
        );
      }

      const maintenanceConflict = db
        .prepare(
          `SELECT id FROM room_maintenance
           WHERE room_id = ?
             AND julianday(start_time) < julianday(?)
             AND julianday(end_time) > julianday(?)
           LIMIT 1`
        )
        .get(targetRoomId, reqRow.end_time, reqRow.start_time) as { id: string } | undefined;

      if (maintenanceConflict) {
        throw new DomainError(
          409,
          "Phòng đang trong lịch bảo trì vào khung giờ này",
          "ROOM_UNDER_MAINTENANCE"
        );
      }

      // US-23: Re-check maintenance conflict at confirmation time
      const maintConflict = db
        .prepare(
          `SELECT id, reason FROM room_maintenances
           WHERE room_id = ?
             AND is_active = 1
             AND julianday(start_time) < julianday(?)
             AND julianday(end_time) > julianday(?)
           LIMIT 1`
        )
        .get(targetRoomId, reqRow.end_time, reqRow.start_time) as { id: string; reason: string } | undefined;

      if (maintConflict) {
        throw new DomainError(
          409,
          `Phòng đích đang có lịch bảo trì trong khung giờ này (${maintConflict.reason}). Vui lòng chọn phòng khác.`,
          "ROOM_UNDER_MAINTENANCE"
        );
      }

      const ts = nowIso();
      const rcId = uid("rc");
      createdRoomChangeId = rcId;

      db.prepare("UPDATE sessions SET room_id = ?, version = version + 1 WHERE id = ?").run(
        targetRoomId,
        reqRow.session_id
      );

      db.prepare(
        `INSERT INTO room_changes
         (id, request_id, session_id, old_room_id, new_room_id, approved_by, applied_at, start_time, end_time)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        rcId,
        requestId,
        reqRow.session_id,
        reqRow.current_room_id,
        targetRoomId,
        coordinatorId,
        ts,
        reqRow.start_time,
        reqRow.end_time
      );

      db.prepare(
        "UPDATE change_requests SET status = 'APPROVED', claimed_by = NULL, claimed_at = NULL, updated_at = ?, version = version + 1 WHERE id = ?"
      ).run(ts, requestId);

      db.prepare(
        "INSERT INTO request_events (id, request_id, actor_id, action, comment, created_at) VALUES (?, ?, ?, 'APPROVED', ?, ?)"
      ).run(
        uid("evt"),
        requestId,
        coordinatorId,
        `Duyệt đổi từ ${reqRow.old_room_code} sang ${targetRoom.code}`,
        ts
      );

      db.prepare(
        "INSERT INTO outbox (id, room_change_id, status, attempts, created_at) VALUES (?, ?, 'PENDING', 0, ?)"
      ).run(uid("obx"), rcId, ts);

      // US-19: Notify lecturer that request was approved
      insertUserNotifications(db, [reqRow.requester_id], {
        requestId,
        eventType: "REQUEST_APPROVED",
        title: `[${reqRow.class_code}] Yêu cầu đổi phòng đã được duyệt`,
        message: `Buổi học lớp ${reqRow.class_code} ngày ${reqRow.start_time.slice(0, 10)} (${reqRow.start_time.slice(11, 16)}–${reqRow.end_time.slice(11, 16)}) đã được duyệt đổi từ ${reqRow.old_room_code} sang ${targetRoom.code}.`,
        createdAt: ts,
      });

      db.exec("COMMIT");
    }
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // Ignore if not in transaction
    }
    throw err;
  }

  // Dispatch outbox outside the approval transaction so notification failures never roll back approved schedule
  if (createdRoomChangeId || idempotentReturn) {
    processOutbox(db);
  }

  return getRequestDetail(db, requestId, { id: coordinatorId, role: "COORDINATOR" });
}

export function requestRevision(
  db: DatabaseSync,
  coordinatorId: string,
  requestId: string,
  comment: string
) {
  const ts = nowIso();
  db.exec("BEGIN IMMEDIATE");
  try {
    const existing = db
      .prepare(
        `SELECT cr.id, cr.requester_id, cr.status, cr.claimed_by, cu.name as claimed_by_name, c.code as class_code
         FROM change_requests cr
         JOIN sessions s ON s.id = cr.session_id
         JOIN classes c ON c.id = s.class_id
         LEFT JOIN users cu ON cu.id = cr.claimed_by
         WHERE cr.id = ?`
      )
      .get(requestId) as
      | {
          id: string;
          requester_id: string;
          status: string;
          claimed_by: string | null;
          claimed_by_name: string | null;
          class_code: string;
        }
      | undefined;

    if (!existing) {
      throw new DomainError(404, "Không tìm thấy yêu cầu", "REQUEST_NOT_FOUND");
    }
    if (existing.claimed_by && existing.claimed_by !== coordinatorId) {
      throw new DomainError(
        409,
        `Yêu cầu này đang được xử lý bởi ${existing.claimed_by_name ?? "điều phối viên khác"}, không thể thao tác chồng`,
        "CLAIMED_BY_OTHER"
      );
    }
    if (existing.status !== "PENDING") {
      throw new DomainError(409, "Chỉ được yêu cầu bổ sung khi trạng thái là PENDING", "INVALID_STATUS");
    }

    db.prepare(
      "UPDATE change_requests SET status = 'NEEDS_REVISION', updated_at = ?, version = version + 1 WHERE id = ?"
    ).run(ts, requestId);

    db.prepare(
      "INSERT INTO request_events (id, request_id, actor_id, action, comment, created_at) VALUES (?, ?, ?, 'REQUESTED_REVISION', ?, ?)"
    ).run(uid("evt"), requestId, coordinatorId, comment, ts);

    // US-19: Notify lecturer that request needs revision
    insertUserNotifications(db, [existing.requester_id], {
      requestId,
      eventType: "REQUEST_NEEDS_REVISION",
      title: `[${existing.class_code}] Yêu cầu đổi phòng cần bổ sung`,
      message: `Điều phối viên yêu cầu bổ sung thông tin cho lớp ${existing.class_code}: ${comment}`,
      createdAt: ts,
    });

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return getRequestDetail(db, requestId, { id: coordinatorId, role: "COORDINATOR" });
}

export function rejectChangeRequest(
  db: DatabaseSync,
  coordinatorId: string,
  requestId: string,
  reason: string
) {
  // US-15: Enforce system configuration switch before rejecting
  const settings = getSystemSettings(db);
  if (!settings.allowReject) {
    throw new DomainError(
      403,
      "Chức năng từ chối yêu cầu hiện đang tắt theo cấu hình hệ thống",
      "REJECT_DISABLED"
    );
  }

  const ts = nowIso();
  db.exec("BEGIN IMMEDIATE");
  try {
    const existing = db
      .prepare(
        `SELECT cr.id, cr.requester_id, cr.status, cr.claimed_by, cu.name as claimed_by_name, c.code as class_code
         FROM change_requests cr
         JOIN sessions s ON s.id = cr.session_id
         JOIN classes c ON c.id = s.class_id
         LEFT JOIN users cu ON cu.id = cr.claimed_by
         WHERE cr.id = ?`
      )
      .get(requestId) as
      | {
          id: string;
          requester_id: string;
          status: string;
          claimed_by: string | null;
          claimed_by_name: string | null;
          class_code: string;
        }
      | undefined;

    if (!existing) {
      throw new DomainError(404, "Không tìm thấy yêu cầu", "REQUEST_NOT_FOUND");
    }
    if (existing.claimed_by && existing.claimed_by !== coordinatorId) {
      throw new DomainError(
        409,
        `Yêu cầu này đang được xử lý bởi ${existing.claimed_by_name ?? "điều phối viên khác"}, không thể thao tác chồng`,
        "CLAIMED_BY_OTHER"
      );
    }
    if (existing.status !== "PENDING") {
      throw new DomainError(409, "Chỉ được từ chối yêu cầu ở trạng thái PENDING", "INVALID_STATUS");
    }

    db.prepare(
      "UPDATE change_requests SET status = 'REJECTED', claimed_by = NULL, claimed_at = NULL, updated_at = ?, version = version + 1 WHERE id = ?"
    ).run(ts, requestId);

    db.prepare(
      "INSERT INTO request_events (id, request_id, actor_id, action, comment, created_at) VALUES (?, ?, ?, 'REJECTED', ?, ?)"
    ).run(uid("evt"), requestId, coordinatorId, reason, ts);

    // US-19: Notify lecturer that request was rejected
    insertUserNotifications(db, [existing.requester_id], {
      requestId,
      eventType: "REQUEST_REJECTED",
      title: `[${existing.class_code}] Yêu cầu đổi phòng bị từ chối`,
      message: `Yêu cầu đổi phòng lớp ${existing.class_code} bị từ chối. Lý do: ${reason}`,
      createdAt: ts,
    });

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return getRequestDetail(db, requestId, { id: coordinatorId, role: "COORDINATOR" });
}

// ============================================================================
// US-10: Coordinator Claim & Release Request
// ============================================================================

export function claimChangeRequest(
  db: DatabaseSync,
  coordinatorId: string,
  requestId: string
) {
  const ts = nowIso();
  db.exec("BEGIN IMMEDIATE");
  try {
    const existing = db
      .prepare(
        `SELECT cr.id, cr.status, cr.claimed_by, cu.name as claimed_by_name
         FROM change_requests cr
         LEFT JOIN users cu ON cu.id = cr.claimed_by
         WHERE cr.id = ?`
      )
      .get(requestId) as
      | { id: string; status: string; claimed_by: string | null; claimed_by_name: string | null }
      | undefined;

    if (!existing) {
      throw new DomainError(404, "Không tìm thấy yêu cầu", "REQUEST_NOT_FOUND");
    }
    if (existing.status !== "PENDING" && existing.status !== "NEEDS_REVISION") {
      throw new DomainError(
        409,
        "Chỉ có thể nhận xử lý yêu cầu đang mở (PENDING hoặc NEEDS_REVISION)",
        "INVALID_STATUS"
      );
    }
    if (existing.claimed_by && existing.claimed_by !== coordinatorId) {
      throw new DomainError(
        409,
        `Yêu cầu đang được xử lý bởi ${existing.claimed_by_name ?? "điều phối viên khác"}`,
        "ALREADY_CLAIMED"
      );
    }

    if (existing.claimed_by !== coordinatorId) {
      db.prepare(
        `UPDATE change_requests
         SET claimed_by = ?, claimed_at = ?, updated_at = ?, version = version + 1
         WHERE id = ? AND (claimed_by IS NULL OR claimed_by = ?)`
      ).run(coordinatorId, ts, ts, requestId, coordinatorId);

      db.prepare(
        "INSERT INTO request_events (id, request_id, actor_id, action, comment, created_at) VALUES (?, ?, ?, 'CLAIMED', ?, ?)"
      ).run(uid("evt"), requestId, coordinatorId, "Nhận xử lý yêu cầu", ts);
    }

    db.exec("COMMIT");
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // Ignore if not in transaction
    }
    throw err;
  }

  return getRequestDetail(db, requestId, { id: coordinatorId, role: "COORDINATOR" });
}

export function releaseChangeRequest(
  db: DatabaseSync,
  coordinatorId: string,
  requestId: string
) {
  const ts = nowIso();
  db.exec("BEGIN IMMEDIATE");
  try {
    const existing = db
      .prepare(
        `SELECT cr.id, cr.status, cr.claimed_by, cu.name as claimed_by_name
         FROM change_requests cr
         LEFT JOIN users cu ON cu.id = cr.claimed_by
         WHERE cr.id = ?`
      )
      .get(requestId) as
      | { id: string; status: string; claimed_by: string | null; claimed_by_name: string | null }
      | undefined;

    if (!existing) {
      throw new DomainError(404, "Không tìm thấy yêu cầu", "REQUEST_NOT_FOUND");
    }
    if (existing.claimed_by && existing.claimed_by !== coordinatorId) {
      throw new DomainError(
        403,
        `Chỉ ${existing.claimed_by_name ?? "người đang nhận xử lý"} mới có thể trả lại yêu cầu này`,
        "CLAIMED_BY_OTHER"
      );
    }

    if (existing.claimed_by === coordinatorId) {
      db.prepare(
        `UPDATE change_requests
         SET claimed_by = NULL, claimed_at = NULL, updated_at = ?, version = version + 1
         WHERE id = ? AND claimed_by = ?`
      ).run(ts, requestId, coordinatorId);

      db.prepare(
        "INSERT INTO request_events (id, request_id, actor_id, action, comment, created_at) VALUES (?, ?, ?, 'RELEASED', ?, ?)"
      ).run(uid("evt"), requestId, coordinatorId, "Trả lại yêu cầu để điều phối viên khác nhận xử lý", ts);
    }

    db.exec("COMMIT");
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // Ignore if not in transaction
    }
    throw err;
  }

  return getRequestDetail(db, requestId, { id: coordinatorId, role: "COORDINATOR" });
}

export function processOutbox(
  db: DatabaseSync,
  options?: { simulateFailure?: boolean }
): { processed: number; failed: number } {
  const pendingRows = db
    .prepare("SELECT id, room_change_id, attempts FROM outbox WHERE status IN ('PENDING', 'FAILED')")
    .all() as Array<{ id: string; room_change_id: string; attempts: number }>;

  let processed = 0;
  let failed = 0;

  for (const obx of pendingRows) {
    try {
      if (options?.simulateFailure) {
        throw new Error("Simulated notification transport failure");
      }

      const rc = db
        .prepare(
          `SELECT rc.id, rc.session_id, rc.start_time, rc.end_time,
                  s.class_id, c.code as class_code,
                  old_r.code as old_room_code, new_r.code as new_room_code
           FROM room_changes rc
           JOIN sessions s ON s.id = rc.session_id
           JOIN classes c ON c.id = s.class_id
           JOIN rooms old_r ON old_r.id = rc.old_room_id
           JOIN rooms new_r ON new_r.id = rc.new_room_id
           WHERE rc.id = ?`
        )
        .get(obx.room_change_id) as
        | {
            id: string;
            session_id: string;
            start_time: string;
            end_time: string;
            class_id: string;
            class_code: string;
            old_room_code: string;
            new_room_code: string;
          }
        | undefined;

      if (!rc) continue;

      const students = db
        .prepare("SELECT student_id FROM enrollments WHERE class_id = ?")
        .all(rc.class_id) as Array<{ student_id: string }>;

      const dateStr = rc.start_time.slice(0, 10);
      const timeRange = `${rc.start_time.slice(11, 16)} - ${rc.end_time.slice(11, 16)}`;
      const title = `[${rc.class_code}] Đổi phòng học: ${rc.old_room_code} → ${rc.new_room_code}`;
      const message = `Lớp ${rc.class_code} ngày ${dateStr} (${timeRange}) đổi từ phòng ${rc.old_room_code} sang phòng ${rc.new_room_code}.`;
      const ts = nowIso();

      db.exec("BEGIN IMMEDIATE");
      try {
        const insertNotif = db.prepare(
          `INSERT OR IGNORE INTO notifications (id, room_change_id, user_id, title, message, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        );
        for (const st of students) {
          insertNotif.run(uid("ntf"), rc.id, st.student_id, title, message, ts);
        }
        db.prepare("UPDATE outbox SET status = 'SENT', last_error = NULL WHERE id = ?").run(obx.id);
        db.exec("COMMIT");
        processed += 1;
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    } catch (err) {
      failed += 1;
      const retryAt = new Date(Date.now() + 60_000).toISOString();
      db.prepare(
        "UPDATE outbox SET status = 'FAILED', attempts = attempts + 1, next_retry_at = ?, last_error = ? WHERE id = ?"
      ).run(retryAt, err instanceof Error ? err.message : "Unknown error", obx.id);
    }
  }

  return { processed, failed };
}

export function getStudentSessions(db: DatabaseSync, studentId: string) {
  return db
    .prepare(
      `SELECT s.id, s.start_time, s.end_time, s.version,
              c.id as class_id, c.code as class_code, c.name as class_name,
              u.name as lecturer_name,
              r.id as current_room_id, r.code as current_room_code, r.building, r.floor,
              cp.id as campus_id, cp.name as campus_name,
              (SELECT COUNT(*) FROM room_changes rc WHERE rc.session_id = s.id) as change_count,
              (SELECT old_r.code FROM room_changes rc
               JOIN rooms old_r ON old_r.id = rc.old_room_id
               WHERE rc.session_id = s.id
               ORDER BY rc.applied_at DESC, rc.rowid DESC LIMIT 1) as last_old_room_code
       FROM sessions s
       JOIN enrollments e ON e.class_id = s.class_id AND e.student_id = ?
       JOIN classes c ON c.id = s.class_id
       JOIN users u ON u.id = s.lecturer_id
       JOIN rooms r ON r.id = s.room_id
       JOIN campuses cp ON cp.id = r.campus_id
       ORDER BY s.start_time ASC`
    )
    .all(studentId);
}

export function getStudentSessionDetail(db: DatabaseSync, studentId: string, sessionId: string) {
  const session = db
    .prepare(
      `SELECT s.id, s.class_id, s.start_time, s.end_time, s.version,
              c.code as class_code, c.name as class_name,
              u.name as lecturer_name,
              r.id as current_room_id, r.code as current_room_code, r.building, r.floor, r.capacity,
              cp.id as campus_id, cp.name as campus_name, cp.address as campus_address
       FROM sessions s
       JOIN classes c ON c.id = s.class_id
       JOIN users u ON u.id = s.lecturer_id
       JOIN rooms r ON r.id = s.room_id
       JOIN campuses cp ON cp.id = r.campus_id
       WHERE s.id = ?`
    )
    .get(sessionId) as Record<string, unknown> | undefined;

  if (!session) {
    throw new DomainError(404, "Không tìm thấy buổi học", "SESSION_NOT_FOUND");
  }

  const enrolled = db
    .prepare("SELECT id FROM enrollments WHERE class_id = ? AND student_id = ?")
    .get(String(session.class_id), studentId);

  if (!enrolled) {
    throw new DomainError(403, "Bạn không thuộc lớp học của buổi này", "FORBIDDEN");
  }

  const changes = db
    .prepare(
      `SELECT rc.*,
              old_r.code as old_room_code, old_r.floor as old_room_floor,
              new_r.code as new_room_code, new_r.floor as new_room_floor
       FROM room_changes rc
       JOIN rooms old_r ON old_r.id = rc.old_room_id
       JOIN rooms new_r ON new_r.id = rc.new_room_id
       WHERE rc.session_id = ?
       ORDER BY rc.applied_at DESC, rc.rowid DESC`
    )
    .all(sessionId);

  const mapAsset = db
    .prepare(
      `SELECT * FROM map_assets
       WHERE campus_id = ? AND building = ? AND floor = ?`
    )
    .get(String(session.campus_id), String(session.building), String(session.floor)) as
    | { svg_or_image_url: string; directions_text: string }
    | undefined;

  return {
    ...session,
    changes,
    changeCount: changes.length,
    mapAsset: mapAsset ?? null,
    fallbackDetails: {
      campusName: String(session.campus_name),
      campusAddress: String(session.campus_address),
      building: String(session.building),
      floor: String(session.floor),
      roomCode: String(session.current_room_code),
    },
    fallbackLocation: `${String(session.campus_name)} (${String(session.campus_address)}) — ${String(session.building)}, ${String(session.floor)}, Phòng ${String(session.current_room_code)}`,
  };
}

export function getStudentNotifications(db: DatabaseSync, studentId: string) {
  return db
    .prepare(
      `SELECT n.*, rc.session_id, rc.old_room_id, rc.new_room_id,
              old_r.code as old_room_code, new_r.code as new_room_code
       FROM notifications n
       JOIN room_changes rc ON rc.id = n.room_change_id
       JOIN rooms old_r ON old_r.id = rc.old_room_id
       JOIN rooms new_r ON new_r.id = rc.new_room_id
       WHERE n.user_id = ?
       ORDER BY n.created_at DESC, n.rowid DESC`
    )
    .all(studentId);
}

export function markNotificationRead(db: DatabaseSync, studentId: string, notificationId: string) {
  const notif = db
    .prepare("SELECT id, user_id, read_at FROM notifications WHERE id = ?")
    .get(notificationId) as { id: string; user_id: string; read_at: string | null } | undefined;

  if (!notif) {
    throw new DomainError(404, "Không tìm thấy thông báo", "NOT_FOUND");
  }
  if (notif.user_id !== studentId) {
    throw new DomainError(403, "Không có quyền thao tác thông báo của người khác", "FORBIDDEN");
  }

  const readAt = notif.read_at ?? nowIso();
  db.prepare("UPDATE notifications SET read_at = ? WHERE id = ?").run(readAt, notificationId);
  return { id: notificationId, read_at: readAt };
}

// ============================================================================
// US-19: Role Notifications (Lecturer & Coordinator)
// ============================================================================

export function getUserNotifications(db: DatabaseSync, userId: string) {
  return db
    .prepare(
      `SELECT id, user_id, request_id, event_type, title, message, created_at, read_at
       FROM user_notifications
       WHERE user_id = ?
       ORDER BY created_at DESC, rowid DESC`
    )
    .all(userId);
}

export function markUserNotificationRead(db: DatabaseSync, userId: string, notificationId: string) {
  const notif = db
    .prepare("SELECT id, user_id, read_at FROM user_notifications WHERE id = ?")
    .get(notificationId) as { id: string; user_id: string; read_at: string | null } | undefined;

  if (!notif) {
    throw new DomainError(404, "Không tìm thấy thông báo", "NOT_FOUND");
  }
  if (notif.user_id !== userId) {
    throw new DomainError(403, "Không có quyền thao tác thông báo của người khác", "FORBIDDEN");
  }

  const readAt = notif.read_at ?? nowIso();
  db.prepare("UPDATE user_notifications SET read_at = ? WHERE id = ?").run(readAt, notificationId);
  return { id: notificationId, read_at: readAt };
}

// ============================================================================
// US-22: Admin Management of Campuses, Buildings, Floors, Rooms & Features
// ============================================================================

export function listAdminCampuses(db: DatabaseSync) {
  return db
    .prepare(
      `SELECT cp.*,
              (SELECT COUNT(*) FROM rooms r WHERE r.campus_id = cp.id AND r.is_active = 1) as active_room_count,
              (SELECT COUNT(*) FROM rooms r WHERE r.campus_id = cp.id) as total_room_count
       FROM campuses cp
       ORDER BY cp.is_active DESC, cp.name ASC`
    )
    .all();
}

export function createCampus(db: DatabaseSync, input: { name: string; address: string }) {
  const id = uid("cmp");
  db.prepare("INSERT INTO campuses (id, name, address, is_active) VALUES (?, ?, ?, 1)").run(
    id,
    input.name,
    input.address
  );
  return db.prepare("SELECT * FROM campuses WHERE id = ?").get(id);
}

export function updateCampus(db: DatabaseSync, campusId: string, input: { name: string; address: string }) {
  const existing = db.prepare("SELECT id FROM campuses WHERE id = ?").get(campusId);
  if (!existing) {
    throw new DomainError(404, "Không tìm thấy cơ sở", "CAMPUS_NOT_FOUND");
  }
  db.prepare("UPDATE campuses SET name = ?, address = ? WHERE id = ?").run(
    input.name,
    input.address,
    campusId
  );
  return db.prepare("SELECT * FROM campuses WHERE id = ?").get(campusId);
}

export function setCampusActive(
  db: DatabaseSync,
  campusId: string,
  isActive: boolean,
  referenceNowIso?: string
) {
  const campus = db.prepare("SELECT id, name, is_active FROM campuses WHERE id = ?").get(campusId) as
    | { id: string; name: string; is_active: number }
    | undefined;
  if (!campus) {
    throw new DomainError(404, "Không tìm thấy cơ sở", "CAMPUS_NOT_FOUND");
  }

  if (!isActive) {
    const now = referenceNowIso ?? nowIso();
    const futureSession = db
      .prepare(
        `SELECT COUNT(*) as cnt
         FROM sessions s
         JOIN rooms r ON r.id = s.room_id
         WHERE r.campus_id = ? AND s.end_time > ?`
      )
      .get(campusId, now) as { cnt: number };

    if (futureSession.cnt > 0) {
      throw new DomainError(
        409,
        `Không thể vô hiệu hóa cơ sở "${campus.name}" vì còn ${futureSession.cnt} buổi học sắp diễn ra thuộc cơ sở này.`,
        "CAMPUS_HAS_FUTURE_SESSIONS"
      );
    }

    const futureChange = db
      .prepare(
        `SELECT COUNT(*) as cnt
         FROM room_changes rc
         JOIN rooms r ON r.id = rc.new_room_id
         WHERE r.campus_id = ? AND rc.end_time > ?`
      )
      .get(campusId, now) as { cnt: number };

    if (futureChange.cnt > 0) {
      throw new DomainError(
        409,
        `Không thể vô hiệu hóa cơ sở "${campus.name}" vì còn ${futureChange.cnt} lịch đổi phòng đã duyệt trong tương lai.`,
        "CAMPUS_HAS_FUTURE_ROOM_CHANGES"
      );
    }
  }

  db.prepare("UPDATE campuses SET is_active = ? WHERE id = ?").run(isActive ? 1 : 0, campusId);
  return db.prepare("SELECT * FROM campuses WHERE id = ?").get(campusId);
}

export function listAdminRooms(db: DatabaseSync, filters?: { campusId?: string; includeInactive?: boolean }) {
  const conditions: string[] = [];
  const params: string[] = [];

  if (filters?.campusId) {
    conditions.push("r.campus_id = ?");
    params.push(filters.campusId);
  }
  if (filters?.includeInactive === false) {
    conditions.push("r.is_active = 1");
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const rooms = db
    .prepare(
      `SELECT r.*, cp.name as campus_name, cp.is_active as campus_is_active
       FROM rooms r
       JOIN campuses cp ON cp.id = r.campus_id
       ${where}
       ORDER BY r.is_active DESC, cp.name ASC, r.building ASC, r.floor ASC, r.code ASC`
    )
    .all(...params) as Array<{
    id: string;
    code: string;
    campus_id: string;
    campus_name: string;
    campus_is_active: number;
    building: string;
    floor: string;
    capacity: number;
    is_active: number;
  }>;

  const getFeatures = db.prepare("SELECT feature_code, feature_label FROM room_features WHERE room_id = ?");
  return rooms.map((room) => ({
    ...room,
    features: getFeatures.all(room.id) as Array<{ feature_code: string; feature_label: string }>,
  }));
}

export function createRoom(
  db: DatabaseSync,
  input: {
    code: string;
    campusId: string;
    building: string;
    floor: string;
    capacity: number;
    features: string[];
  }
) {
  const campus = db.prepare("SELECT id, is_active FROM campuses WHERE id = ?").get(input.campusId) as
    | { id: string; is_active: number }
    | undefined;
  if (!campus) {
    throw new DomainError(404, "Cơ sở không tồn tại", "CAMPUS_NOT_FOUND");
  }
  if (campus.is_active !== 1) {
    throw new DomainError(409, "Không thể thêm phòng vào cơ sở đã ngừng hoạt động", "CAMPUS_INACTIVE");
  }

  const dup = db
    .prepare("SELECT id FROM rooms WHERE campus_id = ? AND lower(code) = lower(?)")
    .get(input.campusId, input.code);
  if (dup) {
    throw new DomainError(409, `Mã phòng "${input.code}" đã tồn tại trong cơ sở này`, "DUPLICATE_ROOM_CODE");
  }

  const roomId = uid("rm");
  const uniqueFeatures = [...new Set(input.features)];

  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(
      "INSERT INTO rooms (id, code, campus_id, building, floor, capacity, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)"
    ).run(roomId, input.code, input.campusId, input.building, input.floor, input.capacity);

    const insertFeat = db.prepare(
      "INSERT INTO room_features (id, room_id, feature_code, feature_label) VALUES (?, ?, ?, ?)"
    );
    for (const code of uniqueFeatures) {
      insertFeat.run(uid("rf"), roomId, code, getFeatureLabel(code));
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return listAdminRooms(db).find((r) => r.id === roomId)!;
}

export function updateRoom(
  db: DatabaseSync,
  roomId: string,
  input: {
    code: string;
    campusId: string;
    building: string;
    floor: string;
    capacity: number;
    features: string[];
  }
) {
  const existing = db.prepare("SELECT id FROM rooms WHERE id = ?").get(roomId);
  if (!existing) {
    throw new DomainError(404, "Không tìm thấy phòng học", "ROOM_NOT_FOUND");
  }

  const campus = db.prepare("SELECT id FROM campuses WHERE id = ?").get(input.campusId);
  if (!campus) {
    throw new DomainError(404, "Cơ sở không tồn tại", "CAMPUS_NOT_FOUND");
  }

  const dup = db
    .prepare("SELECT id FROM rooms WHERE campus_id = ? AND lower(code) = lower(?) AND id != ?")
    .get(input.campusId, input.code, roomId);
  if (dup) {
    throw new DomainError(409, `Mã phòng "${input.code}" đã tồn tại trong cơ sở này`, "DUPLICATE_ROOM_CODE");
  }

  const uniqueFeatures = [...new Set(input.features)];

  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(
      "UPDATE rooms SET code = ?, campus_id = ?, building = ?, floor = ?, capacity = ? WHERE id = ?"
    ).run(input.code, input.campusId, input.building, input.floor, input.capacity, roomId);

    db.prepare("DELETE FROM room_features WHERE room_id = ?").run(roomId);
    const insertFeat = db.prepare(
      "INSERT INTO room_features (id, room_id, feature_code, feature_label) VALUES (?, ?, ?, ?)"
    );
    for (const code of uniqueFeatures) {
      insertFeat.run(uid("rf"), roomId, code, getFeatureLabel(code));
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return listAdminRooms(db).find((r) => r.id === roomId)!;
}

export function setRoomActive(
  db: DatabaseSync,
  roomId: string,
  isActive: boolean,
  referenceNowIso?: string
) {
  const room = db.prepare("SELECT id, code, is_active FROM rooms WHERE id = ?").get(roomId) as
    | { id: string; code: string; is_active: number }
    | undefined;
  if (!room) {
    throw new DomainError(404, "Không tìm thấy phòng học", "ROOM_NOT_FOUND");
  }

  if (!isActive) {
    const now = referenceNowIso ?? nowIso();

    const futureSessions = db
      .prepare(
        `SELECT s.id, c.code as class_code, s.start_time, s.end_time
         FROM sessions s
         JOIN classes c ON c.id = s.class_id
         WHERE s.room_id = ? AND s.end_time > ?
         ORDER BY s.start_time ASC`
      )
      .all(roomId, now) as Array<{ id: string; class_code: string; start_time: string; end_time: string }>;

    if (futureSessions.length > 0) {
      const sample = futureSessions
        .slice(0, 3)
        .map((s) => `${s.class_code} (${s.start_time.slice(0, 10)} ${s.start_time.slice(11, 16)}–${s.end_time.slice(11, 16)})`)
        .join(", ");
      throw new DomainError(
        409,
        `Không thể vô hiệu hóa phòng ${room.code} vì đang có ${futureSessions.length} buổi học tương lai (${sample}).`,
        "ROOM_HAS_FUTURE_SESSIONS"
      );
    }

    const futureChanges = db
      .prepare(
        `SELECT rc.id, c.code as class_code, rc.start_time, rc.end_time
         FROM room_changes rc
         JOIN sessions s ON s.id = rc.session_id
         JOIN classes c ON c.id = s.class_id
         WHERE rc.new_room_id = ? AND rc.end_time > ?
         ORDER BY rc.start_time ASC`
      )
      .all(roomId, now) as Array<{ id: string; class_code: string; start_time: string; end_time: string }>;

    if (futureChanges.length > 0) {
      const sample = futureChanges
        .slice(0, 3)
        .map((rc) => `${rc.class_code} (${rc.start_time.slice(0, 10)} ${rc.start_time.slice(11, 16)}–${rc.end_time.slice(11, 16)})`)
        .join(", ");
      throw new DomainError(
        409,
        `Không thể vô hiệu hóa phòng ${room.code} vì có ${futureChanges.length} lịch đổi phòng đã duyệt trong tương lai (${sample}).`,
        "ROOM_HAS_FUTURE_ROOM_CHANGES"
      );
    }
  }

  db.prepare("UPDATE rooms SET is_active = ? WHERE id = ?").run(isActive ? 1 : 0, roomId);
  return listAdminRooms(db).find((r) => r.id === roomId)!;
}

// ============================================================================
// US-23: Room Maintenance Schedule
// ============================================================================

export interface AffectedSession {
  id: string;
  class_code: string;
  class_name: string;
  lecturer_name: string;
  start_time: string;
  end_time: string;
}

export function listRoomMaintenances(db: DatabaseSync, roomId?: string) {
  const where = roomId ? "WHERE m.is_active = 1 AND m.room_id = ?" : "WHERE m.is_active = 1";
  const params = roomId ? [roomId] : [];
  return db
    .prepare(
      `SELECT m.*, r.code as room_code, r.building, r.floor, cp.name as campus_name, u.name as created_by_name
       FROM room_maintenances m
       JOIN rooms r ON r.id = m.room_id
       JOIN campuses cp ON cp.id = r.campus_id
       JOIN users u ON u.id = m.created_by
       ${where}
       ORDER BY m.start_time ASC`
    )
    .all(...params);
}

export function createRoomMaintenance(
  db: DatabaseSync,
  adminId: string,
  input: {
    roomId: string;
    startTime: string;
    endTime: string;
    reason: string;
    confirmOverlap?: boolean;
  }
) {
  const room = db.prepare("SELECT id, code, is_active FROM rooms WHERE id = ?").get(input.roomId) as
    | { id: string; code: string; is_active: number }
    | undefined;
  if (!room) {
    throw new DomainError(404, "Không tìm thấy phòng học", "ROOM_NOT_FOUND");
  }

  const startMs = Date.parse(input.startTime);
  const endMs = Date.parse(input.endTime);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
    throw new DomainError(400, "Thời gian kết thúc bảo trì phải sau thời gian bắt đầu", "INVALID_TIME_RANGE");
  }

  const affectedSessions = db
    .prepare(
      `SELECT s.id, c.code as class_code, c.name as class_name, u.name as lecturer_name, s.start_time, s.end_time
       FROM sessions s
       JOIN classes c ON c.id = s.class_id
       JOIN users u ON u.id = s.lecturer_id
       WHERE s.room_id = ?
         AND s.start_time < ?
         AND s.end_time > ?
       ORDER BY s.start_time ASC`
    )
    .all(input.roomId, input.endTime, input.startTime) as unknown as AffectedSession[];

  if (affectedSessions.length > 0 && !input.confirmOverlap) {
    return {
      created: false as const,
      warning: true,
      message: `Cảnh báo: Phòng ${room.code} có ${affectedSessions.length} buổi học trùng với khung giờ bảo trì. Vui lòng xem danh sách buổi bị ảnh hưởng và xác nhận nếu vẫn muốn lưu.`,
      affectedSessions,
      maintenance: null,
    };
  }

  const id = uid("mnt");
  const ts = nowIso();
  db.prepare(
    `INSERT INTO room_maintenances (id, room_id, start_time, end_time, reason, created_by, created_at, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
  ).run(id, input.roomId, input.startTime, input.endTime, input.reason, adminId, ts);

  const maintenance = db
    .prepare(
      `SELECT m.*, r.code as room_code, r.building, r.floor, cp.name as campus_name, u.name as created_by_name
       FROM room_maintenances m
       JOIN rooms r ON r.id = m.room_id
       JOIN campuses cp ON cp.id = r.campus_id
       JOIN users u ON u.id = m.created_by
       WHERE m.id = ?`
    )
    .get(id);

  return {
    created: true as const,
    warning: affectedSessions.length > 0,
    message:
      affectedSessions.length > 0
        ? `Đã lưu lịch bảo trì phòng ${room.code} (có ${affectedSessions.length} buổi học bị ảnh hưởng cần điều phối).`
        : `Đã tạo lịch bảo trì phòng ${room.code}.`,
    affectedSessions,
    maintenance,
  };
}

export function cancelRoomMaintenance(db: DatabaseSync, maintenanceId: string) {
  const existing = db
    .prepare("SELECT id, is_active FROM room_maintenances WHERE id = ?")
    .get(maintenanceId) as { id: string; is_active: number } | undefined;
  if (!existing) {
    throw new DomainError(404, "Không tìm thấy lịch bảo trì", "MAINTENANCE_NOT_FOUND");
  }
  db.prepare("UPDATE room_maintenances SET is_active = 0 WHERE id = ?").run(maintenanceId);
  return { id: maintenanceId, is_active: 0 };
}

// ============================================================================
// US-05 & US-15: System Settings (Lead Time & Reject Policy Switch)
// ============================================================================

export function getMinLeadHours(db: DatabaseSync): number {
  const rows = db
    .prepare("SELECT key, value, value_json FROM system_settings WHERE key IN ('minLeadHours', 'min_lead_hours')")
    .all() as Array<{ key: string; value: string; value_json: string | null }>;

  const preferred = rows.find((r) => r.key === "minLeadHours") ?? rows[0];
  if (!preferred) return 12;

  const raw = preferred.value_json ?? preferred.value;
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed === "number" && Number.isFinite(parsed) && parsed >= 0) {
      return parsed;
    }
  } catch {
    const n = Number(raw);
    if (Number.isFinite(n) && n >= 0) return n;
  }
  return 12;
}

export function getSystemSettings(db: DatabaseSync): { allowReject: boolean; minLeadHours: number } {
  const rows = db
    .prepare("SELECT key, value, value_json, updated_at FROM system_settings WHERE key IN ('allow_reject', 'allowReject')")
    .all() as Array<{ key: string; value: string; value_json: string | null; updated_at: string }>;

  let allowReject = true;
  if (rows.length > 0) {
    // Prefer the most recently updated key so both Admin (allowReject) and legacy (allow_reject) stay consistent
    const latest = [...rows].sort((a, b) => (b.updated_at ?? "").localeCompare(a.updated_at ?? ""))[0];
    if (latest) {
      const raw = latest.value_json ?? latest.value;
      allowReject = raw === "true";
    }
  }

  return {
    allowReject,
    minLeadHours: getMinLeadHours(db),
  };
}

export function updateSystemSettings(
  db: DatabaseSync,
  input: { allowReject?: boolean; minLeadHours?: number }
): { allowReject: boolean; minLeadHours: number } {
  const ts = nowIso();
  if (typeof input.allowReject === "boolean") {
    const serialized = input.allowReject ? "true" : "false";
    db.prepare(
      `INSERT INTO system_settings (key, value, value_json, updated_at)
       VALUES ('allow_reject', ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, value_json = excluded.value_json, updated_at = excluded.updated_at`
    ).run(serialized, serialized, ts);
    db.prepare(
      `INSERT INTO system_settings (key, value, value_json, updated_at)
       VALUES ('allowReject', ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, value_json = excluded.value_json, updated_at = excluded.updated_at`
    ).run(serialized, serialized, ts);
  }
  if (typeof input.minLeadHours === "number" && Number.isFinite(input.minLeadHours) && input.minLeadHours >= 0) {
    const serialized = String(input.minLeadHours);
    db.prepare(
      `INSERT INTO system_settings (key, value, value_json, updated_at)
       VALUES ('minLeadHours', ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, value_json = excluded.value_json, updated_at = excluded.updated_at`
    ).run(serialized, serialized, ts);
  }
  return getSystemSettings(db);
}

// ============================================================================
// US-16: Auto-Expire Overdue Requests (EXPIRED)
// ============================================================================

export function expireOverdueRequests(
  db: DatabaseSync,
  referenceNowIso?: string
): { expiredCount: number; expiredIds: string[] } {
  const refIso = referenceNowIso ?? nowIso();
  const refMs = Date.parse(refIso);
  if (Number.isNaN(refMs)) {
    throw new DomainError(400, "Mốc thời gian kiểm tra hết hạn không hợp lệ", "INVALID_REFERENCE_TIME");
  }

  const ts = nowIso();
  const expiredIds: string[] = [];

  db.exec("BEGIN IMMEDIATE");
  try {
    const openRows = db
      .prepare(
        `SELECT cr.id, cr.requester_id, cr.status,
                s.start_time, s.end_time, c.code as class_code
         FROM change_requests cr
         JOIN sessions s ON s.id = cr.session_id
         JOIN classes c ON c.id = s.class_id
         WHERE cr.status IN ('PENDING', 'NEEDS_REVISION')`
      )
      .all() as Array<{
      id: string;
      requester_id: string;
      status: string;
      start_time: string;
      end_time: string;
      class_code: string;
    }>;

    for (const row of openRows) {
      const startMs = Date.parse(row.start_time);
      if (Number.isNaN(startMs) || startMs > refMs) continue;

      const updated = db
        .prepare(
          `UPDATE change_requests
           SET status = 'EXPIRED', updated_at = ?, version = version + 1
           WHERE id = ? AND status IN ('PENDING', 'NEEDS_REVISION')`
        )
        .run(ts, row.id);

      if (updated.changes === 0) continue;

      expiredIds.push(row.id);

      db.prepare(
        "INSERT INTO request_events (id, request_id, actor_id, action, comment, created_at) VALUES (?, ?, ?, 'EXPIRED', ?, ?)"
      ).run(
        uid("evt"),
        row.id,
        row.requester_id,
        `Hệ thống tự động chuyển hết hạn vì buổi học đã bắt đầu/đã qua (${row.start_time.slice(0, 16).replace("T", " ")})`,
        ts
      );

      insertUserNotifications(db, [row.requester_id], {
        requestId: row.id,
        eventType: "REQUEST_EXPIRED",
        title: `[${row.class_code}] Yêu cầu đổi phòng đã hết hạn`,
        message: `Yêu cầu đổi phòng lớp ${row.class_code} ngày ${row.start_time.slice(0, 10)} (${row.start_time.slice(11, 16)}–${row.end_time.slice(11, 16)}) đã tự động chuyển sang trạng thái Hết hạn (EXPIRED) do buổi học đã qua.`,
        createdAt: ts,
      });
    }

    db.exec("COMMIT");
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // Ignore if not in transaction
    }
    throw err;
  }

  return { expiredCount: expiredIds.length, expiredIds };
}

// ============================================================================
// US-17: Reassign / Re-shift Approved Session to Another Room
// ============================================================================

export function reassignApprovedRequest(
  db: DatabaseSync,
  coordinatorId: string,
  requestId: string,
  input: { targetRoomId: string; reason?: string }
) {
  let createdRoomChangeId: string | null = null;

  db.exec("BEGIN IMMEDIATE");
  try {
    const reqRow = db
      .prepare(
        `SELECT cr.id, cr.requester_id, cr.status, cr.student_count, cr.required_features_json,
                cr.claimed_by, cu.name as claimed_by_name,
                s.id as session_id, s.class_id, s.room_id as current_room_id, s.start_time, s.end_time,
                r.campus_id as current_campus_id, r.code as old_room_code,
                c.code as class_code
         FROM change_requests cr
         JOIN sessions s ON s.id = cr.session_id
         JOIN rooms r ON r.id = s.room_id
         JOIN classes c ON c.id = s.class_id
         LEFT JOIN users cu ON cu.id = cr.claimed_by
         WHERE cr.id = ?`
      )
      .get(requestId) as
      | {
          id: string;
          requester_id: string;
          status: string;
          student_count: number;
          required_features_json: string;
          claimed_by: string | null;
          claimed_by_name: string | null;
          session_id: string;
          class_id: string;
          current_room_id: string;
          start_time: string;
          end_time: string;
          current_campus_id: string;
          old_room_code: string;
          class_code: string;
        }
      | undefined;

    if (!reqRow) {
      throw new DomainError(404, "Không tìm thấy yêu cầu", "REQUEST_NOT_FOUND");
    }

    // US-10: Block overlapping approval if claimed by another coordinator
    if (reqRow.claimed_by && reqRow.claimed_by !== coordinatorId) {
      throw new DomainError(
        409,
        `Yêu cầu này đang được xử lý bởi ${reqRow.claimed_by_name ?? "điều phối viên khác"}, không thể duyệt chồng`,
        "CLAIMED_BY_OTHER"
      );
    }
    if (reqRow.status !== "APPROVED") {
      throw new DomainError(
        409,
        "Chỉ được đổi lại phòng cho yêu cầu đã duyệt (APPROVED)",
        "INVALID_STATUS"
      );
    }

    const targetRoom = db
      .prepare("SELECT id, code, campus_id, capacity, is_active FROM rooms WHERE id = ?")
      .get(input.targetRoomId) as
      | { id: string; code: string; campus_id: string; capacity: number; is_active: number }
      | undefined;

    if (!targetRoom || targetRoom.is_active !== 1) {
      throw new DomainError(409, "Phòng đích không tồn tại hoặc đã ngừng hoạt động", "ROOM_INACTIVE");
    }
    if (targetRoom.id === reqRow.current_room_id) {
      throw new DomainError(409, "Phòng mới phải khác phòng hiện hành", "SAME_ROOM");
    }
    if (targetRoom.campus_id !== reqRow.current_campus_id) {
      throw new DomainError(409, "Phòng mới phải cùng cơ sở với buổi học", "DIFFERENT_CAMPUS");
    }
    if (targetRoom.capacity < reqRow.student_count) {
      throw new DomainError(409, "Phòng mới không đủ sức chứa cho sĩ số lớp", "INSUFFICIENT_CAPACITY");
    }

    const requiredFeatures = JSON.parse(reqRow.required_features_json || "[]") as string[];
    if (requiredFeatures.length > 0) {
      const roomFeats = db
        .prepare("SELECT feature_code FROM room_features WHERE room_id = ?")
        .all(input.targetRoomId) as Array<{ feature_code: string }>;
      const codeSet = new Set(roomFeats.map((f) => f.feature_code));
      if (!requiredFeatures.every((f) => codeSet.has(f))) {
        throw new DomainError(409, "Phòng mới không đáp ứng đủ thiết bị bắt buộc", "MISSING_FEATURES");
      }
    }

    const conflict = db
      .prepare(
        `SELECT id FROM sessions
         WHERE room_id = ?
           AND id != ?
           AND start_time < ?
           AND end_time > ?
         LIMIT 1`
      )
      .get(input.targetRoomId, reqRow.session_id, reqRow.end_time, reqRow.start_time) as
      | { id: string }
      | undefined;

    if (conflict) {
      throw new DomainError(
        409,
        "Phòng thay thế đang có buổi học khác trùng giờ. Vui lòng chọn phòng khác.",
        "ROOM_CONFLICT"
      );
    }

    const maintConflict = db
      .prepare(
        `SELECT id, reason FROM room_maintenances
         WHERE room_id = ?
           AND is_active = 1
           AND start_time < ?
           AND end_time > ?
         LIMIT 1`
      )
      .get(input.targetRoomId, reqRow.end_time, reqRow.start_time) as
      | { id: string; reason: string }
      | undefined;

    if (maintConflict) {
      throw new DomainError(
        409,
        `Phòng thay thế đang có lịch bảo trì (${maintConflict.reason}). Vui lòng chọn phòng khác.`,
        "ROOM_UNDER_MAINTENANCE"
      );
    }

    const ts = nowIso();
    const rcId = uid("rc");
    createdRoomChangeId = rcId;

    db.prepare("UPDATE sessions SET room_id = ?, version = version + 1 WHERE id = ?").run(
      input.targetRoomId,
      reqRow.session_id
    );

    db.prepare(
      `INSERT INTO room_changes
       (id, request_id, session_id, old_room_id, new_room_id, approved_by, applied_at, start_time, end_time)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      rcId,
      requestId,
      reqRow.session_id,
      reqRow.current_room_id,
      input.targetRoomId,
      coordinatorId,
      ts,
      reqRow.start_time,
      reqRow.end_time
    );

    db.prepare("UPDATE change_requests SET updated_at = ?, version = version + 1 WHERE id = ?").run(
      ts,
      requestId
    );

    const commentText = input.reason?.trim()
      ? `Đổi lại từ ${reqRow.old_room_code} sang ${targetRoom.code} (${input.reason.trim()})`
      : `Đổi lại sau duyệt từ ${reqRow.old_room_code} sang ${targetRoom.code}`;

    db.prepare(
      "INSERT INTO request_events (id, request_id, actor_id, action, comment, created_at) VALUES (?, ?, ?, 'REASSIGNED', ?, ?)"
    ).run(uid("evt"), requestId, coordinatorId, commentText, ts);

    db.prepare(
      "INSERT INTO outbox (id, room_change_id, status, attempts, created_at) VALUES (?, ?, 'PENDING', 0, ?)"
    ).run(uid("obx"), rcId, ts);

    insertUserNotifications(db, [reqRow.requester_id], {
      requestId,
      eventType: "ROOM_REASSIGNED",
      title: `[${reqRow.class_code}] Cập nhật đổi lại phòng học: ${reqRow.old_room_code} → ${targetRoom.code}`,
      message: `Điều phối viên đã cập nhật lại phòng buổi học lớp ${reqRow.class_code} ngày ${reqRow.start_time.slice(0, 10)} (${reqRow.start_time.slice(11, 16)}–${reqRow.end_time.slice(11, 16)}) từ ${reqRow.old_room_code} sang ${targetRoom.code}.`,
      createdAt: ts,
    });

    db.exec("COMMIT");
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // Ignore
    }
    throw err;
  }

  if (createdRoomChangeId) {
    processOutbox(db);
  }

  return getRequestDetail(db, requestId, { id: coordinatorId, role: "COORDINATOR" });
}

// ============================================================================
// US-18 & US-19: Mark All Notifications Read (Caller-scoped)
// ============================================================================

export function markAllNotificationsRead(db: DatabaseSync, studentId: string) {
  const ts = nowIso();
  const result = db
    .prepare("UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL")
    .run(ts, studentId);
  return { updatedCount: Number(result.changes), read_at: ts };
}

export function markAllUserNotificationsRead(db: DatabaseSync, userId: string) {
  const ts = nowIso();
  const result = db
    .prepare("UPDATE user_notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL")
    .run(ts, userId);
  return { updatedCount: Number(result.changes), read_at: ts };
}
