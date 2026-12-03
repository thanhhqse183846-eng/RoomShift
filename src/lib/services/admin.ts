import crypto from "node:crypto";
import type { Database as DatabaseSync } from "../database-contract";
import {
  ISO_DATETIME_WITH_OFFSET_REGEX,
  type CsvEntityType,
  type RoomFeatureInput,
} from "../admin-schemas";
import { hashPassword } from "../db";
import { FEATURE_OPTIONS } from "../format";
import type { Role } from "../schemas";
import { DomainError, processOutbox } from "./roomshift";

function uid(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function withTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // Ignore rollback error if transaction was not active
    }
    throw err;
  }
}

const FEATURE_LABEL_MAP = new Map<string, string>(
  FEATURE_OPTIONS.map((opt) => [opt.code, opt.label])
);

function normalizeRoomFeatures(
  features: RoomFeatureInput[]
): Array<{ featureCode: string; featureLabel: string }> {
  const seen = new Set<string>();
  const normalized: Array<{ featureCode: string; featureLabel: string }> = [];

  for (const item of features) {
    let rawCode: string;
    let rawLabel: string | undefined;

    if (typeof item === "string") {
      rawCode = item;
    } else if ("featureCode" in item) {
      rawCode = item.featureCode;
      rawLabel = item.featureLabel;
    } else {
      rawCode = item.code;
      rawLabel = item.label;
    }

    const featureCode = rawCode.trim();
    if (!featureCode || seen.has(featureCode)) continue;
    seen.add(featureCode);

    const featureLabel =
      rawLabel?.trim() || FEATURE_LABEL_MAP.get(featureCode) || featureCode;
    normalized.push({ featureCode, featureLabel });
  }

  return normalized;
}

export interface CampusRow {
  id: string;
  name: string;
  address: string;
}

export interface BuildingRow {
  id: string;
  campus_id: string;
  code: string;
  name: string;
  campus_name?: string;
}

export interface FloorRow {
  id: string;
  building_id: string;
  name: string;
  floor_number: number;
  building_code?: string;
  campus_id?: string;
}

export interface RoomFeatureRow {
  id: string;
  feature_code: string;
  feature_label: string;
}

export interface RoomRow {
  id: string;
  code: string;
  campus_id: string;
  building: string;
  floor: string;
  capacity: number;
  is_active: number;
  campus_name?: string;
  features: RoomFeatureRow[];
}

export interface MaintenanceRow {
  id: string;
  room_id: string;
  start_time: string;
  end_time: string;
  reason: string;
  created_by: string;
  created_at: string;
  room_code?: string;
  building?: string;
  floor?: string;
  campus_name?: string;
  created_by_name?: string;
}

export interface ConflictingSessionRow {
  id: string;
  class_id: string;
  class_code: string;
  class_name: string;
  lecturer_id: string;
  lecturer_name: string;
  room_id: string;
  start_time: string;
  end_time: string;
}

