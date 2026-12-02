import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { hashPassword } from "../db";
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
  if (row.password_hash !== hashPassword(password)) return null;
  return { id: row.id, name: row.name, email: row.email, role: row.role };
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
  input: { sessionId: string; reason: string; studentCount: number; requiredFeatures: string[] }
) {
  const session = db
    .prepare("SELECT id, lecturer_id FROM sessions WHERE id = ?")
    .get(input.sessionId) as { id: string; lecturer_id: string } | undefined;

  if (!session) {
    throw new DomainError(404, "Không tìm thấy buổi học", "SESSION_NOT_FOUND");
  }
  if (session.lecturer_id !== lecturerId) {
    throw new DomainError(403, "Bạn chỉ được tạo yêu cầu cho buổi học được phân công", "FORBIDDEN");
  }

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

  const reqId = uid("req");
  const ts = nowIso();
  db.exec("BEGIN IMMEDIATE");
  try {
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
       ORDER BY cr.updated_at DESC`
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
              u.name as requester_name
       FROM change_requests cr
       JOIN sessions s ON s.id = cr.session_id
       JOIN classes c ON c.id = s.class_id
       JOIN rooms r ON r.id = s.room_id
       JOIN campuses cp ON cp.id = r.campus_id
       JOIN users u ON u.id = cr.requester_id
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
       ORDER BY re.created_at ASC`
    )
    .all(requestId);

  const roomChange = db
    .prepare(
      `SELECT rc.*, old_r.code as old_room_code, new_r.code as new_room_code
       FROM room_changes rc
       JOIN rooms old_r ON old_r.id = rc.old_room_id
       JOIN rooms new_r ON new_r.id = rc.new_room_id
       WHERE rc.request_id = ?`
    )
    .get(requestId);

  return {
    ...row,
    requiredFeatures: JSON.parse(String(row.required_features_json ?? "[]")) as string[],
    events,
    roomChange: roomChange ?? null,
  };
}

export function resubmitChangeRequest(
  db: DatabaseSync,
  lecturerId: string,
  requestId: string,
  input: { reason: string; studentCount: number; requiredFeatures: string[] }
) {
  const existing = db
    .prepare("SELECT id, requester_id, status FROM change_requests WHERE id = ?")
    .get(requestId) as { id: string; requester_id: string; status: string } | undefined;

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

  const ts = nowIso();
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(
      `UPDATE change_requests
       SET reason = ?, student_count = ?, required_features_json = ?, status = 'PENDING', updated_at = ?, version = version + 1
       WHERE id = ? AND status = 'NEEDS_REVISION'`
    ).run(input.reason, input.studentCount, JSON.stringify(input.requiredFeatures), ts, requestId);

    db.prepare(
      "INSERT INTO request_events (id, request_id, actor_id, action, comment, created_at) VALUES (?, ?, ?, 'RESUBMITTED', ?, ?)"
    ).run(uid("evt"), requestId, lecturerId, input.reason, ts);

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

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
    conditions.push("substr(s.start_time, 1, 10) = ?");
    params.push(filters.date);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  return db
    .prepare(
      `SELECT cr.*, c.code as class_code, c.name as class_name,
              s.start_time, s.end_time, r.code as current_room_code,
              cp.id as campus_id, cp.name as campus_name, u.name as requester_name
       FROM change_requests cr
       JOIN sessions s ON s.id = cr.session_id
       JOIN classes c ON c.id = s.class_id
       JOIN rooms r ON r.id = s.room_id
       JOIN campuses cp ON cp.id = r.campus_id
       JOIN users u ON u.id = cr.requester_id
       ${where}
       ORDER BY CASE cr.status WHEN 'PENDING' THEN 0 WHEN 'NEEDS_REVISION' THEN 1 ELSE 2 END, cr.created_at ASC`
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
  targetRoomId: string
) {
  let createdRoomChangeId: string | null = null;
  let idempotentReturn = false;

  db.exec("BEGIN IMMEDIATE");
  try {
    const reqRow = db
      .prepare(
        `SELECT cr.id, cr.status, cr.student_count, cr.required_features_json,
                s.id as session_id, s.class_id, s.room_id as current_room_id, s.start_time, s.end_time,
                r.campus_id as current_campus_id, r.code as old_room_code,
                c.code as class_code
         FROM change_requests cr
         JOIN sessions s ON s.id = cr.session_id
         JOIN rooms r ON r.id = s.room_id
         JOIN classes c ON c.id = s.class_id
         WHERE cr.id = ?`
      )
      .get(requestId) as
      | {
          id: string;
          status: string;
          student_count: number;
          required_features_json: string;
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

    // Idempotency check: if already APPROVED for the same target room, return cleanly without duplicate RoomChange
    if (reqRow.status === "APPROVED") {
      const existingRc = db
        .prepare("SELECT id, new_room_id FROM room_changes WHERE request_id = ?")
        .get(requestId) as { id: string; new_room_id: string } | undefined;

      if (existingRc && existingRc.new_room_id === targetRoomId) {
        db.exec("COMMIT");
        idempotentReturn = true;
      } else {
        throw new DomainError(409, "Yêu cầu này đã được duyệt trước đó", "ALREADY_APPROVED");
      }
    }

    if (!idempotentReturn) {
      if (reqRow.status !== "PENDING") {
        throw new DomainError(409, "Chỉ được duyệt yêu cầu ở trạng thái PENDING", "INVALID_STATUS");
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
        "UPDATE change_requests SET status = 'APPROVED', updated_at = ?, version = version + 1 WHERE id = ?"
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
  if (createdRoomChangeId) {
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
  const existing = db
    .prepare("SELECT id, status FROM change_requests WHERE id = ?")
    .get(requestId) as { id: string; status: string } | undefined;

  if (!existing) {
    throw new DomainError(404, "Không tìm thấy yêu cầu", "REQUEST_NOT_FOUND");
  }
  if (existing.status !== "PENDING") {
    throw new DomainError(409, "Chỉ được yêu cầu bổ sung khi trạng thái là PENDING", "INVALID_STATUS");
  }

  const ts = nowIso();
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(
      "UPDATE change_requests SET status = 'NEEDS_REVISION', updated_at = ?, version = version + 1 WHERE id = ?"
    ).run(ts, requestId);

    db.prepare(
      "INSERT INTO request_events (id, request_id, actor_id, action, comment, created_at) VALUES (?, ?, ?, 'REQUESTED_REVISION', ?, ?)"
    ).run(uid("evt"), requestId, coordinatorId, comment, ts);

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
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
               ORDER BY rc.applied_at DESC LIMIT 1) as last_old_room_code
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
      `SELECT rc.*, old_r.code as old_room_code, new_r.code as new_room_code
       FROM room_changes rc
       JOIN rooms old_r ON old_r.id = rc.old_room_id
       JOIN rooms new_r ON new_r.id = rc.new_room_id
       WHERE rc.session_id = ?
       ORDER BY rc.applied_at DESC`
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
    mapAsset: mapAsset ?? null,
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
       ORDER BY n.created_at DESC`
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
