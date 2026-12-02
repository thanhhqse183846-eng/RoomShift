import { describe, it, expect, afterEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { createDb, hashPassword, initSchema, seedDatabase } from "@/lib/db";
import { RoleSchema } from "@/lib/schemas";
import { CreateMaintenanceSchema } from "@/lib/admin-schemas";
import {
  DomainError,
  approveChangeRequest,
  authenticateUser,
  createChangeRequest,
  findEligibleRooms,
} from "@/lib/services/roomshift";
import {
  createMaintenanceWindow,
  listInfrastructure,
  listMaintenanceWindows,
  toggleRoomActive,
  upsertBuilding,
  upsertCampus,
  upsertFloor,
  upsertRoom,
} from "@/lib/services/admin";

describe("Admin Role & Additive Schema Migration (Task 1)", () => {
  const openDbs: DatabaseSync[] = [];

  function trackDb(db: DatabaseSync): DatabaseSync {
    openDbs.push(db);
    return db;
  }

  afterEach(() => {
    while (openDbs.length > 0) {
      const db = openDbs.pop();
      db?.close();
    }
  });

  it("parses ADMIN role via RoleSchema", () => {
    expect(RoleSchema.parse("ADMIN")).toBe("ADMIN");
  });

  it("creates all additive tables in initSchema", () => {
    const db = trackDb(createDb(":memory:"));
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all() as Array<{ name: string }>;
    const tableNames = new Set(tables.map((t) => t.name));

    for (const expected of [
      "buildings",
      "floors",
      "semesters",
      "subjects",
      "room_maintenance",
      "system_settings",
      "audit_logs",
    ]) {
      expect(tableNames.has(expected)).toBe(true);
    }
  });

  it("supports is_active default 1 and ADMIN role on fresh DB and migrates legacy users table safely", () => {
    // 1. Fresh DB check
    const freshDb = trackDb(createDb(":memory:"));
    const freshCols = freshDb.prepare("PRAGMA table_info(users)").all() as Array<{
      name: string;
      dflt_value: string | null;
    }>;
    const isActiveCol = freshCols.find((c) => c.name === "is_active");
    expect(isActiveCol).toBeDefined();
    expect(isActiveCol?.dflt_value).toBe("1");

    freshDb
      .prepare("INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)")
      .run("u-test-admin", "Admin Test", "admintest@roomshift.edu.vn", hashPassword("pass"), "ADMIN");
    const inserted = freshDb
      .prepare("SELECT role, is_active FROM users WHERE id = ?")
      .get("u-test-admin") as { role: string; is_active: number };
    expect(inserted).toEqual({ role: "ADMIN", is_active: 1 });

    // 2. Legacy DB migration check (old CHECK without ADMIN and without is_active)
    const legacyDb = trackDb(new DatabaseSync(":memory:"));
    legacyDb.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('LECTURER', 'COORDINATOR', 'STUDENT'))
      );
      CREATE TABLE classes (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL
      );
      CREATE TABLE enrollments (
        id TEXT PRIMARY KEY,
        class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
        student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        UNIQUE (class_id, student_id)
      );
    `);

    const pwHash = hashPassword("RoomShift@2026");
    legacyDb
      .prepare("INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)")
      .run("u-stu-legacy", "Legacy Student", "legacy@roomshift.edu.vn", pwHash, "STUDENT");
    legacyDb
      .prepare("INSERT INTO classes (id, code, name) VALUES (?, ?, ?)")
      .run("cls-legacy", "SE1800", "Legacy Class");
    legacyDb
      .prepare("INSERT INTO enrollments (id, class_id, student_id) VALUES (?, ?, ?)")
      .run("enr-legacy", "cls-legacy", "u-stu-legacy");

    // Migrate via initSchema
    initSchema(legacyDb);

    // Existing user preserved with is_active = 1
    const legacyUser = legacyDb
      .prepare("SELECT id, role, is_active FROM users WHERE id = ?")
      .get("u-stu-legacy") as { id: string; role: string; is_active: number } | undefined;
    expect(legacyUser).toEqual({ id: "u-stu-legacy", role: "STUDENT", is_active: 1 });

    // Foreign key child row still intact
    const enr = legacyDb
      .prepare("SELECT id, student_id FROM enrollments WHERE id = ?")
      .get("enr-legacy") as { id: string; student_id: string } | undefined;
    expect(enr).toEqual({ id: "enr-legacy", student_id: "u-stu-legacy" });

    // Can now insert ADMIN user into migrated DB
    legacyDb
      .prepare("INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)")
      .run("u-admin-mig", "Migrated Admin", "adminmig@roomshift.edu.vn", pwHash, "ADMIN");
    const migratedAdmin = legacyDb
      .prepare("SELECT role, is_active FROM users WHERE id = ?")
      .get("u-admin-mig") as { role: string; is_active: number };
    expect(migratedAdmin).toEqual({ role: "ADMIN", is_active: 1 });
  });

  it("seeds u-admin-1 and authenticates ADMIN user while rejecting locked accounts", () => {
    const db = trackDb(createDb(":memory:"));
    seedDatabase(db);

    const admin = authenticateUser(db, "admin1@roomshift.edu.vn", "RoomShift@2026");
    expect(admin).toEqual({
      id: "u-admin-1",
      name: "Quản trị viên Hệ thống",
      email: "admin1@roomshift.edu.vn",
      role: "ADMIN",
    });

    // Lock user and verify authenticateUser rejects
    db.prepare("UPDATE users SET is_active = 0 WHERE id = ?").run("u-admin-1");
    expect(authenticateUser(db, "admin1@roomshift.edu.vn", "RoomShift@2026")).toBeNull();
  });
});

describe("US-22 Infrastructure CRUD & Soft Delete and US-23 Room Maintenance (Task 2)", () => {
  const openDbs: DatabaseSync[] = [];

  function setupSeededDb(): DatabaseSync {
    const db = createDb(":memory:");
    seedDatabase(db);
    openDbs.push(db);
    return db;
  }

  afterEach(() => {
    while (openDbs.length > 0) {
      openDbs.pop()?.close();
    }
  });

  it("US-22: upsertCampus, upsertBuilding, upsertFloor, upsertRoom create/update entities with features and write audit_logs", () => {
    const db = setupSeededDb();

    // Create & update campus
    const campus = upsertCampus(db, "u-admin-1", {
      name: "Cơ sở 3 - Nam Sài Gòn",
      address: "Nguyễn Văn Linh, Quận 7, TP.HCM",
    });
    expect(campus.id).toBeTruthy();
    const updatedCampus = upsertCampus(db, "u-admin-1", {
      id: campus.id,
      name: "Cơ sở 3 - Quận 7",
      address: "100 Nguyễn Văn Linh, Quận 7",
    });
    expect(updatedCampus.name).toBe("Cơ sở 3 - Quận 7");

    // Create & update building
    const building = upsertBuilding(db, "u-admin-1", {
      campusId: campus.id,
      code: "B1",
      name: "Tòa B1",
    });
    expect(building.code).toBe("B1");
    const updatedBuilding = upsertBuilding(db, "u-admin-1", {
      id: building.id,
      campusId: campus.id,
      code: "B1",
      name: "Tòa nhà B1 Mới",
    });
    expect(updatedBuilding.name).toBe("Tòa nhà B1 Mới");

    // Create & update floor
    const floor = upsertFloor(db, "u-admin-1", {
      buildingId: building.id,
      name: "Tầng 1",
      floorNumber: 1,
    });
    expect(floor.floor_number).toBe(1);
    const updatedFloor = upsertFloor(db, "u-admin-1", {
      id: floor.id,
      buildingId: building.id,
      name: "Tầng 1A",
      floorNumber: 1,
    });
    expect(updatedFloor.name).toBe("Tầng 1A");

    // Create & update room with features array
    const room = upsertRoom(db, "u-admin-1", {
      code: "B1.101",
      campusId: campus.id,
      building: "Tòa nhà B1 Mới",
      floor: "Tầng 1A",
      capacity: 45,
      features: ["PROJECTOR", "AUDIO"],
    });
    expect(room.code).toBe("B1.101");
    expect(room.features.map((f) => f.feature_code).sort()).toEqual(["AUDIO", "PROJECTOR"]);

    const updatedRoom = upsertRoom(db, "u-admin-1", {
      id: room.id,
      code: "B1.101",
      campusId: campus.id,
      building: "Tòa nhà B1 Mới",
      floor: "Tầng 1A",
      capacity: 55,
      features: [{ code: "COMPUTER_LAB", label: "Phòng máy tính" }],
    });
    expect(updatedRoom.capacity).toBe(55);
    expect(updatedRoom.features).toHaveLength(1);
    expect(updatedRoom.features[0]?.feature_code).toBe("COMPUTER_LAB");

    // listInfrastructure returns all entities including new ones
    const infra = listInfrastructure(db);
    expect(infra.campuses.some((c) => c.id === campus.id)).toBe(true);
    expect(infra.buildings.some((b) => b.id === building.id)).toBe(true);
    expect(infra.floors.some((f) => f.id === floor.id)).toBe(true);
    expect(infra.rooms.some((r) => r.id === room.id && r.capacity === 55)).toBe(true);

    // audit_logs recorded for all mutations
    const logs = db
      .prepare("SELECT action, target_type, target_id FROM audit_logs ORDER BY created_at ASC")
      .all() as Array<{ action: string; target_type: string; target_id: string }>;
    expect(logs.length).toBeGreaterThanOrEqual(8);
    expect(logs.some((l) => l.target_type === "building" && l.target_id === building.id)).toBe(true);
    expect(logs.some((l) => l.target_type === "floor" && l.target_id === floor.id)).toBe(true);
    expect(logs.some((l) => l.target_type === "room" && l.target_id === room.id)).toBe(true);
  });

  it("US-22: toggleRoomActive soft-deletes idle room and blocks deactivation when room has future sessions or approved room changes", () => {
    const db = setupSeededDb();

    // r-302 has NO sessions or room changes -> soft delete succeeds
    const deactivated = toggleRoomActive(db, "u-admin-1", "r-302", false);
    expect(deactivated.is_active).toBe(0);
    const rowAfter = db.prepare("SELECT is_active FROM rooms WHERE id = ?").get("r-302") as {
      is_active: number;
    };
    expect(rowAfter.is_active).toBe(0);

    // Audit log written
    const toggleLog = db
      .prepare("SELECT action, target_type, target_id FROM audit_logs WHERE target_id = ?")
      .get("r-302") as { action: string; target_type: string; target_id: string } | undefined;
    expect(toggleLog).toBeDefined();

    // Insert a future session for r-101 -> deactivating r-101 must throw DomainError(409, ..., "ROOM_HAS_ACTIVE_SESSIONS")
    const futureStart = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const futureEnd = new Date(Date.now() + 26 * 60 * 60 * 1000).toISOString();
    db.prepare(
      "INSERT INTO sessions (id, class_id, lecturer_id, room_id, start_time, end_time, version) VALUES (?, ?, ?, ?, ?, ?, 1)"
    ).run("ses-future-1", "cls-1", "u-lec-1", "r-101", futureStart, futureEnd);

    let err1: unknown;
    try {
      toggleRoomActive(db, "u-admin-1", "r-101", false);
    } catch (e) {
      err1 = e;
    }
    expect(err1).toBeInstanceOf(DomainError);
    expect((err1 as DomainError).statusCode).toBe(409);
    expect((err1 as DomainError).code).toBe("ROOM_HAS_ACTIVE_SESSIONS");
    expect((err1 as DomainError).message).toMatch(/buổi học|lịch/i);

    // Also block deactivation when room has an approved future room_change targeting it (new_room_id)
    const futureRcStart = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
    const futureRcEnd = new Date(Date.now() + 50 * 60 * 60 * 1000).toISOString();
    db.prepare(
      "INSERT INTO sessions (id, class_id, lecturer_id, room_id, start_time, end_time, version) VALUES (?, ?, ?, ?, ?, ?, 1)"
    ).run("ses-future-2", "cls-2", "u-lec-2", "r-102", futureRcStart, futureRcEnd);
    const req = createChangeRequest(db, "u-lec-2", {
      sessionId: "ses-future-2",
      reason: "Cần phòng có đủ chỗ cho lớp",
      studentCount: 40,
      requiredFeatures: ["PROJECTOR"],
    });
    approveChangeRequest(db, "u-coord-1", String(req.id), "r-201");

    let err2: unknown;
    try {
      toggleRoomActive(db, "u-admin-1", "r-201", false);
    } catch (e) {
      err2 = e;
    }
    expect(err2).toBeInstanceOf(DomainError);
    expect((err2 as DomainError).statusCode).toBe(409);
    expect((err2 as DomainError).code).toBe("ROOM_HAS_ACTIVE_SESSIONS");
  });

  it("US-23: createMaintenanceWindow writes room_maintenance + audit_logs and returns overlapping conflictingSessions", () => {
    const db = setupSeededDb();

    // ses-1 is in r-101 from 2026-12-02T07:30:00+07:00 to 2026-12-02T09:30:00+07:00
    const result = createMaintenanceWindow(db, "u-admin-1", {
      roomId: "r-101",
      startTime: "2026-12-02T08:00:00+07:00",
      endTime: "2026-12-02T10:00:00+07:00",
      reason: "Bảo trì hệ thống máy chiếu",
    });

    expect(result.maintenance.room_id).toBe("r-101");
    expect(result.conflictingSessions.some((s) => s.id === "ses-1")).toBe(true);

    const list = listMaintenanceWindows(db, "r-101");
    expect(list).toHaveLength(1);
    expect(list[0]?.id).toBe(result.maintenance.id);

    const log = db
      .prepare("SELECT action, target_type, target_id FROM audit_logs WHERE target_id = ?")
      .get(result.maintenance.id) as { action: string; target_type: string; target_id: string } | undefined;
    expect(log).toEqual({
      action: "CREATE_MAINTENANCE",
      target_type: "room_maintenance",
      target_id: result.maintenance.id,
    });
  });

  it("US-23: overlapping room_maintenance excludes room from findEligibleRooms and blocks approveChangeRequest with ROOM_UNDER_MAINTENANCE", () => {
    const db = setupSeededDb();

    // Lecturer 1 requests change for ses-1 (2026-12-02T07:30:00+07:00 - 09:30:00+07:00)
    const req = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1",
      reason: "Cần phòng lớn hơn cho 40 sinh viên",
      studentCount: 40,
      requiredFeatures: ["PROJECTOR", "AUDIO"],
    });

    // Before maintenance, r-201 is eligible
    const eligibleBefore = findEligibleRooms(db, String(req.id));
    expect(eligibleBefore.some((r) => r.id === "r-201")).toBe(true);

    // Add maintenance window on r-201 overlapping 07:30 - 09:30
    createMaintenanceWindow(db, "u-admin-1", {
      roomId: "r-201",
      startTime: "2026-12-02T07:00:00+07:00",
      endTime: "2026-12-02T09:00:00+07:00",
      reason: "Bảo trì điều hòa",
    });

    // findEligibleRooms must now exclude r-201
    const eligibleAfter = findEligibleRooms(db, String(req.id));
    expect(eligibleAfter.some((r) => r.id === "r-201")).toBe(false);

    // approveChangeRequest targeting r-201 must throw DomainError(409, ..., "ROOM_UNDER_MAINTENANCE")
    let err: unknown;
    try {
      approveChangeRequest(db, "u-coord-1", String(req.id), "r-201");
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(DomainError);
    expect((err as DomainError).statusCode).toBe(409);
    expect((err as DomainError).code).toBe("ROOM_UNDER_MAINTENANCE");
  });

  it("US-23: adjacent back-to-back maintenance does not block room and CreateMaintenanceSchema rejects inverted time ranges", () => {
    const db = setupSeededDb();

    expect(() =>
      CreateMaintenanceSchema.parse({
        roomId: "r-201",
        startTime: "2026-12-02T10:00:00+07:00",
        endTime: "2026-12-02T09:00:00+07:00",
        reason: "Thời gian ngược",
      })
    ).toThrow();

    // Adjacent maintenance starting at 09:30 does not overlap ses-1 (07:30 - 09:30)
    const mnt = createMaintenanceWindow(db, "u-admin-1", {
      roomId: "r-201",
      startTime: "2026-12-02T09:30:00+07:00",
      endTime: "2026-12-02T11:30:00+07:00",
      reason: "Bảo trì sau giờ học",
    });
    expect(mnt.conflictingSessions).toHaveLength(1); // overlaps ses-3 (09:30 - 11:30), NOT ses-1

    const req = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1",
      reason: "Cần phòng 40 chỗ cho lớp",
      studentCount: 40,
      requiredFeatures: ["PROJECTOR", "AUDIO"],
    });
    const eligible = findEligibleRooms(db, String(req.id));
    expect(eligible.some((r) => r.id === "r-201")).toBe(true);
  });

  it("US-23 regression: rejects invalid/timezone-naive timestamps and normalizes mixed offsets (Z vs +07:00)", () => {
    const db = setupSeededDb();

    // Invalid format & timezone-naive strings must be rejected by schema
    for (const badStart of ["2026/12/02 08:00", "2026-12-02T08:00", "2026-12-02T08:00:00"]) {
      expect(() =>
        CreateMaintenanceSchema.parse({
          roomId: "r-201",
          startTime: badStart,
          endTime: "2026-12-02T10:00:00+07:00",
          reason: "Kiểm tra định dạng thời gian",
        })
      ).toThrow();
    }

    // Service must also reject timezone-naive timestamps
    expect(() =>
      createMaintenanceWindow(db, "u-admin-1", {
        roomId: "r-201",
        startTime: "2026-12-02T08:00",
        endTime: "2026-12-02T10:00:00+07:00",
        reason: "Thiếu múi giờ",
      })
    ).toThrowError(DomainError);

    // Mixed offset: ses-1 is 2026-12-02T07:30:00+07:00..09:30:00+07:00 (= 00:30Z..02:30Z)
    // Maintenance in Z: 2026-12-02T01:00:00Z..02:00:00Z overlaps ses-1 and normalizes to UTC ISO
    const mnt = createMaintenanceWindow(db, "u-admin-1", {
      roomId: "r-201",
      startTime: "2026-12-02T08:00:00+07:00",
      endTime: "2026-12-02T02:00:00Z",
      reason: "Bảo trì lệch múi giờ",
    });
    expect(mnt.maintenance.start_time).toBe("2026-12-02T01:00:00.000Z");
    expect(mnt.maintenance.end_time).toBe("2026-12-02T02:00:00.000Z");

    const req = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1",
      reason: "Cần phòng đủ 40 chỗ",
      studentCount: 40,
      requiredFeatures: ["PROJECTOR", "AUDIO"],
    });

    expect(findEligibleRooms(db, String(req.id)).some((r) => r.id === "r-201")).toBe(false);
    expect(() => approveChangeRequest(db, "u-coord-1", String(req.id), "r-201")).toThrowError(
      DomainError
    );
  });

  it("US-22 regression: toggleRoomActive does not block room if session moved into it then later moved out to another room", () => {
    const db = setupSeededDb();

    // Create a future session in r-102, move it into r-302 via room_changes, then move it out to r-202
    const futureStart = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString();
    const futureEnd = new Date(Date.now() + 74 * 60 * 60 * 1000).toISOString();
    db.prepare(
      "INSERT INTO sessions (id, class_id, lecturer_id, room_id, start_time, end_time, version) VALUES (?, ?, ?, ?, ?, ?, 1)"
    ).run("ses-moved-out", "cls-2", "u-lec-2", "r-202", futureStart, futureEnd);
    db.prepare(
      `INSERT INTO change_requests (id, session_id, requester_id, reason, student_count, required_features_json, status, created_at, updated_at, version)
       VALUES (?, ?, ?, ?, 35, '[]', 'APPROVED', ?, ?, 1)`
    ).run("req-hist-1", "ses-moved-out", "u-lec-2", "Lịch sử cũ", futureStart, futureStart);
    // Historical room_change pointing new_room_id = 'r-302', though session is now in 'r-202'
    db.prepare(
      `INSERT INTO room_changes (id, request_id, session_id, old_room_id, new_room_id, approved_by, applied_at, start_time, end_time)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run("rc-hist-1", "req-hist-1", "ses-moved-out", "r-102", "r-302", "u-coord-1", futureStart, futureStart, futureEnd);

    const toggled = toggleRoomActive(db, "u-admin-1", "r-302", false);
    expect(toggled.is_active).toBe(0);
  });
});