/** Records an immutable administrative action in `audit_logs`. */
export function recordAuditLog(
  db: DatabaseSync,
  actorId: string,
  action: string,
  targetType: string,
  targetId: string,
  detail: Record<string, unknown> = {}
): void {
  db.prepare(
    `INSERT INTO audit_logs (id, actor_id, action, target_type, target_id, detail_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(uid("aud"), actorId, action, targetType, targetId, JSON.stringify(detail), nowIso());
}

function getRoomWithFeatures(db: DatabaseSync, roomId: string): RoomRow {
  const room = db
    .prepare(
      `SELECT r.id, r.code, r.campus_id, r.building, r.floor, r.capacity, r.is_active,
              cp.name as campus_name
       FROM rooms r
       JOIN campuses cp ON cp.id = r.campus_id
       WHERE r.id = ?`
    )
    .get(roomId) as Omit<RoomRow, "features"> | undefined;

  if (!room) {
    throw new DomainError(404, "Không tìm thấy phòng học", "ROOM_NOT_FOUND");
  }

  const features = db
    .prepare(
      "SELECT id, feature_code, feature_label FROM room_features WHERE room_id = ? ORDER BY feature_code ASC"
    )
    .all(roomId) as unknown as RoomFeatureRow[];

  return { ...room, features };
}

/** Lists campuses, buildings, floors, and rooms (with attached features). */
export function listInfrastructure(db: DatabaseSync): {
  campuses: CampusRow[];
  buildings: BuildingRow[];
  floors: FloorRow[];
  rooms: RoomRow[];
} {
  const campuses = db
    .prepare("SELECT id, name, address FROM campuses ORDER BY name ASC")
    .all() as unknown as CampusRow[];

  const buildings = db
    .prepare(
      `SELECT b.id, b.campus_id, b.code, b.name, cp.name as campus_name
       FROM buildings b
       JOIN campuses cp ON cp.id = b.campus_id
       ORDER BY b.code ASC`
    )
    .all() as unknown as BuildingRow[];

  const floors = db
    .prepare(
      `SELECT f.id, f.building_id, f.name, f.floor_number,
              b.code as building_code, b.campus_id
       FROM floors f
       JOIN buildings b ON b.id = f.building_id
       ORDER BY f.floor_number ASC, f.name ASC`
    )
    .all() as unknown as FloorRow[];

  const roomRows = db
    .prepare(
      `SELECT r.id, r.code, r.campus_id, r.building, r.floor, r.capacity, r.is_active,
              cp.name as campus_name
       FROM rooms r
       JOIN campuses cp ON cp.id = r.campus_id
       ORDER BY r.code ASC`
    )
    .all() as unknown as Array<Omit<RoomRow, "features">>;

  const featureStmt = db.prepare(
    "SELECT id, feature_code, feature_label FROM room_features WHERE room_id = ? ORDER BY feature_code ASC"
  );
  const rooms: RoomRow[] = roomRows.map((room) => ({
    ...room,
    features: featureStmt.all(room.id) as unknown as RoomFeatureRow[],
  }));

  return { campuses, buildings, floors, rooms };
}

/** Creates or updates a campus and writes an audit log entry. */
export function upsertCampus(
  db: DatabaseSync,
  actorId: string,
  input: { id?: string; name: string; address: string }
): CampusRow {
  return withTransaction(db, () => {
    const existing = input.id
      ? (db.prepare("SELECT id FROM campuses WHERE id = ?").get(input.id) as { id: string } | undefined)
      : undefined;

    const id = existing ? existing.id : (input.id ?? uid("c"));
    if (existing) {
      db.prepare("UPDATE campuses SET name = ?, address = ? WHERE id = ?").run(
        input.name,
        input.address,
        id
      );
      recordAuditLog(db, actorId, "UPDATE_CAMPUS", "campus", id, {
        name: input.name,
        address: input.address,
      });
    } else {
      db.prepare("INSERT INTO campuses (id, name, address) VALUES (?, ?, ?)").run(
        id,
        input.name,
        input.address
      );
      recordAuditLog(db, actorId, "CREATE_CAMPUS", "campus", id, {
        name: input.name,
        address: input.address,
      });
    }

    return db
      .prepare("SELECT id, name, address FROM campuses WHERE id = ?")
      .get(id) as unknown as CampusRow;
  });
}

/** Creates or updates a building within a campus and writes an audit log entry. */
export function upsertBuilding(
  db: DatabaseSync,
  actorId: string,
  input: { id?: string; campusId: string; code: string; name: string }
): BuildingRow {
  return withTransaction(db, () => {
    const campus = db
      .prepare("SELECT id FROM campuses WHERE id = ?")
      .get(input.campusId) as { id: string } | undefined;
    if (!campus) {
      throw new DomainError(404, "Không tìm thấy cơ sở", "CAMPUS_NOT_FOUND");
    }

    const existing = input.id
      ? (db.prepare("SELECT id FROM buildings WHERE id = ?").get(input.id) as { id: string } | undefined)
      : undefined;
    const id = existing ? existing.id : (input.id ?? uid("bld"));

    const dupCode = db
      .prepare("SELECT id FROM buildings WHERE campus_id = ? AND code = ? AND id != ?")
      .get(input.campusId, input.code, id) as { id: string } | undefined;
    if (dupCode) {
      throw new DomainError(409, "Mã tòa nhà đã tồn tại trong cơ sở này", "DUPLICATE_BUILDING_CODE");
    }

    if (existing) {
      db.prepare("UPDATE buildings SET campus_id = ?, code = ?, name = ? WHERE id = ?").run(
        input.campusId,
        input.code,
        input.name,
        id
      );
      recordAuditLog(db, actorId, "UPDATE_BUILDING", "building", id, input);
    } else {
      db.prepare("INSERT INTO buildings (id, campus_id, code, name) VALUES (?, ?, ?, ?)").run(
        id,
        input.campusId,
        input.code,
        input.name
      );
      recordAuditLog(db, actorId, "CREATE_BUILDING", "building", id, input);
    }

    return db
      .prepare(
        `SELECT b.id, b.campus_id, b.code, b.name, cp.name as campus_name
         FROM buildings b
         JOIN campuses cp ON cp.id = b.campus_id
         WHERE b.id = ?`
      )
      .get(id) as unknown as BuildingRow;
  });
}

/** Creates or updates a floor within a building and writes an audit log entry. */
export function upsertFloor(
  db: DatabaseSync,
  actorId: string,
  input: { id?: string; buildingId: string; name: string; floorNumber: number }
): FloorRow {
  return withTransaction(db, () => {
    const building = db
      .prepare("SELECT id FROM buildings WHERE id = ?")
      .get(input.buildingId) as { id: string } | undefined;
    if (!building) {
      throw new DomainError(404, "Không tìm thấy tòa nhà", "BUILDING_NOT_FOUND");
    }

    const existing = input.id
      ? (db.prepare("SELECT id FROM floors WHERE id = ?").get(input.id) as { id: string } | undefined)
      : undefined;
    const id = existing ? existing.id : (input.id ?? uid("flr"));

    const dupName = db
      .prepare("SELECT id FROM floors WHERE building_id = ? AND name = ? AND id != ?")
      .get(input.buildingId, input.name, id) as { id: string } | undefined;
    if (dupName) {
      throw new DomainError(409, "Tên tầng đã tồn tại trong tòa nhà này", "DUPLICATE_FLOOR_NAME");
    }

    if (existing) {
      db.prepare("UPDATE floors SET building_id = ?, name = ?, floor_number = ? WHERE id = ?").run(
        input.buildingId,
        input.name,
        input.floorNumber,
        id
      );
      recordAuditLog(db, actorId, "UPDATE_FLOOR", "floor", id, input);
    } else {
      db.prepare(
        "INSERT INTO floors (id, building_id, name, floor_number) VALUES (?, ?, ?, ?)"
      ).run(id, input.buildingId, input.name, input.floorNumber);
      recordAuditLog(db, actorId, "CREATE_FLOOR", "floor", id, input);
    }

    return db
      .prepare(
        `SELECT f.id, f.building_id, f.name, f.floor_number,
                b.code as building_code, b.campus_id
         FROM floors f
         JOIN buildings b ON b.id = f.building_id
         WHERE f.id = ?`
      )
      .get(id) as unknown as FloorRow;
  });
}

/** Creates or updates a room along with its feature list and writes an audit log entry. */
function assertRoomCanDeactivate(db: DatabaseSync, roomId: string, roomCode: string): void {
  const nowMs = Date.now();
  const sessions = db
    .prepare("SELECT id, end_time FROM sessions WHERE room_id = ?")
    .all(roomId) as Array<{ id: string; end_time: string }>;
  const hasFutureSession = sessions.some((s) => Date.parse(s.end_time) > nowMs);

  const roomChanges = db
    .prepare(
      `SELECT rc.id, rc.end_time, s.end_time as session_end_time
       FROM room_changes rc
       JOIN sessions s ON s.id = rc.session_id
       WHERE rc.new_room_id = ?
         AND s.room_id = rc.new_room_id`
    )
    .all(roomId) as Array<{ id: string; end_time: string; session_end_time: string }>;
  const hasFutureChange = roomChanges.some(
    (rc) => Date.parse(rc.end_time) > nowMs || Date.parse(rc.session_end_time) > nowMs
  );

  if (hasFutureSession || hasFutureChange) {
    throw new DomainError(
      409,
      `Không thể ngừng sử dụng phòng ${roomCode} vì đang có buổi học hoặc lịch đổi phòng sắp tới`,
      "ROOM_HAS_ACTIVE_SESSIONS"
    );
  }
}

export function upsertRoom(
  db: DatabaseSync,
  actorId: string,
  input: {
    id?: string;
    code: string;
    campusId: string;
    building: string;
    floor: string;
    capacity: number;
    isActive?: boolean;
    features?: RoomFeatureInput[];
  }
): RoomRow {
  return withTransaction(db, () => {
    const campus = db
      .prepare("SELECT id FROM campuses WHERE id = ?")
      .get(input.campusId) as { id: string } | undefined;
    if (!campus) {
      throw new DomainError(404, "Không tìm thấy cơ sở", "CAMPUS_NOT_FOUND");
    }

    const existing = input.id
      ? (db.prepare("SELECT id, is_active FROM rooms WHERE id = ?").get(input.id) as
          | { id: string; is_active: number }
          | undefined)
      : undefined;
    const id = existing ? existing.id : (input.id ?? uid("r"));

    const dupCode = db
      .prepare("SELECT id FROM rooms WHERE campus_id = ? AND code = ? AND id != ?")
      .get(input.campusId, input.code, id) as { id: string } | undefined;
    if (dupCode) {
      throw new DomainError(409, "Mã phòng đã tồn tại trong cơ sở này", "DUPLICATE_ROOM_CODE");
    }

    const features = normalizeRoomFeatures(input.features ?? []);

    if (existing) {
      const nextActive =
        input.isActive !== undefined ? (input.isActive ? 1 : 0) : existing.is_active;
      if (existing.is_active === 1 && nextActive === 0) {
        assertRoomCanDeactivate(db, id, input.code);
      }
      db.prepare(
        `UPDATE rooms
         SET code = ?, campus_id = ?, building = ?, floor = ?, capacity = ?, is_active = ?
         WHERE id = ?`
      ).run(input.code, input.campusId, input.building, input.floor, input.capacity, nextActive, id);
    } else {
      const initialActive = input.isActive === false ? 0 : 1;
      db.prepare(
        `INSERT INTO rooms (id, code, campus_id, building, floor, capacity, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(id, input.code, input.campusId, input.building, input.floor, input.capacity, initialActive);
    }

    db.prepare("DELETE FROM room_features WHERE room_id = ?").run(id);
    const insertFeature = db.prepare(
      "INSERT INTO room_features (id, room_id, feature_code, feature_label) VALUES (?, ?, ?, ?)"
    );
    for (const feat of features) {
      insertFeature.run(uid("rf"), id, feat.featureCode, feat.featureLabel);
    }

    recordAuditLog(db, actorId, existing ? "UPDATE_ROOM" : "CREATE_ROOM", "room", id, {
      code: input.code,
      campusId: input.campusId,
      building: input.building,
      floor: input.floor,
      capacity: input.capacity,
      features,
    });

    return getRoomWithFeatures(db, id);
  });
}

/**
 * Toggles a room's active state (soft delete when `isActive === false`).
 * Blocks deactivation if the room has any future sessions or approved future room changes.
 */
export function toggleRoomActive(
  db: DatabaseSync,
  actorId: string,
  roomId: string,
  isActive: boolean
): RoomRow {
  return withTransaction(db, () => {
    const room = db
      .prepare("SELECT id, code, is_active FROM rooms WHERE id = ?")
      .get(roomId) as { id: string; code: string; is_active: number } | undefined;

    if (!room) {
      throw new DomainError(404, "Không tìm thấy phòng học", "ROOM_NOT_FOUND");
    }

    if (!isActive) {
      assertRoomCanDeactivate(db, roomId, room.code);
    }

    db.prepare("UPDATE rooms SET is_active = ? WHERE id = ?").run(isActive ? 1 : 0, roomId);
    recordAuditLog(
      db,
      actorId,
      isActive ? "ACTIVATE_ROOM" : "DEACTIVATE_ROOM",
      "room",
      roomId,
      { code: room.code, isActive }
    );

    return getRoomWithFeatures(db, roomId);
  });
}

/** Lists scheduled maintenance windows, optionally filtered by `roomId`. */
export function listMaintenanceWindows(db: DatabaseSync, roomId?: string): MaintenanceRow[] {
  const baseQuery = `
    SELECT rm.id, rm.room_id, rm.start_time, rm.end_time, rm.reason, rm.created_by, rm.created_at,
           r.code as room_code, r.building, r.floor,
           cp.name as campus_name,
           u.name as created_by_name
    FROM room_maintenance rm
    JOIN rooms r ON r.id = rm.room_id
    JOIN campuses cp ON cp.id = r.campus_id
    JOIN users u ON u.id = rm.created_by
  `;

  if (roomId) {
    return db
      .prepare(`${baseQuery} WHERE rm.room_id = ? ORDER BY rm.start_time DESC`)
      .all(roomId) as unknown as MaintenanceRow[];
  }

  return db
    .prepare(`${baseQuery} ORDER BY rm.start_time DESC`)
    .all() as unknown as MaintenanceRow[];
}

