import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { ISO_DATETIME_WITH_OFFSET_REGEX, type RoomFeatureInput } from "../admin-schemas";
import { FEATURE_OPTIONS } from "../format";
import { DomainError } from "./roomshift";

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
          `Không thể ngừng sử dụng phòng ${room.code} vì đang có buổi học hoặc lịch đổi phòng sắp tới`,
          "ROOM_HAS_ACTIVE_SESSIONS"
        );
      }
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
