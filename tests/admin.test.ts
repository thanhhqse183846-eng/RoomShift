import { describe, it, expect, afterEach, vi } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { createDb, hashPassword, initSchema, seedDatabase, verifyPassword } from "@/lib/db";
import { SESSION_COOKIE_NAME, signSessionToken, type SessionUser } from "@/lib/auth";
import { RoleSchema } from "@/lib/schemas";
import {
  CreateMaintenanceSchema,
  CreateUserSchema,
  ToggleUserActiveSchema,
  UpdateSystemSettingsSchema,
  UpdateUserRoleSchema,
  UpsertSessionSchema,
} from "@/lib/admin-schemas";
import {
  DomainError,
  approveChangeRequest,
  authenticateUser,
  createChangeRequest,
  findEligibleRooms,
  requestRevision,
} from "@/lib/services/roomshift";
import {
  commitCsvImport,
  createMaintenanceWindow,
  createUser,
  escapeCsvCell,
  exportAnalyticsCsv,
  getAnalyticsSummary,
  getSystemSettings,
  listAcademics,
  listAuditLogs,
  listInfrastructure,
  listMaintenanceWindows,
  listOutboxJobs,
  listUsers,
  previewCsvImport,
  retryFailedOutbox,
  toggleRoomActive,
  toggleUserActive,
  updateSystemSettings,
  updateUserRole,
  upsertBuilding,
  upsertCampus,
  upsertClass,
  upsertEnrollment,
  upsertFloor,
  upsertRoom,
  upsertSemester,
  upsertSession,
  upsertSubject,
} from "@/lib/services/admin";
import { POST as coordinatorApprovePost } from "@/app/api/coordinator/requests/[id]/approve/route";
import { GET as adminUsersGet, POST as adminUsersPost } from "@/app/api/admin/users/route";
import { GET as adminSettingsGet, PUT as adminSettingsPut } from "@/app/api/admin/settings/route";
import { GET as adminAnalyticsGet } from "@/app/api/admin/analytics/route";
import { GET as adminAuditLogsGet } from "@/app/api/admin/audit-logs/route";
import { GET as adminOutboxGet } from "@/app/api/admin/outbox/route";
import { POST as adminOutboxRetryPost } from "@/app/api/admin/outbox/retry/route";

let mockSessionUser: SessionUser | null = null;

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      if (name === SESSION_COOKIE_NAME && mockSessionUser) {
        return { value: signSessionToken(mockSessionUser) };
      }
      return undefined;
    },
  }),
}));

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