/**
 * Schedules a maintenance window for a room, records an audit log, and reports
 * any existing sessions in that room overlapping the maintenance interval.
 */
export function createMaintenanceWindow(
  db: DatabaseSync,
  actorId: string,
  input: { roomId: string; startTime: string; endTime: string; reason: string }
): { maintenance: MaintenanceRow; conflictingSessions: ConflictingSessionRow[] } {
  const rawStart = input.startTime.trim();
  const rawEnd = input.endTime.trim();
  if (
    !ISO_DATETIME_WITH_OFFSET_REGEX.test(rawStart) ||
    !ISO_DATETIME_WITH_OFFSET_REGEX.test(rawEnd)
  ) {
    throw new DomainError(
      400,
      "Thời gian bảo trì phải theo định dạng ISO-8601 kèm múi giờ",
      "INVALID_TIME_RANGE"
    );
  }

  const startMs = Date.parse(rawStart);
  const endMs = Date.parse(rawEnd);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
    throw new DomainError(
      400,
      "Thời gian kết thúc bảo trì phải sau thời gian bắt đầu",
      "INVALID_TIME_RANGE"
    );
  }

  const normalizedStartTime = new Date(startMs).toISOString();
  const normalizedEndTime = new Date(endMs).toISOString();

  return withTransaction(db, () => {
    const room = db
      .prepare("SELECT id, code FROM rooms WHERE id = ?")
      .get(input.roomId) as { id: string; code: string } | undefined;
    if (!room) {
      throw new DomainError(404, "Không tìm thấy phòng học", "ROOM_NOT_FOUND");
    }

    const candidateSessions = db
      .prepare(
        `SELECT s.id, s.class_id, c.code as class_code, c.name as class_name,
                s.lecturer_id, u.name as lecturer_name, s.room_id, s.start_time, s.end_time
         FROM sessions s
         JOIN classes c ON c.id = s.class_id
         JOIN users u ON u.id = s.lecturer_id
         WHERE s.room_id = ?
         ORDER BY s.start_time ASC`
      )
      .all(input.roomId) as unknown as ConflictingSessionRow[];

    const conflictingSessions = candidateSessions.filter((s) => {
      const sStart = Date.parse(s.start_time);
      const sEnd = Date.parse(s.end_time);
      return sStart < endMs && sEnd > startMs;
    });

    const id = uid("mnt");
    const createdAt = nowIso();
    db.prepare(
      `INSERT INTO room_maintenance (id, room_id, start_time, end_time, reason, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      input.roomId,
      normalizedStartTime,
      normalizedEndTime,
      input.reason,
      actorId,
      createdAt
    );

    recordAuditLog(db, actorId, "CREATE_MAINTENANCE", "room_maintenance", id, {
      roomId: input.roomId,
      roomCode: room.code,
      startTime: normalizedStartTime,
      endTime: normalizedEndTime,
      reason: input.reason,
      conflictingSessionIds: conflictingSessions.map((s) => s.id),
    });

    const maintenance = db
      .prepare(
        `SELECT rm.id, rm.room_id, rm.start_time, rm.end_time, rm.reason, rm.created_by, rm.created_at,
                r.code as room_code, r.building, r.floor,
                cp.name as campus_name,
                u.name as created_by_name
         FROM room_maintenance rm
         JOIN rooms r ON r.id = rm.room_id
         JOIN campuses cp ON cp.id = r.campus_id
         JOIN users u ON u.id = rm.created_by
         WHERE rm.id = ?`
      )
      .get(id) as unknown as MaintenanceRow;

    return { maintenance, conflictingSessions };
  });
}

export interface SemesterRow {
  id: string;
  code: string;
  name: string;
  start_date: string;
  end_date: string;
  is_active: number;
}

export interface SubjectRow {
  id: string;
  code: string;
  name: string;
  credits: number;
}

export interface ClassRow {
  id: string;
  code: string;
  name: string;
  student_count?: number;
}

export interface EnrollmentRow {
  id: string;
  class_id: string;
  student_id: string;
  class_code?: string;
  class_name?: string;
  student_name?: string;
  student_email?: string;
}

export interface SessionAdminRow {
  id: string;
  class_id: string;
  lecturer_id: string;
  room_id: string;
  start_time: string;
  end_time: string;
  version: number;
  class_code?: string;
  class_name?: string;
  lecturer_name?: string;
  lecturer_email?: string;
  room_code?: string;
  building?: string;
  floor?: string;
  campus_id?: string;
  campus_name?: string;
  approved_change_count?: number;
}

export interface CsvRowError {
  rowNumber: number;
  message: string;
}

export interface CsvDuplicateRow {
  rowNumber: number;
  key: string;
  message: string;
}

export interface ValidCsvRoomRow {
  rowNumber: number;
  code: string;
  campusId: string;
  building: string;
  floor: string;
  capacity: number;
  isActive: boolean;
  features: Array<{ featureCode: string; featureLabel: string }>;
}

export interface ValidCsvSessionRow {
  rowNumber: number;
  id?: string;
  classId: string;
  lecturerId: string;
  roomId: string;
  startTime: string;
  endTime: string;
  startMs: number;
  endMs: number;
}

export interface CsvPreviewResult {
  entityType: CsvEntityType;
  totalRows: number;
  validRows: Array<ValidCsvRoomRow | ValidCsvSessionRow>;
  errors: CsvRowError[];
  duplicateRows: CsvDuplicateRow[];
}

export interface CsvCommitResult {
  entityType: CsvEntityType;
  totalRows: number;
  inserted: number;
  skipped: number;
  errors: CsvRowError[];
}

function validateSessionTimeRange(startTime: string, endTime: string): {
  rawStart: string;
  rawEnd: string;
  startMs: number;
  endMs: number;
} {
  const rawStart = startTime.trim();
  const rawEnd = endTime.trim();
  if (
    !ISO_DATETIME_WITH_OFFSET_REGEX.test(rawStart) ||
    !ISO_DATETIME_WITH_OFFSET_REGEX.test(rawEnd)
  ) {
    throw new DomainError(
      400,
      "Thời gian buổi học phải theo định dạng ISO-8601 kèm múi giờ",
      "INVALID_TIME_RANGE"
    );
  }

  const startMs = Date.parse(rawStart);
  const endMs = Date.parse(rawEnd);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
    throw new DomainError(
      400,
      "Thời gian kết thúc buổi học phải sau thời gian bắt đầu",
      "INVALID_TIME_RANGE"
    );
  }

  return { rawStart, rawEnd, startMs, endMs };
}

/** Lists semesters, subjects, classes, enrollments, and sessions for academic management. */
export function listAcademics(db: DatabaseSync): {
  semesters: SemesterRow[];
  subjects: SubjectRow[];
  classes: ClassRow[];
  enrollments: EnrollmentRow[];
  sessions: SessionAdminRow[];
} {
  const semesters = db
    .prepare("SELECT id, code, name, start_date, end_date, is_active FROM semesters ORDER BY start_date DESC, code ASC")
    .all() as unknown as SemesterRow[];

  const subjects = db
    .prepare("SELECT id, code, name, credits FROM subjects ORDER BY code ASC")
    .all() as unknown as SubjectRow[];

  const classes = db
    .prepare(
      `SELECT c.id, c.code, c.name, COUNT(e.id) as student_count
       FROM classes c
       LEFT JOIN enrollments e ON e.class_id = c.id
       GROUP BY c.id
       ORDER BY c.code ASC`
    )
    .all() as unknown as ClassRow[];

  const enrollments = db
    .prepare(
      `SELECT e.id, e.class_id, e.student_id,
              c.code as class_code, c.name as class_name,
              u.name as student_name, u.email as student_email
       FROM enrollments e
       JOIN classes c ON c.id = e.class_id
       JOIN users u ON u.id = e.student_id
       ORDER BY c.code ASC, u.name ASC`
    )
    .all() as unknown as EnrollmentRow[];

  const sessions = db
    .prepare(
      `SELECT s.id, s.class_id, s.lecturer_id, s.room_id, s.start_time, s.end_time, s.version,
              c.code as class_code, c.name as class_name,
              u.name as lecturer_name, u.email as lecturer_email,
              r.code as room_code, r.building, r.floor, r.campus_id,
              cp.name as campus_name,
              (SELECT COUNT(*)
               FROM room_changes rc
               LEFT JOIN change_requests cr ON cr.id = rc.request_id
               WHERE rc.session_id = s.id AND (cr.status = 'APPROVED' OR cr.id IS NULL)) as approved_change_count
       FROM sessions s
       JOIN classes c ON c.id = s.class_id
       JOIN users u ON u.id = s.lecturer_id
       JOIN rooms r ON r.id = s.room_id
       JOIN campuses cp ON cp.id = r.campus_id
       ORDER BY s.start_time ASC`
    )
    .all() as unknown as SessionAdminRow[];

  return { semesters, subjects, classes, enrollments, sessions };
}

/** Creates or updates a semester and writes an audit log entry. */
export function upsertSemester(
  db: DatabaseSync,
  actorId: string,
  input: {
    id?: string;
    code: string;
    name: string;
    startDate: string;
    endDate: string;
    isActive?: boolean;
  }
): SemesterRow {
  const startMs = Date.parse(`${input.startDate.trim()}T00:00:00Z`);
  const endMs = Date.parse(`${input.endDate.trim()}T00:00:00Z`);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
    throw new DomainError(400, "Ngày kết thúc phải sau ngày bắt đầu", "INVALID_DATE_RANGE");
  }

  return withTransaction(db, () => {
    const existing = input.id
      ? (db.prepare("SELECT id, is_active FROM semesters WHERE id = ?").get(input.id) as
          | { id: string; is_active: number }
          | undefined)
      : undefined;
    const id = existing ? existing.id : (input.id ?? uid("sem"));

    const dupCode = db
      .prepare("SELECT id FROM semesters WHERE code = ? AND id != ?")
      .get(input.code, id) as { id: string } | undefined;
    if (dupCode) {
      throw new DomainError(409, "Mã học kỳ đã tồn tại", "DUPLICATE_SEMESTER_CODE");
    }

    if (existing) {
      const nextActive =
        input.isActive !== undefined ? (input.isActive ? 1 : 0) : existing.is_active;
      if (existing.is_active === 1 && nextActive === 0) {
        assertRoomCanDeactivate(db, id, input.code);
      }
      db.prepare(
        "UPDATE semesters SET code = ?, name = ?, start_date = ?, end_date = ?, is_active = ? WHERE id = ?"
      ).run(input.code, input.name, input.startDate, input.endDate, nextActive, id);
      recordAuditLog(db, actorId, "UPDATE_SEMESTER", "semester", id, {
        ...input,
        isActive: Boolean(nextActive),
      });
    } else {
      const initialActive = input.isActive === false ? 0 : 1;
      db.prepare(
        "INSERT INTO semesters (id, code, name, start_date, end_date, is_active) VALUES (?, ?, ?, ?, ?, ?)"
      ).run(id, input.code, input.name, input.startDate, input.endDate, initialActive);
      recordAuditLog(db, actorId, "CREATE_SEMESTER", "semester", id, {
        ...input,
        isActive: Boolean(initialActive),
      });
    }

    return db
      .prepare("SELECT id, code, name, start_date, end_date, is_active FROM semesters WHERE id = ?")
      .get(id) as unknown as SemesterRow;
  });
}

/** Creates or updates a subject and writes an audit log entry. */
export function upsertSubject(
  db: DatabaseSync,
  actorId: string,
  input: { id?: string; code: string; name: string; credits?: number }
): SubjectRow {
  const credits = input.credits ?? 3;
  return withTransaction(db, () => {
    const existing = input.id
      ? (db.prepare("SELECT id FROM subjects WHERE id = ?").get(input.id) as
          | { id: string }
          | undefined)
      : undefined;
    const id = existing ? existing.id : (input.id ?? uid("sub"));

    const dupCode = db
      .prepare("SELECT id FROM subjects WHERE code = ? AND id != ?")
      .get(input.code, id) as { id: string } | undefined;
    if (dupCode) {
      throw new DomainError(409, "Mã môn học đã tồn tại", "DUPLICATE_SUBJECT_CODE");
    }

    if (existing) {
      db.prepare("UPDATE subjects SET code = ?, name = ?, credits = ? WHERE id = ?").run(
        input.code,
        input.name,
        credits,
        id
      );
      recordAuditLog(db, actorId, "UPDATE_SUBJECT", "subject", id, { ...input, credits });
    } else {
      db.prepare("INSERT INTO subjects (id, code, name, credits) VALUES (?, ?, ?, ?)").run(
        id,
        input.code,
        input.name,
        credits
      );
      recordAuditLog(db, actorId, "CREATE_SUBJECT", "subject", id, { ...input, credits });
    }

    return db
      .prepare("SELECT id, code, name, credits FROM subjects WHERE id = ?")
      .get(id) as unknown as SubjectRow;
  });
}

/** Creates or updates a class and writes an audit log entry. */
export function upsertClass(
  db: DatabaseSync,
  actorId: string,
  input: { id?: string; code: string; name: string }
): ClassRow {
  return withTransaction(db, () => {
    const existing = input.id
      ? (db.prepare("SELECT id FROM classes WHERE id = ?").get(input.id) as
          | { id: string }
          | undefined)
      : undefined;
    const id = existing ? existing.id : (input.id ?? uid("cls"));

    const dupCode = db
      .prepare("SELECT id FROM classes WHERE code = ? AND id != ?")
      .get(input.code, id) as { id: string } | undefined;
    if (dupCode) {
      throw new DomainError(409, "Mã lớp học đã tồn tại", "DUPLICATE_CLASS_CODE");
    }

    if (existing) {
      db.prepare("UPDATE classes SET code = ?, name = ? WHERE id = ?").run(
        input.code,
        input.name,
        id
      );
      recordAuditLog(db, actorId, "UPDATE_CLASS", "class", id, input);
    } else {
      db.prepare("INSERT INTO classes (id, code, name) VALUES (?, ?, ?)").run(
        id,
        input.code,
        input.name
      );
      recordAuditLog(db, actorId, "CREATE_CLASS", "class", id, input);
    }

    return db
      .prepare(
        `SELECT c.id, c.code, c.name, COUNT(e.id) as student_count
         FROM classes c
         LEFT JOIN enrollments e ON e.class_id = c.id
         WHERE c.id = ?
         GROUP BY c.id`
      )
      .get(id) as unknown as ClassRow;
  });
}

/** Creates or updates a student enrollment in a class and writes an audit log entry. */
export function upsertEnrollment(
  db: DatabaseSync,
  actorId: string,
  input: { id?: string; classId: string; studentId: string }
): EnrollmentRow {
  return withTransaction(db, () => {
    const cls = db
      .prepare("SELECT id FROM classes WHERE id = ?")
      .get(input.classId) as { id: string } | undefined;
    if (!cls) {
      throw new DomainError(404, "Không tìm thấy lớp học", "CLASS_NOT_FOUND");
    }

    const student = db
      .prepare("SELECT id, role FROM users WHERE id = ?")
      .get(input.studentId) as { id: string; role: string } | undefined;
    if (!student) {
      throw new DomainError(404, "Không tìm thấy sinh viên", "STUDENT_NOT_FOUND");
    }
    if (student.role !== "STUDENT") {
      throw new DomainError(
        400,
        "Người dùng được ghi danh phải có vai trò sinh viên",
        "INVALID_STUDENT_ROLE"
      );
    }

    const existing = input.id
      ? (db.prepare("SELECT id FROM enrollments WHERE id = ?").get(input.id) as
          | { id: string }
          | undefined)
      : undefined;
    const id = existing ? existing.id : (input.id ?? uid("enr"));

    const dupEnroll = db
      .prepare("SELECT id FROM enrollments WHERE class_id = ? AND student_id = ? AND id != ?")
      .get(input.classId, input.studentId, id) as { id: string } | undefined;
    if (dupEnroll) {
      throw new DomainError(409, "Sinh viên đã được ghi danh vào lớp này", "DUPLICATE_ENROLLMENT");
    }

    if (existing) {
      db.prepare("UPDATE enrollments SET class_id = ?, student_id = ? WHERE id = ?").run(
        input.classId,
        input.studentId,
        id
      );
      recordAuditLog(db, actorId, "UPDATE_ENROLLMENT", "enrollment", id, input);
    } else {
      db.prepare("INSERT INTO enrollments (id, class_id, student_id) VALUES (?, ?, ?)").run(
        id,
        input.classId,
        input.studentId
      );
      recordAuditLog(db, actorId, "CREATE_ENROLLMENT", "enrollment", id, input);
    }

    return db
      .prepare(
        `SELECT e.id, e.class_id, e.student_id,
                c.code as class_code, c.name as class_name,
                u.name as student_name, u.email as student_email
         FROM enrollments e
         JOIN classes c ON c.id = e.class_id
         JOIN users u ON u.id = e.student_id
         WHERE e.id = ?`
      )
      .get(id) as unknown as EnrollmentRow;
  });
}

/**
 * Creates or updates a class session.
 * Enforces room and lecturer overlap checks using SQLite `julianday(...)` and requires
 * `confirmApprovedOverride: true` if updating a session that already has an approved room change.
 */
export function upsertSession(
  db: DatabaseSync,
  actorId: string,
  input: {
    id?: string;
    classId: string;
    lecturerId: string;
    roomId: string;
    startTime: string;
    endTime: string;
    confirmApprovedOverride?: boolean;
  }
): SessionAdminRow {
  const { rawStart, rawEnd } = validateSessionTimeRange(input.startTime, input.endTime);

  return withTransaction(db, () => {
    const cls = db
      .prepare("SELECT id FROM classes WHERE id = ?")
      .get(input.classId) as { id: string } | undefined;
    if (!cls) {
      throw new DomainError(404, "Không tìm thấy lớp học", "CLASS_NOT_FOUND");
    }

    const lecturer = db
      .prepare("SELECT id, role FROM users WHERE id = ?")
      .get(input.lecturerId) as { id: string; role: string } | undefined;
    if (!lecturer) {
      throw new DomainError(404, "Không tìm thấy giảng viên", "LECTURER_NOT_FOUND");
    }
    if (lecturer.role !== "LECTURER") {
      throw new DomainError(
        400,
        "Người phụ trách buổi học phải có vai trò giảng viên",
        "INVALID_LECTURER_ROLE"
      );
    }

    const room = db
      .prepare("SELECT id, is_active FROM rooms WHERE id = ?")
      .get(input.roomId) as { id: string; is_active: number } | undefined;
    if (!room) {
      throw new DomainError(404, "Không tìm thấy phòng học", "ROOM_NOT_FOUND");
    }
    if (room.is_active !== 1) {
      throw new DomainError(409, "Phòng học đã ngừng hoạt động", "ROOM_INACTIVE");
    }

    const existing = input.id
      ? (db.prepare("SELECT id FROM sessions WHERE id = ?").get(input.id) as
          | { id: string }
          | undefined)
      : undefined;
    const id = existing ? existing.id : (input.id ?? uid("ses"));

    if (existing) {
      const approvedChange = db
        .prepare(
          `SELECT rc.id
           FROM room_changes rc
           LEFT JOIN change_requests cr ON cr.id = rc.request_id
           WHERE rc.session_id = ?
             AND (cr.status = 'APPROVED' OR cr.id IS NULL)
           LIMIT 1`
        )
        .get(id) as { id: string } | undefined;

      if (approvedChange && !input.confirmApprovedOverride) {
        throw new DomainError(
          409,
          "Buổi học này đã có lịch đổi phòng được duyệt. Xác nhận ghi đè trước khi cập nhật.",
          "APPROVED_CHANGE_WARNING"
        );
      }
    }

    const conflict = db
      .prepare(
        `SELECT id, room_id, lecturer_id
         FROM sessions
         WHERE id != ?
           AND (room_id = ? OR lecturer_id = ?)
           AND julianday(start_time) < julianday(?)
           AND julianday(end_time) > julianday(?)
         LIMIT 1`
      )
      .get(id, input.roomId, input.lecturerId, rawEnd, rawStart) as
      | { id: string; room_id: string; lecturer_id: string }
      | undefined;

    if (conflict) {
      const msg =
        conflict.room_id === input.roomId
          ? "Phòng học đã có buổi học khác trùng khung giờ"
          : "Giảng viên đã có lịch dạy khác trùng khung giờ";
      throw new DomainError(409, msg, "SESSION_CONFLICT");
    }

    if (existing) {
      db.prepare(
        `UPDATE sessions
         SET class_id = ?, lecturer_id = ?, room_id = ?, start_time = ?, end_time = ?, version = version + 1
         WHERE id = ?`
      ).run(input.classId, input.lecturerId, input.roomId, rawStart, rawEnd, id);
      recordAuditLog(db, actorId, "UPDATE_SESSION", "session", id, {
        classId: input.classId,
        lecturerId: input.lecturerId,
        roomId: input.roomId,
        startTime: rawStart,
        endTime: rawEnd,
        confirmApprovedOverride: Boolean(input.confirmApprovedOverride),
      });
    } else {
      db.prepare(
        `INSERT INTO sessions (id, class_id, lecturer_id, room_id, start_time, end_time, version)
         VALUES (?, ?, ?, ?, ?, ?, 1)`
      ).run(id, input.classId, input.lecturerId, input.roomId, rawStart, rawEnd);
      recordAuditLog(db, actorId, "CREATE_SESSION", "session", id, {
        classId: input.classId,
        lecturerId: input.lecturerId,
        roomId: input.roomId,
        startTime: rawStart,
        endTime: rawEnd,
      });
    }

    return db
      .prepare(
        `SELECT s.id, s.class_id, s.lecturer_id, s.room_id, s.start_time, s.end_time, s.version,
                c.code as class_code, c.name as class_name,
                u.name as lecturer_name, u.email as lecturer_email,
                r.code as room_code, r.building, r.floor, r.campus_id,
                cp.name as campus_name,
                (SELECT COUNT(*)
                 FROM room_changes rc
                 LEFT JOIN change_requests cr ON cr.id = rc.request_id
                 WHERE rc.session_id = s.id AND (cr.status = 'APPROVED' OR cr.id IS NULL)) as approved_change_count
         FROM sessions s
         JOIN classes c ON c.id = s.class_id
         JOIN users u ON u.id = s.lecturer_id
         JOIN rooms r ON r.id = s.room_id
         JOIN campuses cp ON cp.id = r.campus_id
         WHERE s.id = ?`
      )
      .get(id) as unknown as SessionAdminRow;
  });
}

const CSV_HEADER_ALIASES: Record<string, string> = {
  id: "id",
  code: "code",
  campusid: "campusId",
  building: "building",
  floor: "floor",
  capacity: "capacity",
  features: "features",
  isactive: "isActive",
  classid: "classId",
  classcode: "classCode",
  lecturerid: "lecturerId",
  lectureremail: "lecturerEmail",
  roomid: "roomId",
  roomcode: "roomCode",
  starttime: "startTime",
  endtime: "endTime",
};

function normalizeCsvHeader(raw: string): string {
  const cleaned = raw.trim().replace(/[_\s-]/g, "").toLowerCase();
  return CSV_HEADER_ALIASES[cleaned] ?? raw.trim();
}

/** Parses RFC-4180 CSV text (supporting UTF-8 BOM, CRLF/LF, and quoted fields). */
function parseCsvRecords(csvText: string): Array<Record<string, string>> {
  const text = csvText.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      currentRow.push(currentField);
      currentField = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") {
        i += 1;
      }
      currentRow.push(currentField);
      if (currentRow.some((cell) => cell.trim() !== "")) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = "";
    } else {
      currentField += ch;
    }
  }

  currentRow.push(currentField);
  if (currentRow.some((cell) => cell.trim() !== "")) {
    rows.push(currentRow);
  }

  if (rows.length === 0) return [];
  const headers = rows[0]!.map(normalizeCsvHeader);

  return rows.slice(1).map((cells) => {
    const record: Record<string, string> = {};
    for (let c = 0; c < headers.length; c += 1) {
      const key = headers[c];
      if (key) {
        record[key] = (cells[c] ?? "").trim();
      }
    }
    return record;
  });
}

function parseBooleanCell(raw: string | undefined): boolean | null {
  if (!raw || raw.trim() === "") return true;
  const val = raw.trim().toLowerCase();
  if (val === "1" || val === "true" || val === "yes") return true;
  if (val === "0" || val === "false" || val === "no") return false;
  return null;
}

function validateRoomsCsv(db: DatabaseSync, records: Array<Record<string, string>>): CsvPreviewResult {
  const campusIds = new Set(
    (db.prepare("SELECT id FROM campuses").all() as Array<{ id: string }>).map((c) => c.id)
  );
  const existingRoomKeys = new Set(
    (db.prepare("SELECT campus_id, code FROM rooms").all() as Array<{ campus_id: string; code: string }>)
      .map((r) => `${r.campus_id}::${r.code}`)
  );
  const seenKeys = new Set<string>();

  const validRows: ValidCsvRoomRow[] = [];
  const errors: CsvRowError[] = [];
  const duplicateRows: CsvDuplicateRow[] = [];

  for (let idx = 0; idx < records.length; idx += 1) {
    const row = records[idx]!;
    const rowNumber = idx + 1;
    const code = (row.code ?? "").trim();
    const campusId = (row.campusId ?? "").trim();
    const building = (row.building ?? "").trim();
    const floor = (row.floor ?? "").trim();
    const capacityRaw = (row.capacity ?? "").trim();

    if (!code) {
      errors.push({ rowNumber, message: "Thiếu mã phòng (code)" });
      continue;
    }
    if (!campusId) {
      errors.push({ rowNumber, message: "Thiếu mã cơ sở (campusId)" });
      continue;
    }
    if (!campusIds.has(campusId)) {
      errors.push({ rowNumber, message: `Không tìm thấy cơ sở '${campusId}'` });
      continue;
    }
    if (!building) {
      errors.push({ rowNumber, message: "Thiếu thông tin tòa nhà (building)" });
      continue;
    }
    if (!floor) {
      errors.push({ rowNumber, message: "Thiếu thông tin tầng (floor)" });
      continue;
    }
    if (!/^\d+$/.test(capacityRaw)) {
      errors.push({ rowNumber, message: "Sức chứa phải là số nguyên dương" });
      continue;
    }
    const capacity = Number(capacityRaw);
    if (!Number.isSafeInteger(capacity) || capacity <= 0 || capacity > 2000) {
      errors.push({ rowNumber, message: "Sức chứa phải lớn hơn 0 và tối đa 2000" });
      continue;
    }

    const isActive = parseBooleanCell(row.isActive);
    if (isActive === null) {
      errors.push({ rowNumber, message: "Trạng thái hoạt động (isActive) không hợp lệ" });
      continue;
    }

    const compositeKey = `${campusId}::${code}`;
    if (existingRoomKeys.has(compositeKey) || seenKeys.has(compositeKey)) {
      duplicateRows.push({
        rowNumber,
        key: code,
        message: `Phòng '${code}' đã tồn tại ở cơ sở '${campusId}' hoặc bị trùng trong tệp`,
      });
      continue;
    }

    seenKeys.add(compositeKey);
    const featureTokens = (row.features ?? "")
      .split(/[|;,]/)
      .map((f) => f.trim())
      .filter(Boolean);

    validRows.push({
      rowNumber,
      code,
      campusId,
      building,
      floor,
      capacity,
      isActive,
      features: normalizeRoomFeatures(featureTokens),
    });
  }

  return {
    entityType: "rooms",
    totalRows: records.length,
    validRows,
    errors,
    duplicateRows,
  };
}

function validateSessionsCsv(
  db: DatabaseSync,
  records: Array<Record<string, string>>
): CsvPreviewResult {
  const classes = db.prepare("SELECT id, code FROM classes").all() as Array<{
    id: string;
    code: string;
  }>;
  const classById = new Map(classes.map((c) => [c.id, c.id]));
  const classByCode = new Map(classes.map((c) => [c.code, c.id]));

  const users = db.prepare("SELECT id, email, role FROM users").all() as Array<{
    id: string;
    email: string;
    role: string;
  }>;
  const userById = new Map(users.map((u) => [u.id, u]));
  const userByEmail = new Map(users.map((u) => [u.email.toLowerCase(), u]));

  const rooms = db.prepare("SELECT id, code, is_active FROM rooms").all() as Array<{
    id: string;
    code: string;
    is_active: number;
  }>;
  const roomById = new Map(rooms.map((r) => [r.id, r]));
  const roomByCode = new Map(rooms.map((r) => [r.code, r]));

  const existingSessions = db
    .prepare("SELECT id, class_id, lecturer_id, room_id, start_time, end_time FROM sessions")
    .all() as Array<{
    id: string;
    class_id: string;
    lecturer_id: string;
    room_id: string;
    start_time: string;
    end_time: string;
  }>;

  const existingSessionIds = new Set(existingSessions.map((s) => s.id));
  const trackedSessions = existingSessions.map((s) => ({
    id: s.id,
    classId: s.class_id,
    lecturerId: s.lecturer_id,
    roomId: s.room_id,
    startMs: Date.parse(s.start_time),
    endMs: Date.parse(s.end_time),
  }));
  const seenIds = new Set<string>();

  const validRows: ValidCsvSessionRow[] = [];
  const errors: CsvRowError[] = [];
  const duplicateRows: CsvDuplicateRow[] = [];

  for (let idx = 0; idx < records.length; idx += 1) {
    const row = records[idx]!;
    const rowNumber = idx + 1;
    const rowId = (row.id ?? "").trim() || undefined;

    const classId = row.classId
      ? classById.get(row.classId)
      : row.classCode
        ? classByCode.get(row.classCode)
        : undefined;
    if (!classId) {
      errors.push({ rowNumber, message: "Không tìm thấy lớp học hợp lệ" });
      continue;
    }

    const lecturer = row.lecturerId
      ? userById.get(row.lecturerId)
      : row.lecturerEmail
        ? userByEmail.get(row.lecturerEmail.toLowerCase())
        : undefined;
    if (!lecturer || lecturer.role !== "LECTURER") {
      errors.push({ rowNumber, message: "Không tìm thấy giảng viên hợp lệ" });
      continue;
    }

    const room = row.roomId
      ? roomById.get(row.roomId)
      : row.roomCode
        ? roomByCode.get(row.roomCode)
        : undefined;
    if (!room || room.is_active !== 1) {
      errors.push({ rowNumber, message: "Không tìm thấy phòng học hoặc phòng đã ngừng hoạt động" });
      continue;
    }

    const rawStart = (row.startTime ?? "").trim();
    const rawEnd = (row.endTime ?? "").trim();
    if (
      !ISO_DATETIME_WITH_OFFSET_REGEX.test(rawStart) ||
      !ISO_DATETIME_WITH_OFFSET_REGEX.test(rawEnd)
    ) {
      errors.push({
        rowNumber,
        message: "Thời gian buổi học phải theo định dạng ISO-8601 kèm múi giờ",
      });
      continue;
    }
    const startMs = Date.parse(rawStart);
    const endMs = Date.parse(rawEnd);
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
      errors.push({
        rowNumber,
        message: "Thời gian kết thúc buổi học phải sau thời gian bắt đầu",
      });
      continue;
    }

    if (rowId && (existingSessionIds.has(rowId) || seenIds.has(rowId))) {
      duplicateRows.push({
        rowNumber,
        key: rowId,
        message: `Buổi học '${rowId}' đã tồn tại hoặc bị trùng trong tệp`,
      });
      continue;
    }

    const exactDuplicate = trackedSessions.some(
      (s) =>
        s.classId === classId &&
        s.lecturerId === lecturer.id &&
        s.roomId === room.id &&
        s.startMs === startMs &&
        s.endMs === endMs
    );
    if (exactDuplicate) {
      duplicateRows.push({
        rowNumber,
        key: `${classId}@${rawStart}`,
        message: "Buổi học đã tồn tại hoặc bị trùng lặp trong tệp",
      });
      continue;
    }

    const hasConflict = trackedSessions.some(
      (s) =>
        (s.roomId === room.id || s.lecturerId === lecturer.id) &&
        s.startMs < endMs &&
        s.endMs > startMs
    );
    if (hasConflict) {
      errors.push({
        rowNumber,
        message: "Trùng lịch phòng học hoặc giảng viên trong khung giờ này",
      });
      continue;
    }

    if (rowId) seenIds.add(rowId);
    trackedSessions.push({
      id: rowId ?? `csv-${rowNumber}`,
      classId,
      lecturerId: lecturer.id,
      roomId: room.id,
      startMs,
      endMs,
    });

    validRows.push({
      rowNumber,
      id: rowId,
      classId,
      lecturerId: lecturer.id,
      roomId: room.id,
      startTime: rawStart,
      endTime: rawEnd,
      startMs,
      endMs,
    });
  }

  return {
    entityType: "sessions",
    totalRows: records.length,
    validRows,
    errors,
    duplicateRows,
  };
}

/**
 * Parses and validates a CSV string (with BOM + CRLF/LF support) in dry-run mode
 * without mutating the database.
 */
export function previewCsvImport(
  db: DatabaseSync,
  entityType: CsvEntityType,
  csvText: string
): CsvPreviewResult {
  const records = parseCsvRecords(csvText);
  if (entityType === "rooms") {
    return validateRoomsCsv(db, records);
  }
  return validateSessionsCsv(db, records);
}

/**
 * Commits valid rows from a CSV import idempotently inside a transaction,
 * skipping duplicates and invalid rows without aborting valid rows, and writes an audit log.
 */
export function commitCsvImport(
  db: DatabaseSync,
  actorId: string,
  entityType: CsvEntityType,
  csvText: string
): CsvCommitResult {
  const records = parseCsvRecords(csvText);

  return withTransaction(db, () => {
    const preview =
      entityType === "rooms" ? validateRoomsCsv(db, records) : validateSessionsCsv(db, records);

    let inserted = 0;

    if (entityType === "rooms") {
      const insertRoom = db.prepare(
        `INSERT OR IGNORE INTO rooms (id, code, campus_id, building, floor, capacity, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      );
      const insertFeature = db.prepare(
        `INSERT OR IGNORE INTO room_features (id, room_id, feature_code, feature_label)
         VALUES (?, ?, ?, ?)`
      );

      for (const row of preview.validRows as ValidCsvRoomRow[]) {
        const roomId = uid("r");
        const res = insertRoom.run(
          roomId,
          row.code,
          row.campusId,
          row.building,
          row.floor,
          row.capacity,
          row.isActive ? 1 : 0
        );
        if (Number(res.changes) > 0) {
          inserted += 1;
          for (const feat of row.features) {
            insertFeature.run(uid("rf"), roomId, feat.featureCode, feat.featureLabel);
          }
        }
      }
    } else {
      const insertSession = db.prepare(
        `INSERT OR IGNORE INTO sessions (id, class_id, lecturer_id, room_id, start_time, end_time, version)
         VALUES (?, ?, ?, ?, ?, ?, 1)`
      );

      for (const row of preview.validRows as ValidCsvSessionRow[]) {
        const sessionId = row.id ?? uid("ses");
        const res = insertSession.run(
          sessionId,
          row.classId,
          row.lecturerId,
          row.roomId,
          row.startTime,
          row.endTime
        );
        if (Number(res.changes) > 0) {
          inserted += 1;
        }
      }
    }

    const skipped = preview.totalRows - inserted;
    recordAuditLog(
      db,
      actorId,
      entityType === "rooms" ? "IMPORT_CSV_ROOMS" : "IMPORT_CSV_SESSIONS",
      "import",
      entityType,
      {
        totalRows: preview.totalRows,
        inserted,
        skipped,
        errorCount: preview.errors.length,
        duplicateCount: preview.duplicateRows.length,
      }
    );

    return {
      entityType,
      totalRows: preview.totalRows,
      inserted,
      skipped,
      errors: preview.errors,
    };
  });
}

export interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  role: Role;
  is_active: number;
}

export interface SystemSettings {
  allowReject: boolean;
  minLeadHours: number;
  rankingWeights: {
    capacityFit: number;
    sameBuilding: number;
    featureMatch: number;
  };
}

export interface UpdateSystemSettingsInput {
  allowReject?: boolean;
  minLeadHours?: number;
  rankingWeights?: Partial<SystemSettings["rankingWeights"]>;
}

const DEFAULT_SYSTEM_SETTINGS: SystemSettings = {
  allowReject: false,
  minLeadHours: 12,
  rankingWeights: {
    capacityFit: 50,
    sameBuilding: 30,
    featureMatch: 20,
  },
};

function countActiveAdmins(db: DatabaseSync): number {
  const row = db
    .prepare("SELECT COUNT(*) as count FROM users WHERE role = 'ADMIN' AND is_active = 1")
    .get() as { count: number };
  return row.count;
}

/** Lists all user accounts without exposing password hashes. */
export function listUsers(db: DatabaseSync): AdminUserRow[] {
  return db
    .prepare("SELECT id, name, email, role, is_active FROM users ORDER BY role ASC, name ASC")
    .all() as unknown as AdminUserRow[];
}

/** Creates an active user account with a hashed password and records an audit log entry. */
export function createUser(
  db: DatabaseSync,
  actorId: string,
  input: { name: string; email: string; password: string; role: Role }
): AdminUserRow {
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();

  return withTransaction(db, () => {
    const existing = db
      .prepare("SELECT id FROM users WHERE LOWER(email) = ?")
      .get(email) as { id: string } | undefined;
    if (existing) {
      throw new DomainError(409, "Email này đã tồn tại trong hệ thống", "EMAIL_EXISTS");
    }

    const id = uid("u");
    const passwordHash = hashPassword(input.password);
    db.prepare(
      `INSERT INTO users (id, name, email, password_hash, role, is_active)
       VALUES (?, ?, ?, ?, ?, 1)`
    ).run(id, name, email, passwordHash, input.role);

    recordAuditLog(db, actorId, "CREATE_USER", "user", id, {
      name,
      email,
      role: input.role,
    });

    return {
      id,
      name,
      email,
      role: input.role,
      is_active: 1,
    };
  });
}