describe("US-24 Academic Data CRUD and US-25 CSV Import Preview/Commit (Task 3)", () => {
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

  it("US-24: upsertSemester, upsertSubject, upsertClass, upsertEnrollment create/update records and write audit_logs", () => {
    const db = setupSeededDb();

    const sem = upsertSemester(db, "u-admin-1", {
      code: "FALL2026",
      name: "Học kỳ Mùa Thu 2026",
      startDate: "2026-09-01",
      endDate: "2026-12-31",
      isActive: true,
    });
    expect(sem.code).toBe("FALL2026");

    const updatedSem = upsertSemester(db, "u-admin-1", {
      id: sem.id,
      code: "FALL2026",
      name: "Học kỳ Fall 2026",
      startDate: "2026-09-01",
      endDate: "2026-12-31",
      isActive: true,
    });
    expect(updatedSem.name).toBe("Học kỳ Fall 2026");

    const subj = upsertSubject(db, "u-admin-1", {
      code: "SWP391",
      name: "Software Development Project",
      credits: 3,
    });
    expect(subj.code).toBe("SWP391");

    const updatedSubj = upsertSubject(db, "u-admin-1", {
      id: subj.id,
      code: "SWP391",
      name: "Đồ án Phát triển Phần mềm",
      credits: 4,
    });
    expect(updatedSubj.credits).toBe(4);

    const cls = upsertClass(db, "u-admin-1", {
      code: "SE1803",
      name: "Kỹ thuật phần mềm 1803",
    });
    expect(cls.code).toBe("SE1803");

    const updatedCls = upsertClass(db, "u-admin-1", {
      id: cls.id,
      code: "SE1803",
      name: "KTPM 1803",
    });
    expect(updatedCls.name).toBe("KTPM 1803");

    const enr = upsertEnrollment(db, "u-admin-1", {
      classId: cls.id,
      studentId: "u-stu-1",
    });
    expect(enr.class_id).toBe(cls.id);
    expect(enr.student_id).toBe("u-stu-1");

    const academics = listAcademics(db);
    expect(academics.semesters.some((s) => s.id === sem.id && s.name === "Học kỳ Fall 2026")).toBe(true);
    expect(academics.subjects.some((s) => s.id === subj.id && s.credits === 4)).toBe(true);
    expect(academics.classes.some((c) => c.id === cls.id && c.name === "KTPM 1803")).toBe(true);
    expect(academics.enrollments.some((e) => e.id === enr.id)).toBe(true);

    const logs = db
      .prepare("SELECT action, target_type, target_id FROM audit_logs")
      .all() as Array<{ action: string; target_type: string; target_id: string }>;
    expect(logs.some((l) => l.target_type === "semester" && l.target_id === sem.id)).toBe(true);
    expect(logs.some((l) => l.target_type === "subject" && l.target_id === subj.id)).toBe(true);
    expect(logs.some((l) => l.target_type === "class" && l.target_id === cls.id)).toBe(true);
    expect(logs.some((l) => l.target_type === "enrollment" && l.target_id === enr.id)).toBe(true);
  });

  it("US-24: upsertSession validates ISO offset timestamps and detects room AND lecturer conflicts (SESSION_CONFLICT)", () => {
    const db = setupSeededDb();

    // Schema must reject timezone-naive session timestamps
    expect(() =>
      UpsertSessionSchema.parse({
        classId: "cls-1",
        lecturerId: "u-lec-1",
        roomId: "r-302",
        startTime: "2026-12-03T08:00:00",
        endTime: "2026-12-03T10:00:00+07:00",
      })
    ).toThrow();

    // ses-1: u-lec-1 in r-101 from 2026-12-02T07:30:00+07:00 to 09:30:00+07:00
    // 1. Room conflict (different lecturer u-lec-2 in r-101 overlapping 08:00-09:00, even with Z offset!)
    let roomErr: unknown;
    try {
      upsertSession(db, "u-admin-1", {
        classId: "cls-2",
        lecturerId: "u-lec-2",
        roomId: "r-101",
        startTime: "2026-12-02T01:00:00Z", // 08:00+07:00
        endTime: "2026-12-02T02:00:00Z", // 09:00+07:00
      });
    } catch (e) {
      roomErr = e;
    }
    expect(roomErr).toBeInstanceOf(DomainError);
    expect((roomErr as DomainError).statusCode).toBe(409);
    expect((roomErr as DomainError).code).toBe("SESSION_CONFLICT");

    // 2. Lecturer conflict (u-lec-1 in free room r-302 overlapping 08:00-09:00)
    let lecErr: unknown;
    try {
      upsertSession(db, "u-admin-1", {
        classId: "cls-1",
        lecturerId: "u-lec-1",
        roomId: "r-302",
        startTime: "2026-12-02T08:00:00+07:00",
        endTime: "2026-12-02T09:00:00+07:00",
      });
    } catch (e) {
      lecErr = e;
    }
    expect(lecErr).toBeInstanceOf(DomainError);
    expect((lecErr as DomainError).statusCode).toBe(409);
    expect((lecErr as DomainError).code).toBe("SESSION_CONFLICT");

    // 3. Adjacent non-overlapping session in r-101 for u-lec-1 succeeds (09:30 already taken by ses-3 for u-lec-1, so 11:30-13:30)
    const created = upsertSession(db, "u-admin-1", {
      classId: "cls-1",
      lecturerId: "u-lec-1",
      roomId: "r-101",
      startTime: "2026-12-02T11:30:00+07:00",
      endTime: "2026-12-02T13:30:00+07:00",
    });
    expect(created.room_id).toBe("r-101");
  });

  it("US-24: updating a session with an APPROVED room_change requires confirmApprovedOverride: true", () => {
    const db = setupSeededDb();

    // Create & approve a change request for ses-1 (moves ses-1 to r-201)
    const req = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1",
      reason: "Cần phòng đủ 40 chỗ",
      studentCount: 40,
      requiredFeatures: ["PROJECTOR", "AUDIO"],
    });
    approveChangeRequest(db, "u-coord-1", String(req.id), "r-201");

    // Attempting to update ses-1 without confirmApprovedOverride must throw APPROVED_CHANGE_WARNING
    let warnErr: unknown;
    try {
      upsertSession(db, "u-admin-1", {
        id: "ses-1",
        classId: "cls-1",
        lecturerId: "u-lec-1",
        roomId: "r-302",
        startTime: "2026-12-02T07:30:00+07:00",
        endTime: "2026-12-02T09:30:00+07:00",
      });
    } catch (e) {
      warnErr = e;
    }
    expect(warnErr).toBeInstanceOf(DomainError);
    expect((warnErr as DomainError).statusCode).toBe(409);
    expect((warnErr as DomainError).code).toBe("APPROVED_CHANGE_WARNING");

    // Passing confirmApprovedOverride: true succeeds and writes audit_logs
    const updated = upsertSession(db, "u-admin-1", {
      id: "ses-1",
      classId: "cls-1",
      lecturerId: "u-lec-1",
      roomId: "r-302",
      startTime: "2026-12-02T07:30:00+07:00",
      endTime: "2026-12-02T09:30:00+07:00",
      confirmApprovedOverride: true,
    });
    expect(updated.room_id).toBe("r-302");

    const log = db
      .prepare(
        "SELECT action, target_type, target_id, detail_json FROM audit_logs WHERE target_type = 'session' AND target_id = 'ses-1' ORDER BY created_at DESC LIMIT 1"
      )
      .get() as { action: string; target_type: string; target_id: string; detail_json: string } | undefined;
    expect(log?.action).toBe("UPDATE_SESSION");
    expect(JSON.parse(log?.detail_json || "{}").confirmApprovedOverride).toBe(true);
  });

  it("US-25: previewCsvImport parses BOM + CRLF/LF CSV cleanly without mutating DB and reports 1-based row errors & duplicates", () => {
    const db = setupSeededDb();
    const roomCountBefore = (db.prepare("SELECT COUNT(*) as c FROM rooms").get() as { c: number }).c;

    const csvWithBomAndCrlf =
      "\uFEFFcode,campusId,building,floor,capacity,features\r\n" +
      'C1.101,c-1,"Tòa C1",Tầng 1,45,PROJECTOR|AUDIO\r\n' +
      "101,c-1,Tòa nhà Chính,Tầng 1,35,PROJECTOR\r\n" + // already exists in DB -> duplicate
      ",c-1,Tòa C1,Tầng 1,30,PROJECTOR\r\n" + // row 3: missing code
      "C1.102,c-999,Tòa C1,Tầng 1,40,AUDIO\r\n" + // row 4: unknown campusId
      "C1.103,c-1,Tòa C1,Tầng 1,-5,AUDIO\n"; // row 5: invalid capacity

    const preview = previewCsvImport(db, "rooms", csvWithBomAndCrlf);

    expect(preview.totalRows).toBe(5);
    expect(preview.validRows).toHaveLength(1);
    expect(preview.validRows[0]).toMatchObject({
      rowNumber: 1,
      code: "C1.101",
      campusId: "c-1",
      capacity: 45,
    });
    expect(preview.duplicateRows).toHaveLength(1);
    expect(preview.duplicateRows[0]?.rowNumber).toBe(2);
    expect(preview.errors).toHaveLength(3);
    expect(preview.errors.map((e) => e.rowNumber)).toEqual([3, 4, 5]);
    expect(preview.errors[0]?.message).toMatch(/mã phòng/i);
    expect(preview.errors[1]?.message).toMatch(/cơ sở/i);
    expect(preview.errors[2]?.message).toMatch(/sức chứa/i);

    // Must NOT mutate DB during preview
    const roomCountAfter = (db.prepare("SELECT COUNT(*) as c FROM rooms").get() as { c: number }).c;
    expect(roomCountAfter).toBe(roomCountBefore);
  });

  it("US-25: commitCsvImport inserts valid rows idempotently, skips invalid rows without breaking valid ones, and supports sessions CSV", () => {
    const db = setupSeededDb();

    const roomsCsv =
      "\uFEFFcode,campusId,building,floor,capacity,features\r\n" +
      "C2.101,c-1,Tòa C2,Tầng 1,50,PROJECTOR|AUDIO\r\n" +
      "C2.BAD,c-1,Tòa C2,Tầng 1,0,PROJECTOR\r\n" +
      "C2.102,c-2,Tòa C2,Tầng 2,60,COMPUTER_LAB\r\n";

    // First commit: inserts 2 valid rooms, skips 1 invalid row
    const commit1 = commitCsvImport(db, "u-admin-1", "rooms", roomsCsv);
    expect(commit1.inserted).toBe(2);
    expect(commit1.skipped).toBe(1);
    expect(commit1.errors).toHaveLength(1);
    expect(commit1.errors[0]?.rowNumber).toBe(2);

    // Second commit with same file: idempotent — 0 inserted, no duplicates created
    const commit2 = commitCsvImport(db, "u-admin-1", "rooms", roomsCsv);
    expect(commit2.inserted).toBe(0);
    expect(commit2.skipped).toBe(3);
    expect(commit2.errors).toHaveLength(1);

    const c2Rows = db
      .prepare("SELECT code FROM rooms WHERE code IN ('C2.101', 'C2.102')")
      .all() as Array<{ code: string }>;
    expect(c2Rows).toHaveLength(2);

    // Sessions CSV preview & commit
    const sessionsCsv =
      "classId,lecturerId,roomId,startTime,endTime\n" +
      "cls-1,u-lec-1,r-302,2026-12-04T07:30:00+07:00,2026-12-04T09:30:00+07:00\n" +
      "cls-2,u-lec-2,r-101,2026-12-02T08:00:00+07:00,2026-12-02T09:00:00+07:00\n" + // conflicts with ses-1 on r-101
      "cls-1,u-lec-1,r-302,2026-12-04T10:00:00,2026-12-04T11:30:00+07:00\n"; // missing timezone offset

    const sesPreview = previewCsvImport(db, "sessions", sessionsCsv);
    expect(sesPreview.totalRows).toBe(3);
    expect(sesPreview.validRows).toHaveLength(1);
    expect(sesPreview.errors).toHaveLength(2);

    const sesCommit1 = commitCsvImport(db, "u-admin-1", "sessions", sessionsCsv);
    expect(sesCommit1.inserted).toBe(1);
    expect(sesCommit1.skipped).toBe(2);
    expect(sesCommit1.errors).toHaveLength(2);

    // Re-running sessions CSV is idempotent
    const sesCommit2 = commitCsvImport(db, "u-admin-1", "sessions", sessionsCsv);
    expect(sesCommit2.inserted).toBe(0);
    expect(sesCommit2.skipped).toBe(3);

    const auditLogs = db
      .prepare("SELECT action, target_type FROM audit_logs WHERE target_type = 'import'")
      .all() as Array<{ action: string; target_type: string }>;
    expect(auditLogs.length).toBeGreaterThanOrEqual(4);
  });
});