/** Changes a user's role while preventing demotion of the last active ADMIN. */
export function updateUserRole(
  db: DatabaseSync,
  actorId: string,
  userId: string,
  role: Role
): AdminUserRow {
  return withTransaction(db, () => {
    const user = db
      .prepare("SELECT id, name, email, role, is_active FROM users WHERE id = ?")
      .get(userId) as AdminUserRow | undefined;
    if (!user) {
      throw new DomainError(404, "Không tìm thấy người dùng", "USER_NOT_FOUND");
    }

    if (user.role === "ADMIN" && user.is_active === 1 && role !== "ADMIN" && countActiveAdmins(db) <= 1) {
      throw new DomainError(
        409,
        "Không thể hạ quyền quản trị viên hoạt động cuối cùng",
        "LAST_ADMIN"
      );
    }

    db.prepare("UPDATE users SET role = ? WHERE id = ?").run(role, userId);
    recordAuditLog(db, actorId, "UPDATE_USER_ROLE", "user", userId, {
      email: user.email,
      previousRole: user.role,
      nextRole: role,
    });

    return { ...user, role };
  });
}

/** Locks or unlocks a user account while blocking self-lock and locking the last active ADMIN. */
export function toggleUserActive(
  db: DatabaseSync,
  actorId: string,
  userId: string,
  isActive: boolean
): AdminUserRow {
  return withTransaction(db, () => {
    const user = db
      .prepare("SELECT id, name, email, role, is_active FROM users WHERE id = ?")
      .get(userId) as AdminUserRow | undefined;
    if (!user) {
      throw new DomainError(404, "Không tìm thấy người dùng", "USER_NOT_FOUND");
    }

    if (!isActive) {
      if (userId === actorId) {
        throw new DomainError(
          409,
          "Không thể tự khóa tài khoản của chính mình",
          "SELF_LOCK_FORBIDDEN"
        );
      }
      if (user.role === "ADMIN" && user.is_active === 1 && countActiveAdmins(db) <= 1) {
        throw new DomainError(
          409,
          "Không thể khóa quản trị viên hoạt động cuối cùng",
          "LAST_ADMIN"
        );
      }
    }

    const nextActive = isActive ? 1 : 0;
    db.prepare("UPDATE users SET is_active = ? WHERE id = ?").run(nextActive, userId);
    recordAuditLog(db, actorId, isActive ? "UNLOCK_USER" : "LOCK_USER", "user", userId, {
      email: user.email,
      isActive,
    });

    return { ...user, is_active: nextActive };
  });
}

/** Returns default system settings merged with any persisted rows in `system_settings`. */
export function getSystemSettings(db: DatabaseSync): SystemSettings {
  const rows = db
    .prepare("SELECT key, value_json FROM system_settings")
    .all() as Array<{ key: string; value_json: string }>;

  const settings: SystemSettings = {
    allowReject: DEFAULT_SYSTEM_SETTINGS.allowReject,
    minLeadHours: DEFAULT_SYSTEM_SETTINGS.minLeadHours,
    rankingWeights: { ...DEFAULT_SYSTEM_SETTINGS.rankingWeights },
  };

  for (const row of rows) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(row.value_json);
    } catch {
      continue;
    }

    if (row.key === "allowReject" && typeof parsed === "boolean") {
      settings.allowReject = parsed;
    } else if (row.key === "minLeadHours" && typeof parsed === "number" && Number.isFinite(parsed)) {
      settings.minLeadHours = parsed;
    } else if (
      row.key === "rankingWeights" &&
      parsed &&
      typeof parsed === "object" &&
      !Array.isArray(parsed)
    ) {
      const weights = parsed as Record<string, unknown>;
      if (typeof weights.capacityFit === "number" && Number.isFinite(weights.capacityFit)) {
        settings.rankingWeights.capacityFit = weights.capacityFit;
      }
      if (typeof weights.sameBuilding === "number" && Number.isFinite(weights.sameBuilding)) {
        settings.rankingWeights.sameBuilding = weights.sameBuilding;
      }
      if (typeof weights.featureMatch === "number" && Number.isFinite(weights.featureMatch)) {
        settings.rankingWeights.featureMatch = weights.featureMatch;
      }
    }
  }

  return settings;
}