describe("US-26 User & Role Management and US-27 System Settings (Task 4)", () => {
  const openDbs: DatabaseSync[] = [];

  function setupSeededDb(): DatabaseSync {
    const db = createDb(":memory:");
    seedDatabase(db);
    openDbs.push(db);
    return db;
  }

  afterEach(() => {
    mockSessionUser = null;
    while (openDbs.length > 0) {
      openDbs.pop()?.close();
    }
  });

  it("US-26: validates schemas and createUser hashes password, sets is_active = 1, rejects duplicate email (EMAIL_EXISTS), and writes audit_logs", () => {
    const db = setupSeededDb();

    const parsed = CreateUserSchema.parse({
      name: "  ThS. Nguyễn Giảng Viên Mới  ",
      email: "NewLec@RoomShift.edu.vn",
      password: "Password@123",
      role: "LECTURER",
    });
    expect(parsed.name).toBe("ThS. Nguyễn Giảng Viên Mới");

    const created = createUser(db, "u-admin-1", parsed);
    expect(created.id).toBeTruthy();
    expect(created.email).toBe("newlec@roomshift.edu.vn");
    expect(created.role).toBe("LECTURER");
    expect(created.is_active).toBe(1);
    expect("password_hash" in created).toBe(false);

    // Stored hash is scrypt-hashed, verifies via verifyPassword, and authenticates cleanly
    const rawRow = db
      .prepare("SELECT password_hash, is_active FROM users WHERE id = ?")
      .get(created.id) as { password_hash: string; is_active: number };
    expect(rawRow.password_hash.startsWith("scrypt:")).toBe(true);
    expect(verifyPassword("Password@123", rawRow.password_hash)).toBe(true);
    expect(rawRow.is_active).toBe(1);
    expect(authenticateUser(db, "newlec@roomshift.edu.vn", "Password@123")?.id).toBe(created.id);

    // listUsers omits password_hash
    const users = listUsers(db);
    expect(users.some((u) => u.id === created.id)).toBe(true);
    expect(users.every((u) => !("password_hash" in u))).toBe(true);

    // Duplicate email (case-insensitive) throws DomainError(409, ..., "EMAIL_EXISTS")
    let dupErr: unknown;
    try {
      createUser(db, "u-admin-1", {
        name: "Duplicate User",
        email: "NEWLEC@roomshift.edu.vn",
        password: "Password@123",
        role: "STUDENT",
      });
    } catch (e) {
      dupErr = e;
    }
    expect(dupErr).toBeInstanceOf(DomainError);
    expect((dupErr as DomainError).statusCode).toBe(409);
    expect((dupErr as DomainError).code).toBe("EMAIL_EXISTS");

    const audit = db
      .prepare("SELECT action, target_type, target_id FROM audit_logs WHERE target_type = 'user' AND target_id = ?")
      .get(created.id) as { action: string; target_type: string; target_id: string } | undefined;
    expect(audit).toEqual({
      action: "CREATE_USER",
      target_type: "user",
      target_id: created.id,
    });
  });

  it("US-26: updateUserRole promotes substitute coordinator and blocks demoting the last active ADMIN (LAST_ADMIN)", () => {
    const db = setupSeededDb();

    const roleInput = UpdateUserRoleSchema.parse({ userId: "u-lec-1", role: "COORDINATOR" });
    const promoted = updateUserRole(db, "u-admin-1", roleInput.userId, roleInput.role);
    expect(promoted.role).toBe("COORDINATOR");

    // Only u-admin-1 is an active ADMIN right now -> demoting must fail with LAST_ADMIN
    let lastAdminErr: unknown;
    try {
      updateUserRole(db, "u-admin-1", "u-admin-1", "COORDINATOR");
    } catch (e) {
      lastAdminErr = e;
    }
    expect(lastAdminErr).toBeInstanceOf(DomainError);
    expect((lastAdminErr as DomainError).statusCode).toBe(409);
    expect((lastAdminErr as DomainError).code).toBe("LAST_ADMIN");

    // Creating a second active ADMIN allows demoting the first one
    const secondAdmin = createUser(db, "u-admin-1", {
      name: "Admin Dự Phòng",
      email: "admin2@roomshift.edu.vn",
      password: "Password@123",
      role: "ADMIN",
    });
    const demoted = updateUserRole(db, secondAdmin.id, "u-admin-1", "COORDINATOR");
    expect(demoted.role).toBe("COORDINATOR");

    const roleLogs = db
      .prepare("SELECT action, target_id FROM audit_logs WHERE action = 'UPDATE_USER_ROLE'")
      .all() as Array<{ action: string; target_id: string }>;
    expect(roleLogs.map((l) => l.target_id)).toEqual(["u-lec-1", "u-admin-1"]);
  });

  it("US-26: toggleUserActive locks/unlocks accounts and blocks self-lock or locking the last active ADMIN", () => {
    const db = setupSeededDb();

    const lockInput = ToggleUserActiveSchema.parse({ userId: "u-lec-2", isActive: false });
    const locked = toggleUserActive(db, "u-admin-1", lockInput.userId, lockInput.isActive);
    expect(locked.is_active).toBe(0);
    expect(authenticateUser(db, "lecturer2@roomshift.edu.vn", "RoomShift@2026")).toBeNull();

    const unlocked = toggleUserActive(db, "u-admin-1", "u-lec-2", true);
    expect(unlocked.is_active).toBe(1);
    expect(authenticateUser(db, "lecturer2@roomshift.edu.vn", "RoomShift@2026")?.id).toBe("u-lec-2");

    // Self-lock must be blocked with 409
    let selfErr: unknown;
    try {
      toggleUserActive(db, "u-admin-1", "u-admin-1", false);
    } catch (e) {
      selfErr = e;
    }
    expect(selfErr).toBeInstanceOf(DomainError);
    expect((selfErr as DomainError).statusCode).toBe(409);

    // Locking the last active ADMIN by another actor must also be blocked with 409 LAST_ADMIN
    let lastAdminLockErr: unknown;
    try {
      toggleUserActive(db, "u-coord-1", "u-admin-1", false);
    } catch (e) {
      lastAdminLockErr = e;
    }
    expect(lastAdminLockErr).toBeInstanceOf(DomainError);
    expect((lastAdminLockErr as DomainError).statusCode).toBe(409);
    expect((lastAdminLockErr as DomainError).code).toBe("LAST_ADMIN");
  });

  it("US-26 Policy check (Issue #45 AC): ADMIN role CANNOT approve change requests and admin endpoints enforce ADMIN role", async () => {
    mockSessionUser = {
      id: "u-admin-1",
      name: "Quản trị viên Hệ thống",
      email: "admin1@roomshift.edu.vn",
      role: "ADMIN",
    };

    const approveReq = new Request("http://localhost/api/coordinator/requests/req-1/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetRoomId: "r-201" }),
    });
    const approveRes = await coordinatorApprovePost(approveReq, {
      params: Promise.resolve({ id: "req-1" }),
    });
    expect(approveRes.status).toBe(403);

    // Unauthenticated requests to /api/admin/users and /api/admin/settings -> 401
    mockSessionUser = null;
    expect((await adminUsersGet()).status).toBe(401);
    expect((await adminSettingsGet()).status).toBe(401);

    // Non-ADMIN (COORDINATOR) requests to /api/admin/users and /api/admin/settings -> 403
    mockSessionUser = {
      id: "u-coord-1",
      name: "Lê Minh Điều Phối",
      email: "coordinator1@roomshift.edu.vn",
      role: "COORDINATOR",
    };
    const userPostRes = await adminUsersPost(
      new Request("http://localhost/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Test",
          email: "test@roomshift.edu.vn",
          password: "Password@123",
          role: "STUDENT",
        }),
      })
    );
    expect(userPostRes.status).toBe(403);

    const settingsPutRes = await adminSettingsPut(
      new Request("http://localhost/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ allowReject: true }),
      })
    );
    expect(settingsPutRes.status).toBe(403);
  });

  it("US-27: getSystemSettings returns defaults merged with DB rows and updateSystemSettings persists & logs audit_logs", () => {
    const db = setupSeededDb();

    // Fresh DB returns default settings
    expect(getSystemSettings(db)).toEqual({
      allowReject: false,
      minLeadHours: 12,
      rankingWeights: {
        capacityFit: 50,
        sameBuilding: 30,
        featureMatch: 20,
      },
    });

    // Existing row in system_settings is merged with defaults
    db.prepare(
      "INSERT INTO system_settings (key, value_json, updated_at, updated_by) VALUES (?, ?, ?, ?)"
    ).run("minLeadHours", JSON.stringify(6), new Date().toISOString(), "u-admin-1");
    expect(getSystemSettings(db)).toEqual({
      allowReject: false,
      minLeadHours: 6,
      rankingWeights: {
        capacityFit: 50,
        sameBuilding: 30,
        featureMatch: 20,
      },
    });

    // Validate & update full settings
    const parsed = UpdateSystemSettingsSchema.parse({
      allowReject: true,
      minLeadHours: 4,
      rankingWeights: {
        capacityFit: 60,
        sameBuilding: 25,
        featureMatch: 15,
      },
    });
    const updated = updateSystemSettings(db, "u-admin-1", parsed);
    expect(updated).toEqual({
      allowReject: true,
      minLeadHours: 4,
      rankingWeights: {
        capacityFit: 60,
        sameBuilding: 25,
        featureMatch: 15,
      },
    });
    expect(getSystemSettings(db)).toEqual(updated);

    // Partial update preserves untouched keys
    const partial = updateSystemSettings(db, "u-admin-1", { minLeadHours: 8 });
    expect(partial).toEqual({
      allowReject: true,
      minLeadHours: 8,
      rankingWeights: {
        capacityFit: 60,
        sameBuilding: 25,
        featureMatch: 15,
      },
    });

    const rows = db
      .prepare("SELECT key, value_json, updated_by FROM system_settings")
      .all() as Array<{ key: string; value_json: string; updated_by: string | null }>;
    expect(rows.length).toBeGreaterThanOrEqual(3);
    expect(rows.every((r) => r.updated_by === "u-admin-1")).toBe(true);

    const logs = db
      .prepare("SELECT action, target_type, target_id FROM audit_logs WHERE target_type = 'system_settings'")
      .all() as Array<{ action: string; target_type: string; target_id: string }>;
    expect(logs).toHaveLength(2);
    expect(logs[0]?.action).toBe("UPDATE_SYSTEM_SETTINGS");
  });
});