/** Persists system configuration keys to `system_settings` and writes an audit log entry. */
export function updateSystemSettings(
  db: DatabaseSync,
  adminId: string,
  input: UpdateSystemSettingsInput
): SystemSettings {
  return withTransaction(db, () => {
    const current = getSystemSettings(db);
    const next: SystemSettings = {
      allowReject: input.allowReject ?? current.allowReject,
      minLeadHours: input.minLeadHours ?? current.minLeadHours,
      rankingWeights: {
        capacityFit: input.rankingWeights?.capacityFit ?? current.rankingWeights.capacityFit,
        sameBuilding: input.rankingWeights?.sameBuilding ?? current.rankingWeights.sameBuilding,
        featureMatch: input.rankingWeights?.featureMatch ?? current.rankingWeights.featureMatch,
      },
    };

    const ts = nowIso();
    const upsertStmt = db.prepare(
      `INSERT INTO system_settings (key, value, value_json, updated_at, updated_by)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET
         value = excluded.value,
         value_json = excluded.value_json,
         updated_at = excluded.updated_at,
         updated_by = excluded.updated_by`
    );

    const entries: Array<[keyof SystemSettings, unknown]> = [
      ["allowReject", next.allowReject],
      ["minLeadHours", next.minLeadHours],
      ["rankingWeights", next.rankingWeights],
    ];
    for (const [key, value] of entries) {
      const serialized = JSON.stringify(value);
      upsertStmt.run(key, serialized, serialized, ts, adminId);
    }
    // Keep legacy snake_case key in sync for roomshift.ts reject policy
    upsertStmt.run(
      "allow_reject",
      next.allowReject ? "true" : "false",
      JSON.stringify(next.allowReject),
      ts,
      adminId
    );

    recordAuditLog(db, adminId, "UPDATE_SYSTEM_SETTINGS", "system_settings", "global", {
      allowReject: next.allowReject,
      minLeadHours: next.minLeadHours,
      rankingWeights: next.rankingWeights,
    });

    return next;
  });
}

export interface TopRoomStat {
  roomId: string;
  roomCode: string;
  building: string;
  count: number;
}

export interface AnalyticsSummary {
  totalRequests: number;
  byStatus: {
    PENDING: number;
    NEEDS_REVISION: number;
    APPROVED: number;
  };
  avgProcessingMinutes: number;
  topRooms: TopRoomStat[];
}

export interface AuditLogRow {
  id: string;
  actor_id: string;
  actor_name: string;
  actor_email: string;
  action: string;
  target_type: string;
  target_id: string;
  detail_json: string;
  created_at: string;
}

export interface OutboxJobRow {
  id: string;
  room_change_id: string;
  status: "PENDING" | "SENT" | "FAILED";
  attempts: number;
  last_error: string | null;
  next_retry_at: string | null;
  created_at: string;
  class_code: string | null;
  old_room_code: string | null;
  new_room_code: string | null;
}

const CSV_FORMULA_PREFIX_REGEX = /^[\t\r ]*[=+\-@]|^[\t\r]/;

/** Escapes a CSV cell per RFC-4180 after neutralizing spreadsheet formula prefixes. */
export function escapeCsvCell(value: string): string {
  const safeValue = CSV_FORMULA_PREFIX_REGEX.test(value) ? `'${value}` : value;
  if (
    safeValue.includes(",") ||
    safeValue.includes('"') ||
    safeValue.includes("\n") ||
    safeValue.includes("\r")
  ) {
    return `"${safeValue.replace(/"/g, '""')}"`;
  }
  return safeValue;
}

/**
 * Computes room-change request KPIs: totals by status, average approval
 * lead time in minutes, and the top target rooms assigned.
 */
export function getAnalyticsSummary(db: DatabaseSync): AnalyticsSummary {
  const statusRows = db
    .prepare("SELECT status, COUNT(*) as count FROM change_requests GROUP BY status")
    .all() as Array<{ status: string; count: number }>;

  const byStatus = {
    PENDING: 0,
    NEEDS_REVISION: 0,
    APPROVED: 0,
  };

  for (const row of statusRows) {
    if (row.status === "PENDING" || row.status === "NEEDS_REVISION" || row.status === "APPROVED") {
      byStatus[row.status] = Number(row.count);
    }
  }

  const totalRequests = byStatus.PENDING + byStatus.NEEDS_REVISION + byStatus.APPROVED;

  const timingRows = db
    .prepare(
      `SELECT cr.created_at, rc.applied_at
       FROM room_changes rc
       JOIN change_requests cr ON cr.id = rc.request_id`
    )
    .all() as Array<{ created_at: string; applied_at: string }>;

  const diffs = timingRows
    .map((r) => (Date.parse(r.applied_at) - Date.parse(r.created_at)) / 60_000)
    .filter((minutes) => Number.isFinite(minutes) && minutes >= 0);

  const avgProcessingMinutes =
    diffs.length === 0
      ? 0
      : Math.round((diffs.reduce((sum, val) => sum + val, 0) / diffs.length) * 100) / 100;

  const topRooms = db
    .prepare(
      `SELECT r.id as roomId, r.code as roomCode, r.building as building, COUNT(*) as count
       FROM room_changes rc
       JOIN rooms r ON r.id = rc.new_room_id
       GROUP BY r.id, r.code, r.building
       ORDER BY count DESC, r.code ASC
       LIMIT 5`
    )
    .all() as unknown as TopRoomStat[];

  return {
    totalRequests,
    byStatus,
    avgProcessingMinutes,
    topRooms,
  };
}

/**
 * Exports all room-change requests with old/new room and approval timestamps
 * as a UTF-8 BOM-prefixed CSV string.
 */
export function exportAnalyticsCsv(db: DatabaseSync): string {
  const rows = db
    .prepare(
      `SELECT cr.id as request_id,
              c.code as class_code,
              cr.status as status,
              COALESCE(old_r.code, cur_r.code) as old_room,
              COALESCE(new_r.code, '') as new_room,
              cr.created_at as created_at,
              COALESCE(rc.applied_at, '') as applied_at
       FROM change_requests cr
       JOIN sessions s ON s.id = cr.session_id
       JOIN classes c ON c.id = s.class_id
       JOIN rooms cur_r ON cur_r.id = s.room_id
       LEFT JOIN room_changes rc ON rc.request_id = cr.id
       LEFT JOIN rooms old_r ON old_r.id = rc.old_room_id
       LEFT JOIN rooms new_r ON new_r.id = rc.new_room_id
       ORDER BY cr.created_at DESC, cr.id ASC`
    )
    .all() as Array<{
    request_id: string;
    class_code: string;
    status: string;
    old_room: string;
    new_room: string;
    created_at: string;
    applied_at: string;
  }>;

  const header = "request_id,class_code,status,old_room,new_room,created_at,applied_at";
  const dataLines = rows.map((row) =>
    [
      row.request_id,
      row.class_code,
      row.status,
      row.old_room,
      row.new_room,
      row.created_at,
      row.applied_at,
    ]
      .map((cell) => escapeCsvCell(String(cell ?? "")))
      .join(",")
  );

  return `\uFEFF${[header, ...dataLines].join("\n")}`;
}

/** Lists recent audit log entries joined with actor name and email. */
export function listAuditLogs(db: DatabaseSync, limit = 50): AuditLogRow[] {
  const safeLimit = Number.isFinite(limit) ? Math.max(1, Math.min(500, Math.floor(limit))) : 50;
  return db
    .prepare(
      `SELECT al.id, al.actor_id, u.name as actor_name, u.email as actor_email,
              al.action, al.target_type, al.target_id, al.detail_json, al.created_at
       FROM audit_logs al
       JOIN users u ON u.id = al.actor_id
       ORDER BY al.created_at DESC, al.rowid DESC
       LIMIT ?`
    )
    .all(safeLimit) as unknown as AuditLogRow[];
}

/** Lists notification outbox jobs ordered from newest to oldest. */
export function listOutboxJobs(db: DatabaseSync): OutboxJobRow[] {
  return db
    .prepare(
      `SELECT o.id, o.room_change_id, o.status, o.attempts, o.last_error, o.next_retry_at, o.created_at,
              c.code as class_code, old_r.code as old_room_code, new_r.code as new_room_code
       FROM outbox o
       LEFT JOIN room_changes rc ON rc.id = o.room_change_id
       LEFT JOIN sessions s ON s.id = rc.session_id
       LEFT JOIN classes c ON c.id = s.class_id
       LEFT JOIN rooms old_r ON old_r.id = rc.old_room_id
       LEFT JOIN rooms new_r ON new_r.id = rc.new_room_id
       ORDER BY o.created_at DESC, o.rowid DESC`
    )
    .all() as unknown as OutboxJobRow[];
}

/**
 * Retries all PENDING/FAILED outbox jobs idempotently via `processOutbox`
 * and records a `RETRY_OUTBOX` audit log entry.
 */
export function retryFailedOutbox(
  db: DatabaseSync,
  adminId: string
): { processed: number; failed: number } {
  const result = processOutbox(db);
  recordAuditLog(db, adminId, "RETRY_OUTBOX", "outbox", "batch", result);
  return result;
}