describe("US-28 Analytics & CSV Export and US-29 Audit Logs & Outbox Monitor/Retry (Task 5)", () => {
  const openDbs: DatabaseSync[] = [];

  function setupSeededDb(): DatabaseSync {
    const db = createDb(":memory:");
    seedDatabase(db);
    openDbs.push(db);
    return db;
  }

  afterEach(() => {
    mockSessionUser = null;
    while (openDbs.length > 0) {
      openDbs.pop()?.close();
    }
  });

  it("US-28: getAnalyticsSummary computes totalRequests, byStatus, avgProcessingMinutes, and topRooms", () => {
    const db = setupSeededDb();

    expect(getAnalyticsSummary(db)).toEqual({
      totalRequests: 0,
      byStatus: {
        PENDING: 0,
        NEEDS_REVISION: 0,
        APPROVED: 0,
      },
      avgProcessingMinutes: 0,
      topRooms: [],
    });

    // req1: APPROVED (ses-1 -> r-201)
    const req1 = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1",
      reason: "Phòng thiếu sức chứa cho lớp 40 sinh viên",
      studentCount: 40,
      requiredFeatures: ["PROJECTOR"],
    }) as { id: string };
    approveChangeRequest(db, "u-coord-1", req1.id, "r-201");

    // Set deterministic timestamps on req1 so avgProcessingMinutes = 30
    db.prepare("UPDATE change_requests SET created_at = ? WHERE id = ?").run(
      "2026-12-02T01:00:00.000Z",
      req1.id
    );
    db.prepare("UPDATE room_changes SET applied_at = ? WHERE request_id = ?").run(
      "2026-12-02T01:30:00.000Z",
      req1.id
    );

    // req2: NEEDS_REVISION (ses-2)
    const req2 = createChangeRequest(db, "u-lec-2", {
      sessionId: "ses-2",
      reason: "Cần phòng có thêm thiết bị âm thanh",
      studentCount: 35,
      requiredFeatures: ["PROJECTOR"],
    }) as { id: string };
    requestRevision(db, "u-coord-1", req2.id, "Vui lòng nêu rõ lý do");

    // req3: PENDING (ses-3)
    createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-3",
      reason: "Cần phòng lớn hơn cho buổi ôn tập",
      studentCount: 45,
      requiredFeatures: ["PROJECTOR"],
    });

    const summary = getAnalyticsSummary(db);
    expect(summary.totalRequests).toBe(3);
    expect(summary.byStatus).toEqual({
      PENDING: 1,
      NEEDS_REVISION: 1,
      APPROVED: 1,
    });
    expect(summary.avgProcessingMinutes).toBe(30);
    expect(summary.topRooms).toEqual([
      {
        roomId: "r-201",
        roomCode: "201",
        building: "Tòa nhà Chính",
        count: 1,
      },
    ]);
  });

  it("US-28: exportAnalyticsCsv returns UTF-8 BOM, required headers, and request rows", () => {
    const db = setupSeededDb();

    const req1 = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1",
      reason: "Cần đổi sang phòng lớn hơn",
      studentCount: 40,
      requiredFeatures: ["PROJECTOR"],
    }) as { id: string };
    approveChangeRequest(db, "u-coord-1", req1.id, "r-201");

    const req2 = createChangeRequest(db, "u-lec-2", {
      sessionId: "ses-2",
      reason: "Phòng bị hỏng máy chiếu",
      studentCount: 35,
      requiredFeatures: ["PROJECTOR"],
    }) as { id: string };

    const csv = exportAnalyticsCsv(db);
    expect(csv.startsWith("\uFEFF")).toBe(true);

    const lines = csv.slice(1).trim().split(/\r?\n/);
    expect(lines[0]).toBe("request_id,class_code,status,old_room,new_room,created_at,applied_at");
    expect(lines).toHaveLength(3);

    const approvedRow = lines.find((l) => l.startsWith(`${req1.id},`));
    expect(approvedRow).toBeDefined();
    expect(approvedRow).toContain(",SWP309.1,APPROVED,101,201,");

    const pendingRow = lines.find((l) => l.startsWith(`${req2.id},`));
    expect(pendingRow).toBeDefined();
    expect(pendingRow).toContain(",PRJ301.1,PENDING,102,,");
  });

  it("US-28: escapeCsvCell and exportAnalyticsCsv apply RFC-4180 quoting and neutralize formula injection", () => {
    expect(escapeCsvCell('A1, "Lab"')).toBe('"A1, ""Lab"""');
    expect(escapeCsvCell("=CMD('calc')")).toBe("'=CMD('calc')");
    expect(escapeCsvCell("+1+1")).toBe("'+1+1");
    expect(escapeCsvCell("-1+1")).toBe("'-1+1");
    expect(escapeCsvCell("@SUM(A1:A2)")).toBe("'@SUM(A1:A2)");
    expect(escapeCsvCell(" =1+1")).toBe("' =1+1");
    expect(escapeCsvCell("\tA1")).toBe("'\tA1");
    expect(escapeCsvCell("\r=1+1")).toBe("\"'\r=1+1\"");
    expect(escapeCsvCell('=1+1,"x"')).toBe("\"'=1+1,\"\"x\"\"\"");

    const db = setupSeededDb();
    db.prepare("UPDATE classes SET code = ? WHERE id = ?").run('=SUM(A1),"B1"', "cls-1");
    db.prepare("UPDATE rooms SET code = ? WHERE id = ?").run("+HACK", "r-101");
    createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1",
      reason: "Kiểm tra CSV an toàn",
      studentCount: 30,
      requiredFeatures: ["PROJECTOR"],
    });

    const csv = exportAnalyticsCsv(db);
    const lines = csv.slice(1).trim().split(/\r?\n/);
    expect(lines[1]).toContain("\"'=SUM(A1),\"\"B1\"\"\"");
    expect(lines[1]).toContain(",'+HACK,");
  });

  it("US-28: /api/admin/analytics allows ADMIN and COORDINATOR, supports ?format=csv, and rejects LECTURER/STUDENT with 403", async () => {
    mockSessionUser = null;
    expect((await adminAnalyticsGet(new Request("http://localhost/api/admin/analytics"))).status).toBe(401);

    for (const role of ["LECTURER", "STUDENT"] as const) {
      mockSessionUser = {
        id: role === "LECTURER" ? "u-lec-1" : "u-stu-1",
        name: "Test User",
        email: `${role.toLowerCase()}@roomshift.edu.vn`,
        role,
      };
      const res = await adminAnalyticsGet(new Request("http://localhost/api/admin/analytics"));
      expect(res.status).toBe(403);
    }

    for (const role of ["COORDINATOR", "ADMIN"] as const) {
      mockSessionUser = {
        id: role === "COORDINATOR" ? "u-coord-1" : "u-admin-1",
        name: "Allowed User",
        email: `${role.toLowerCase()}@roomshift.edu.vn`,
        role,
      };
      const jsonRes = await adminAnalyticsGet(new Request("http://localhost/api/admin/analytics"));
      expect(jsonRes.status).toBe(200);
      const jsonBody = (await jsonRes.json()) as {
        summary: {
          totalRequests: number;
          byStatus: { PENDING: number; NEEDS_REVISION: number; APPROVED: number };
          avgProcessingMinutes: number;
          topRooms: unknown[];
        };
      };
      expect(jsonBody.summary).toBeDefined();
      expect(typeof jsonBody.summary.totalRequests).toBe("number");
      expect(jsonBody.summary.byStatus).toBeDefined();

      const csvRes = await adminAnalyticsGet(
        new Request("http://localhost/api/admin/analytics?format=csv")
      );
      expect(csvRes.status).toBe(200);
      expect(csvRes.headers.get("content-type")).toContain("text/csv");
      const csvBytes = new Uint8Array(await csvRes.arrayBuffer());
      expect(Array.from(csvBytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
      const csvBody = new TextDecoder("utf-8", { ignoreBOM: true }).decode(csvBytes);
      expect(csvBody.startsWith("\uFEFF")).toBe(true);
      expect(csvBody).toContain("request_id,class_code,status,old_room,new_room,created_at,applied_at");
    }
  });

  it("US-29: listAuditLogs joins actor user details, listOutboxJobs lists outbox rows, and retryFailedOutbox retries without duplicating notifications", () => {
    const db = setupSeededDb();

    // Generate audit log entries
    upsertCampus(db, "u-admin-1", { name: "Cơ sở Audit Test", address: "123 Đường Test" });
    updateSystemSettings(db, "u-admin-1", { minLeadHours: 5 });

    const allLogs = listAuditLogs(db);
    expect(allLogs.length).toBeGreaterThanOrEqual(2);
    expect(allLogs[0]?.action).toBe("UPDATE_SYSTEM_SETTINGS");
    expect(allLogs[0]?.actor_name).toBe("Quản trị viên Hệ thống");
    expect(allLogs[0]?.actor_email).toBe("admin1@roomshift.edu.vn");

    const limitedLogs = listAuditLogs(db, 1);
    expect(limitedLogs).toHaveLength(1);

    // Create and approve a request -> creates room_changes, outbox, and notifications
    const req1 = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1",
      reason: "Phòng thiếu chỗ ngồi",
      studentCount: 40,
      requiredFeatures: ["PROJECTOR"],
    }) as { id: string };
    approveChangeRequest(db, "u-coord-1", req1.id, "r-201");

    const roomChange = db
      .prepare("SELECT id FROM room_changes WHERE request_id = ?")
      .get(req1.id) as { id: string };

    // Simulate a previously failed outbox row even though notifications were already written for u-stu-1
    db.prepare(
      `UPDATE outbox
       SET status = 'FAILED', attempts = 1, last_error = 'Simulated transport error', next_retry_at = ?
       WHERE room_change_id = ?`
    ).run("2026-12-02T02:00:00.000Z", roomChange.id);

    const jobsBefore = listOutboxJobs(db);
    expect(jobsBefore).toHaveLength(1);
    expect(jobsBefore[0]).toMatchObject({
      room_change_id: roomChange.id,
      status: "FAILED",
      attempts: 1,
      last_error: "Simulated transport error",
      next_retry_at: "2026-12-02T02:00:00.000Z",
    });

    const enrolledCount = (
      db.prepare("SELECT COUNT(*) as count FROM enrollments WHERE class_id = 'cls-1'").get() as {
        count: number;
      }
    ).count;

    const retryResult = retryFailedOutbox(db, "u-admin-1");
    expect(retryResult).toEqual({ processed: 1, failed: 0 });

    const jobsAfter = listOutboxJobs(db);
    expect(jobsAfter[0]?.status).toBe("SENT");
    expect(jobsAfter[0]?.last_error).toBeNull();

    // Notifications must not be duplicated (cls-1 has 2 students: u-stu-1, u-stu-2)
    const notifCount = (
      db
        .prepare("SELECT COUNT(*) as count FROM notifications WHERE room_change_id = ?")
        .get(roomChange.id) as { count: number }
    ).count;
    expect(notifCount).toBe(enrolledCount);

    // Retry audit log recorded
    const retryAudit = db
      .prepare("SELECT action, actor_id, target_type FROM audit_logs WHERE action = 'RETRY_OUTBOX'")
      .get() as { action: string; actor_id: string; target_type: string } | undefined;
    expect(retryAudit).toEqual({
      action: "RETRY_OUTBOX",
      actor_id: "u-admin-1",
      target_type: "outbox",
    });
  });

  it("US-29: /api/admin/audit-logs, /api/admin/outbox, and /api/admin/outbox/retry enforce ADMIN-only access", async () => {
    mockSessionUser = null;
    expect((await adminAuditLogsGet(new Request("http://localhost/api/admin/audit-logs"))).status).toBe(401);
    expect((await adminOutboxGet()).status).toBe(401);
    expect((await adminOutboxRetryPost()).status).toBe(401);

    mockSessionUser = {
      id: "u-coord-1",
      name: "Lê Minh Điều Phối",
      email: "coordinator1@roomshift.edu.vn",
      role: "COORDINATOR",
    };
    expect((await adminAuditLogsGet(new Request("http://localhost/api/admin/audit-logs"))).status).toBe(403);
    expect((await adminOutboxGet()).status).toBe(403);
    expect((await adminOutboxRetryPost()).status).toBe(403);

    mockSessionUser = {
      id: "u-admin-1",
      name: "Quản trị viên Hệ thống",
      email: "admin1@roomshift.edu.vn",
      role: "ADMIN",
    };
    const logsRes = await adminAuditLogsGet(new Request("http://localhost/api/admin/audit-logs?limit=10"));
    expect(logsRes.status).toBe(200);
    const logsBody = (await logsRes.json()) as { auditLogs: unknown[] };
    expect(Array.isArray(logsBody.auditLogs)).toBe(true);

    const outboxRes = await adminOutboxGet();
    expect(outboxRes.status).toBe(200);
    const outboxBody = (await outboxRes.json()) as { jobs: unknown[] };
    expect(Array.isArray(outboxBody.jobs)).toBe(true);

    const retryRes = await adminOutboxRetryPost();
    expect(retryRes.status).toBe(200);
    const retryBody = (await retryRes.json()) as { processed: number; failed: number };
    expect(typeof retryBody.processed).toBe("number");
    expect(typeof retryBody.failed).toBe("number");
  });

  it("Review fix: prevents mixed-offset session double-booking and blocks upsertRoom deactivation with future sessions", () => {
    const db = setupSeededDb();
    const lec3 = createUser(db, "u-admin-1", {
      name: "GV Thứ Ba",
      email: "lecturer3@roomshift.edu.vn",
      password: "Password@123",
      role: "LECTURER",
    });
    // 1. Mixed-offset session overlap: ses-1 is 2026-12-02T07:30:00+07:00..09:30:00+07:00 (00:30Z..02:30Z)
    // Add a Z-offset session in r-201 at 2026-12-02T01:00:00Z..02:00:00Z (08:00..09:00+07:00)
    upsertSession(db, "u-admin-1", {
      classId: "cls-2",
      lecturerId: lec3.id,
      roomId: "r-201",
      startTime: "2026-12-02T01:00:00.000Z",
      endTime: "2026-12-02T02:00:00.000Z",
    });

    const req1 = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1",
      reason: "Kiểm tra lệch múi giờ",
      studentCount: 40,
      requiredFeatures: ["PROJECTOR"],
    }) as { id: string };

    const eligible = findEligibleRooms(db, req1.id) as Array<{ id: string }>;
    expect(eligible.some((r) => r.id === "r-201")).toBe(false);

    expect(() => approveChangeRequest(db, "u-coord-1", req1.id, "r-201")).toThrowError(DomainError);
    try {
      approveChangeRequest(db, "u-coord-1", req1.id, "r-201");
    } catch (err) {
      expect((err as DomainError).code).toBe("ROOM_CONFLICT");
    }

    // 2. upsertRoom must reject isActive: false when room has a future session
    upsertSession(db, "u-admin-1", {
      id: "ses-future-upsert",
      classId: "cls-1",
      lecturerId: "u-lec-1",
      roomId: "r-101",
      startTime: "2099-12-02T07:30:00+07:00",
      endTime: "2099-12-02T09:30:00+07:00",
    });

    expect(() =>
      upsertRoom(db, "u-admin-1", {
        id: "r-101",
        code: "101",
        campusId: "c-1",
        building: "Tòa nhà Chính",
        floor: "Tầng 1",
        capacity: 35,
        isActive: false,
        features: [],
      })
    ).toThrowError(DomainError);
  });
});
