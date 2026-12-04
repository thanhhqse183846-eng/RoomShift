import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import type { Database } from "./database-contract";
import { SharedSqliteDatabase } from "./shared-database";

const SCRYPT_KEYLEN = 64;

function legacyHashPassword(password: string): string {
  return crypto.createHash("sha256").update(`roomshift:${password}`).digest("hex");
}

/** Hash a plaintext password with a random 16-byte salt using scrypt. */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

/** Verify a plaintext password against a scrypt or legacy SHA-256 stored hash. */
export function verifyPassword(password: string, storedHash: string): boolean {
  if (storedHash.startsWith("scrypt:")) {
    const parts = storedHash.split(":");
    if (parts.length !== 3) return false;
    const [, salt, keyHex] = parts;
    if (!salt || !keyHex || keyHex.length !== SCRYPT_KEYLEN * 2 || !/^[0-9a-f]+$/i.test(keyHex)) {
      return false;
    }
    const expected = Buffer.from(keyHex, "hex");
    const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);
    return expected.length === derived.length && crypto.timingSafeEqual(expected, derived);
  }

  const legacyHex = legacyHashPassword(password);
  if (storedHash.length !== legacyHex.length || !/^[0-9a-f]+$/i.test(storedHash)) {
    return false;
  }
  const expected = Buffer.from(storedHash, "hex");
  const actual = Buffer.from(legacyHex, "hex");
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

/**
 * Rebuilds the `users` table if an existing SQLite database lacks `is_active`
 * or the `'ADMIN'` role in its `CHECK` constraint, preserving all rows and FK children.
 */
function migrateUsersTableIfNeeded(db: DatabaseSync): void {
  const usersMeta = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'")
    .get() as { sql: string } | undefined;
  const cols = db.prepare("PRAGMA table_info(users)").all() as Array<{ name: string }>;

  const hasIsActive = cols.some((c) => c.name === "is_active");
  const hasAdminRole = Boolean(usersMeta?.sql && usersMeta.sql.includes("'ADMIN'"));

  if (hasIsActive && hasAdminRole) return;

  db.exec("PRAGMA foreign_keys = OFF;");
  try {
    db.exec("BEGIN IMMEDIATE;");
    try {
      db.exec(`
        CREATE TABLE users_new (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          email TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL CHECK (role IN ('LECTURER', 'COORDINATOR', 'STUDENT', 'ADMIN')),
          is_active INTEGER NOT NULL DEFAULT 1
        );
      `);
      if (hasIsActive) {
        db.exec(`
          INSERT INTO users_new (id, name, email, password_hash, role, is_active)
          SELECT id, name, email, password_hash, role, is_active FROM users;
        `);
      } else {
        db.exec(`
          INSERT INTO users_new (id, name, email, password_hash, role, is_active)
          SELECT id, name, email, password_hash, role, 1 FROM users;
        `);
      }
      db.exec(`
        DROP TABLE users;
        ALTER TABLE users_new RENAME TO users;
        COMMIT;
      `);
    } catch (err) {
      db.exec("ROLLBACK;");
      throw err;
    }
  } finally {
    db.exec("PRAGMA foreign_keys = ON;");
  }
}

export function initSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('LECTURER', 'COORDINATOR', 'STUDENT', 'ADMIN')),
      is_active INTEGER NOT NULL DEFAULT 1
    );
  `);

  migrateUsersTableIfNeeded(db);

  db.exec(`

    CREATE TABLE IF NOT EXISTS campuses (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      address TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS rooms (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      campus_id TEXT NOT NULL REFERENCES campuses(id),
      building TEXT NOT NULL,
      floor TEXT NOT NULL,
      capacity INTEGER NOT NULL CHECK (capacity > 0),
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS room_features (
      id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      feature_code TEXT NOT NULL,
      feature_label TEXT NOT NULL,
      UNIQUE (room_id, feature_code)
    );

    CREATE TABLE IF NOT EXISTS classes (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS enrollments (
      id TEXT PRIMARY KEY,
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE (class_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      class_id TEXT NOT NULL REFERENCES classes(id),
      lecturer_id TEXT NOT NULL REFERENCES users(id),
      room_id TEXT NOT NULL REFERENCES rooms(id),
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS change_requests (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES sessions(id),
      requester_id TEXT NOT NULL REFERENCES users(id),
      reason TEXT NOT NULL,
      student_count INTEGER NOT NULL CHECK (student_count > 0),
      required_features_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL CHECK (status IN ('PENDING', 'NEEDS_REVISION', 'APPROVED', 'REJECTED', 'EXPIRED', 'CANCELLED')),
      claimed_by TEXT REFERENCES users(id),
      claimed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS request_events (
      id TEXT PRIMARY KEY,
      request_id TEXT NOT NULL REFERENCES change_requests(id) ON DELETE CASCADE,
      actor_id TEXT NOT NULL REFERENCES users(id),
      action TEXT NOT NULL,
      comment TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS room_changes (
      id TEXT PRIMARY KEY,
      request_id TEXT NOT NULL REFERENCES change_requests(id),
      session_id TEXT NOT NULL REFERENCES sessions(id),
      old_room_id TEXT NOT NULL REFERENCES rooms(id),
      new_room_id TEXT NOT NULL REFERENCES rooms(id),
      approved_by TEXT NOT NULL REFERENCES users(id),
      applied_at TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      room_change_id TEXT NOT NULL REFERENCES room_changes(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL,
      read_at TEXT,
      UNIQUE (room_change_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS outbox (
      id TEXT PRIMARY KEY,
      room_change_id TEXT NOT NULL UNIQUE REFERENCES room_changes(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK (status IN ('PENDING', 'SENT', 'FAILED')),
      attempts INTEGER NOT NULL DEFAULT 0,
      next_retry_at TEXT,
      last_error TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS map_assets (
      id TEXT PRIMARY KEY,
      campus_id TEXT NOT NULL REFERENCES campuses(id),
      building TEXT NOT NULL,
      floor TEXT NOT NULL,
      svg_or_image_url TEXT NOT NULL,
      directions_text TEXT NOT NULL,
      UNIQUE (campus_id, building, floor)
    );

    CREATE TABLE IF NOT EXISTS buildings (
      id TEXT PRIMARY KEY,
      campus_id TEXT NOT NULL REFERENCES campuses(id),
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      UNIQUE (campus_id, code)
    );

    CREATE TABLE IF NOT EXISTS floors (
      id TEXT PRIMARY KEY,
      building_id TEXT NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      floor_number INTEGER NOT NULL,
      UNIQUE (building_id, name)
    );

    CREATE TABLE IF NOT EXISTS semesters (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS subjects (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      credits INTEGER NOT NULL DEFAULT 3
    );

    CREATE TABLE IF NOT EXISTS user_notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      request_id TEXT REFERENCES change_requests(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL,
      read_at TEXT
    );

    CREATE TABLE IF NOT EXISTS room_maintenance (
      id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      reason TEXT NOT NULL,
      created_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS room_maintenances (
      id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      reason TEXT NOT NULL,
      created_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL DEFAULT '',
      value_json TEXT,
      updated_at TEXT NOT NULL,
      updated_by TEXT
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL REFERENCES users(id),
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      detail_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );
  `);

  migrateExistingSchema(db);

  db.exec(`
    INSERT OR IGNORE INTO system_settings (key, value, updated_at)
    VALUES ('allow_reject', 'true', '2026-12-02T00:00:00.000Z');
  `);
}

function migrateExistingSchema(db: DatabaseSync): void {
  // Ensure system_settings has both value and value_json columns across old/new schemas
  const settingCols = db.prepare("PRAGMA table_info(system_settings)").all() as Array<{ name: string }>;
  if (!settingCols.some((c) => c.name === "value")) {
    db.exec("ALTER TABLE system_settings ADD COLUMN value TEXT NOT NULL DEFAULT ''");
  }
  if (!settingCols.some((c) => c.name === "value_json")) {
    db.exec("ALTER TABLE system_settings ADD COLUMN value_json TEXT");
  }
  if (!settingCols.some((c) => c.name === "updated_by")) {
    db.exec("ALTER TABLE system_settings ADD COLUMN updated_by TEXT");
  }

  // Ensure campuses has is_active column for soft-delete (US-22)
  const campusCols = db.prepare("PRAGMA table_info(campuses)").all() as Array<{ name: string }>;
  if (!campusCols.some((c) => c.name === "is_active")) {
    db.exec("ALTER TABLE campuses ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1");
  }

  // Ensure change_requests has claimed_by & claimed_at columns (US-10)
  const crCols = db.prepare("PRAGMA table_info(change_requests)").all() as Array<{ name: string }>;
  if (!crCols.some((c) => c.name === "claimed_by")) {
    db.exec("ALTER TABLE change_requests ADD COLUMN claimed_by TEXT REFERENCES users(id)");
  }
  if (!crCols.some((c) => c.name === "claimed_at")) {
    db.exec("ALTER TABLE change_requests ADD COLUMN claimed_at TEXT");
  }

  // Upgrade users table CHECK constraint if existing DB lacks 'ADMIN'
  const usersSqlRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'")
    .get() as { sql?: string } | undefined;
  if (usersSqlRow?.sql && !usersSqlRow.sql.includes("'ADMIN'")) {
    db.exec("PRAGMA foreign_keys = OFF");
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(`
        CREATE TABLE users_new (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          email TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL CHECK (role IN ('LECTURER', 'COORDINATOR', 'STUDENT', 'ADMIN'))
        );
        INSERT INTO users_new (id, name, email, password_hash, role)
        SELECT id, name, email, password_hash, role FROM users;
        DROP TABLE users;
        ALTER TABLE users_new RENAME TO users;
      `);
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    } finally {
      db.exec("PRAGMA foreign_keys = ON");
    }
  }

  // Upgrade status constraints while preserving claims, child records and custom indexes.
  const crSqlRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'change_requests'")
    .get() as { sql?: string } | undefined;
  if (crSqlRow?.sql && ["'REJECTED'", "'EXPIRED'", "'CANCELLED'"].some((status) => !crSqlRow.sql!.includes(status))) {
    const dependents = db.prepare(
      "SELECT sql FROM sqlite_master WHERE tbl_name = 'change_requests' AND type IN ('index', 'trigger') AND sql IS NOT NULL"
    ).all() as Array<{ sql: string }>;
    db.exec("PRAGMA foreign_keys = OFF");
    db.exec("BEGIN IMMEDIATE");
    try {
      const crCols = db.prepare("PRAGMA table_info(change_requests)").all() as Array<{ name: string }>;
      const hasClaimedBy = crCols.some((c) => c.name === "claimed_by");
      const hasClaimedAt = crCols.some((c) => c.name === "claimed_at");
      const claimedBySelect = hasClaimedBy ? "claimed_by" : "NULL";
      const claimedAtSelect = hasClaimedAt ? "claimed_at" : "NULL";
      db.exec(`
        CREATE TABLE change_requests_new (
          id TEXT PRIMARY KEY,
          session_id TEXT NOT NULL REFERENCES sessions(id),
          requester_id TEXT NOT NULL REFERENCES users(id),
          reason TEXT NOT NULL,
          student_count INTEGER NOT NULL CHECK (student_count > 0),
          required_features_json TEXT NOT NULL DEFAULT '[]',
          status TEXT NOT NULL CHECK (status IN ('PENDING', 'NEEDS_REVISION', 'APPROVED', 'REJECTED', 'EXPIRED', 'CANCELLED')),
          claimed_by TEXT REFERENCES users(id),
          claimed_at TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          version INTEGER NOT NULL DEFAULT 1
        );
        INSERT INTO change_requests_new (rowid, id, session_id, requester_id, reason, student_count, required_features_json, status, claimed_by, claimed_at, created_at, updated_at, version)
        SELECT rowid, id, session_id, requester_id, reason, student_count, required_features_json, status, ${claimedBySelect}, ${claimedAtSelect}, created_at, updated_at, version FROM change_requests;
        DROP TABLE change_requests;
        ALTER TABLE change_requests_new RENAME TO change_requests;
      `);
      for (const { sql } of dependents) db.exec(sql);
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    } finally {
      db.exec("PRAGMA foreign_keys = ON");
    }
  }

  // Upgrade room_changes table to allow multiple reassignments (US-17) by removing UNIQUE on request_id
  const rcSqlRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'room_changes'")
    .get() as { sql?: string } | undefined;
  if (rcSqlRow?.sql && /request_id\s+TEXT\s+NOT\s+NULL\s+UNIQUE/i.test(rcSqlRow.sql)) {
    db.exec("PRAGMA foreign_keys = OFF");
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(`
        CREATE TABLE room_changes_new (
          id TEXT PRIMARY KEY,
          request_id TEXT NOT NULL REFERENCES change_requests(id),
          session_id TEXT NOT NULL REFERENCES sessions(id),
          old_room_id TEXT NOT NULL REFERENCES rooms(id),
          new_room_id TEXT NOT NULL REFERENCES rooms(id),
          approved_by TEXT NOT NULL REFERENCES users(id),
          applied_at TEXT NOT NULL,
          start_time TEXT NOT NULL,
          end_time TEXT NOT NULL
        );
        INSERT INTO room_changes_new (id, request_id, session_id, old_room_id, new_room_id, approved_by, applied_at, start_time, end_time)
        SELECT id, request_id, session_id, old_room_id, new_room_id, approved_by, applied_at, start_time, end_time FROM room_changes ORDER BY rowid ASC;
        DROP TABLE room_changes;
        ALTER TABLE room_changes_new RENAME TO room_changes;
      `);
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    } finally {
      db.exec("PRAGMA foreign_keys = ON");
    }
  }
}

export function seedDatabase(db: DatabaseSync): void {
  const pwHash = hashPassword("RoomShift@2026");
  const existing = db.prepare("SELECT COUNT(*) as count FROM users").get() as { count: number };
  if (existing.count > 0) {
    // Ensure Admin demo account & enriched multi-subject courses exist on upgraded databases
    db.prepare(
      "INSERT OR IGNORE INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)"
    ).run("u-admin-1", "Quản Trị Hệ Thống", "admin1@roomshift.edu.vn", pwHash, "ADMIN");
    seedAdditionalSubjects(db);
    return;
  }

  db.exec("BEGIN IMMEDIATE");
  try {
    const insertUser = db.prepare(
      "INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)"
    );
    insertUser.run("u-lec-1", "TS. Nguyễn Văn An", "lecturer1@roomshift.edu.vn", pwHash, "LECTURER");
    insertUser.run("u-lec-2", "ThS. Trần Thị Bình", "lecturer2@roomshift.edu.vn", pwHash, "LECTURER");
    insertUser.run("u-coord-1", "Lê Minh Điều Phối", "coordinator1@roomshift.edu.vn", pwHash, "COORDINATOR");
    insertUser.run("u-coord-2", "Phạm Thu Điều Phối", "coordinator2@roomshift.edu.vn", pwHash, "COORDINATOR");
    insertUser.run("u-stu-1", "Hoàng Sinh Viên", "student1@roomshift.edu.vn", pwHash, "STUDENT");
    insertUser.run("u-stu-2", "Võ Sinh Viên", "student2@roomshift.edu.vn", pwHash, "STUDENT");
    insertUser.run("u-stu-3", "Đặng Sinh Viên", "student3@roomshift.edu.vn", pwHash, "STUDENT");
    insertUser.run("u-admin-1", "Quản trị viên Hệ thống", "admin1@roomshift.edu.vn", pwHash, "ADMIN");

    const insertCampus = db.prepare("INSERT INTO campuses (id, name, address) VALUES (?, ?, ?)");
    insertCampus.run(
      "c-1",
      "Đại học FPT TP.HCM (Khu CNC)",
      "Lô E2a-7, Đường D1, Khu Công Nghệ Cao, P. Long Thạnh Mỹ, TP. Thủ Đức, TP.HCM"
    );
    insertCampus.run(
      "c-2",
      "Đại học FPT TP.HCM (Cơ sở NVH Sinh viên)",
      "Lưu Hữu Phước, Đông Hòa, Khu Đô thị ĐHQG TP.HCM"
    );

    const insertRoom = db.prepare(
      "INSERT INTO rooms (id, code, campus_id, building, floor, capacity, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)"
    );
    const insertFeature = db.prepare(
      "INSERT INTO room_features (id, room_id, feature_code, feature_label) VALUES (?, ?, ?, ?)"
    );

    // Core FPT HCMC rooms (Tòa nhà Chính, 6 tầng x 20 phòng = 120 phòng: 101..120 -> 601..620)
    // Preserve exact fixture IDs (r-101, r-102, r-201, r-202, r-301, r-302) & edge-case capacities
    insertRoom.run("r-101", "101", "c-1", "Tòa nhà Chính", "Tầng 1", 35, 1);
    insertRoom.run("r-102", "102", "c-1", "Tòa nhà Chính", "Tầng 1", 39, 1); // Edge case: 39 chỗ (không đủ cho lớp 40)
    insertRoom.run("r-201", "201", "c-1", "Tòa nhà Chính", "Tầng 2", 40, 1); // Edge case: đúng 40 chỗ
    insertRoom.run("r-202", "202", "c-1", "Tòa nhà Chính", "Tầng 2", 60, 1);
    insertRoom.run("r-301", "301", "c-1", "Tòa nhà Chính", "Tầng 3", 80, 0); // Inactive room
    insertRoom.run("r-302", "302", "c-1", "Tòa nhà Chính", "Tầng 3", 50, 1); // No map asset (for US-21 fallback)
    // Campus 2 room
    insertRoom.run("r-c2-101", "NVH.101", "c-2", "Tòa NVH", "Tầng 1", 70, 1);

    const featureRows: Array<[string, string, string, string]> = [
      ["rf-1", "r-101", "PROJECTOR", "Máy chiếu"],
      ["rf-2", "r-102", "PROJECTOR", "Máy chiếu"],
      ["rf-3", "r-102", "AUDIO", "Âm thanh"],
      ["rf-4", "r-201", "PROJECTOR", "Máy chiếu"],
      ["rf-5", "r-201", "AUDIO", "Âm thanh"],
      ["rf-6", "r-202", "PROJECTOR", "Máy chiếu"],
      ["rf-7", "r-202", "AUDIO", "Âm thanh"],
      ["rf-8", "r-202", "COMPUTER_LAB", "Phòng máy tính"],
      ["rf-9", "r-302", "PROJECTOR", "Máy chiếu"],
      ["rf-10", "r-302", "AUDIO", "Âm thanh"],
      ["rf-11", "r-c2-101", "PROJECTOR", "Máy chiếu"],
      ["rf-12", "r-c2-101", "AUDIO", "Âm thanh"],
    ];
    for (const row of featureRows) insertFeature.run(...row);

    // Generate the remaining rooms across all 6 floors (20 rooms per floor: x01..x20 -> 120 rooms total)
    const coreRoomIds = new Set(["r-101", "r-102", "r-201", "r-202", "r-301", "r-302"]);
    let featSeq = 100;
    for (let floor = 1; floor <= 6; floor++) {
      for (let num = 1; num <= 20; num++) {
        const code = `${floor}${String(num).padStart(2, "0")}`;
        const id = `r-${code}`;
        if (coreRoomIds.has(id)) continue;

        const capacity =
          num <= 8 ? 35 : num <= 14 ? 45 : num <= 18 ? 60 : 80;
        insertRoom.run(id, code, "c-1", "Tòa nhà Chính", `Tầng ${floor}`, capacity, 1);

        insertFeature.run(`rf-${featSeq++}`, id, "PROJECTOR", "Máy chiếu");
        insertFeature.run(`rf-${featSeq++}`, id, "AIR_CONDITIONER", "Điều hòa");
        insertFeature.run(`rf-${featSeq++}`, id, "WHITEBOARD", "Bảng trắng");
        if (num >= 10) {
          insertFeature.run(`rf-${featSeq++}`, id, "AUDIO", "Âm thanh");
        }
        if (num >= 17) {
          insertFeature.run(`rf-${featSeq++}`, id, "COMPUTER_LAB", "Phòng máy tính");
        }
      }
    }

    const insertClass = db.prepare("INSERT INTO classes (id, code, name) VALUES (?, ?, ?)");
    insertClass.run("cls-1", "SWP309.1", "Software Development Project");
    insertClass.run("cls-2", "PRJ301.1", "Java Web Application Development");

    const insertEnroll = db.prepare("INSERT INTO enrollments (id, class_id, student_id) VALUES (?, ?, ?)");
    insertEnroll.run("enr-1", "cls-1", "u-stu-1");
    insertEnroll.run("enr-2", "cls-1", "u-stu-2");
    insertEnroll.run("enr-3", "cls-2", "u-stu-3");

    const insertSession = db.prepare(
      "INSERT INTO sessions (id, class_id, lecturer_id, room_id, start_time, end_time, version) VALUES (?, ?, ?, ?, ?, ?, 1)"
    );
    // Fresh demos remain usable within the submission policy. Existing schedules are untouched.
    const dayMs = 86_400_000;
    let demoDayMs = Date.now() + 7 * 3_600_000 + dayMs;
    let demoDate = new Date(demoDayMs).toISOString().slice(0, 10);
    if (Date.parse(`${demoDate}T07:30:00+07:00`) - Date.now() < 12 * 3_600_000) {
      demoDayMs += dayMs;
      demoDate = new Date(demoDayMs).toISOString().slice(0, 10);
    }
    insertSession.run("ses-1", "cls-1", "u-lec-1", "r-101", `${demoDate}T07:30:00+07:00`, `${demoDate}T09:30:00+07:00`);
    insertSession.run("ses-2", "cls-2", "u-lec-2", "r-102", `${demoDate}T07:30:00+07:00`, `${demoDate}T09:30:00+07:00`);
    // Adjacent back-to-back session in r-201 (09:30 - 11:30) -> NOT overlapping with 07:30 - 09:30!
    insertSession.run("ses-3", "cls-1", "u-lec-1", "r-201", `${demoDate}T09:30:00+07:00`, `${demoDate}T11:30:00+07:00`);
    // Session occupying r-202 during 08:00 - 10:00 -> overlaps with 07:30 - 09:30
    insertSession.run("ses-4", "cls-2", "u-lec-2", "r-202", `${demoDate}T08:00:00+07:00`, `${demoDate}T10:00:00+07:00`);

    const insertMap = db.prepare(
      "INSERT INTO map_assets (id, campus_id, building, floor, svg_or_image_url, directions_text) VALUES (?, ?, ?, ?, ?, ?)"
    );
    insertMap.run(
      "map-1",
      "c-1",
      "Tòa nhà Chính",
      "Tầng 1",
      "/maps/fptu-floor-1.png",
      "Từ cổng chính Tầng 1 (khu Hồ Sen / Thư viện Đại học FPT TP.HCM) đi dọc hành lang vòng quanh Hồ Sen tới dãy phòng 101–120."
    );
    insertMap.run(
      "map-2",
      "c-1",
      "Tòa nhà Chính",
      "Tầng 2",
      "/maps/fptu-floor-2.jpg",
      "Từ sảnh thang máy / cầu thang Tầng 2 (khu DVSV 202 & Thư viện) đi dọc hành lang Nam hoặc rẽ phải khu hành lang Đông tới các phòng 201–220."
    );
    insertMap.run(
      "map-3",
      "c-1",
      "Tòa nhà Chính",
      "Tầng 3",
      "/maps/fptu-floor-3.jpg",
      "Từ thang máy / cầu thang Tầng 3 (khu LUK & Vườn mái) đi dọc hành lang Nam hoặc hành lang Đông tới dãy phòng 301–320."
    );
    insertMap.run(
      "map-4",
      "c-1",
      "Tòa nhà Chính",
      "Tầng 4",
      "/maps/fptu-floor-4.jpg",
      "Từ thang máy / cầu thang Tầng 4 (khu Hội trường A & Hội trường B) đi dọc hành lang tới dãy phòng 401–420."
    );
    insertMap.run(
      "map-5",
      "c-1",
      "Tòa nhà Chính",
      "Tầng 5",
      "/maps/fptu-floor-5.jpg",
      "Từ thang máy / cầu thang Tầng 5 (khu Vovinam & Hội trường A/B) đi về hành lang Nam hoặc Đông tới dãy phòng 501–520."
    );
    insertMap.run(
      "map-6",
      "c-1",
      "Tòa nhà Chính",
      "Tầng 6",
      "/maps/fptu-floor-6.jpg",
      "Từ thang máy / cầu thang Tầng 6 (khu Hội trường A & Vườn mái) đi dọc hành lang Nam / Tây tới dãy phòng 601–620."
    );

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  seedAdditionalSubjects(db);
}

/**
 * Idempotently seeds additional multi-subject courses, student enrollments, and upcoming sessions
 * so students & lecturers see a rich realistic schedule across multiple subjects.
 * Additional sessions start three days after the core demo date. INSERT OR IGNORE
 * preserves schedules that already exist when upgrading a database.
 */
function seedAdditionalSubjects(db: DatabaseSync): void {
  const hasCoreData = db
    .prepare("SELECT COUNT(*) as count FROM rooms WHERE id IN ('r-102', 'r-202', 'r-c2-101')")
    .get() as { count: number };
  if (hasCoreData.count < 3) return;

  db.exec("BEGIN IMMEDIATE");
  try {
    const insertClass = db.prepare("INSERT OR IGNORE INTO classes (id, code, name) VALUES (?, ?, ?)");
    // 12 core FPT University SE courses (clean English names & section codes)
    insertClass.run("cls-3", "PRF192.1", "Programming Fundamentals");
    insertClass.run("cls-4", "PRO192.1", "Object-Oriented Programming");
    insertClass.run("cls-5", "CSD201.1", "Data Structures and Algorithms");
    insertClass.run("cls-6", "PRJ301.2", "Java Web Application Development");
    insertClass.run("cls-7", "MAD101.1", "Discrete Mathematics");
    insertClass.run("cls-8", "MAS291.1", "Statistics and Probability");
    insertClass.run("cls-9", "DBI202.1", "Introduction to Databases");
    insertClass.run("cls-10", "CEA201.1", "Computer Organization and Architecture");
    insertClass.run("cls-11", "OSG202.1", "Operating Systems");
    insertClass.run("cls-12", "SWP309.2", "Software Development Project");
    insertClass.run("cls-13", "SWT301.1", "Software Testing");
    insertClass.run("cls-14", "SWR302.1", "Software Requirements");

    const insertEnroll = db.prepare(
      "INSERT OR IGNORE INTO enrollments (id, class_id, student_id) VALUES (?, ?, ?)"
    );
    // student1: SE1801 + PRF192, PRO192, CSD201, PRJ301, MAD101, DBI202, OSG202, SWT301, SWR302
    insertEnroll.run("enr-4", "cls-3", "u-stu-1");
    insertEnroll.run("enr-5", "cls-4", "u-stu-1");
    insertEnroll.run("enr-6", "cls-5", "u-stu-1");
    insertEnroll.run("enr-7", "cls-6", "u-stu-1");
    insertEnroll.run("enr-12", "cls-7", "u-stu-1");
    insertEnroll.run("enr-13", "cls-9", "u-stu-1");
    insertEnroll.run("enr-14", "cls-11", "u-stu-1");
    insertEnroll.run("enr-21", "cls-13", "u-stu-1");
    insertEnroll.run("enr-22", "cls-14", "u-stu-1");
    // student2: SE1801 + PRF192, PRO192, MAS291, CEA201, SWP391, SWT301
    insertEnroll.run("enr-8", "cls-3", "u-stu-2");
    insertEnroll.run("enr-9", "cls-4", "u-stu-2");
    insertEnroll.run("enr-15", "cls-8", "u-stu-2");
    insertEnroll.run("enr-16", "cls-10", "u-stu-2");
    insertEnroll.run("enr-17", "cls-12", "u-stu-2");
    insertEnroll.run("enr-23", "cls-13", "u-stu-2");
    // student3: SE1802 + CSD201, MAD101, MAS291, DBI202, CEA201, OSG202, SWR302 (excluded from cls-1)
    insertEnroll.run("enr-10", "cls-5", "u-stu-3");
    insertEnroll.run("enr-11", "cls-7", "u-stu-3");
    insertEnroll.run("enr-18", "cls-8", "u-stu-3");
    insertEnroll.run("enr-19", "cls-9", "u-stu-3");
    insertEnroll.run("enr-20", "cls-10", "u-stu-3");
    insertEnroll.run("enr-24", "cls-11", "u-stu-3");
    insertEnroll.run("enr-25", "cls-14", "u-stu-3");

    const hasFloorRooms = (
      db
        .prepare("SELECT COUNT(*) as count FROM rooms WHERE id IN ('r-205', 'r-305', 'r-405', 'r-505', 'r-605')")
        .get() as { count: number }
    ).count === 5;

    const insertSession = db.prepare(
      "INSERT OR IGNORE INTO sessions (id, class_id, lecturer_id, room_id, start_time, end_time, version) VALUES (?, ?, ?, ?, ?, ?, 1)"
    );
    const core = db.prepare("SELECT start_time FROM sessions WHERE id = 'ses-1'").get() as { start_time: string } | undefined;
    const baseDay = Date.parse(`${core?.start_time.slice(0, 10) ?? new Date().toISOString().slice(0, 10)}T00:00:00Z`);
    const slot = (dayOffset: number, time: string) =>
      `${new Date(baseDay + dayOffset * 86_400_000).toISOString().slice(0, 10)}T${time}:00+07:00`;
    // FPT standard slots: Slot 1 (07:00-09:15), Slot 2 (09:30-11:45), Slot 3 (12:30-14:45), Slot 4 (15:00-17:15)
    insertSession.run("ses-5", "cls-3", "u-lec-1", "r-102", slot(3, "07:00"), slot(3, "09:15"));
    insertSession.run("ses-6", "cls-4", "u-lec-2", "r-202", slot(4, "12:30"), slot(4, "14:45"));
    insertSession.run("ses-7", "cls-5", "u-lec-1", "r-202", slot(5, "09:30"), slot(5, "11:45"));
    insertSession.run("ses-8", "cls-6", "u-lec-2", "r-c2-101", slot(6, "07:00"), slot(6, "09:15"));
    insertSession.run("ses-9", "cls-7", "u-lec-1", "r-102", slot(7, "12:30"), slot(7, "14:45"));

    if (hasFloorRooms) {
      insertSession.run("ses-10", "cls-8", "u-lec-2", "r-205", slot(3, "09:30"), slot(3, "11:45"));
      insertSession.run("ses-11", "cls-9", "u-lec-1", "r-305", slot(4, "15:00"), slot(4, "17:15"));
      insertSession.run("ses-12", "cls-10", "u-lec-2", "r-405", slot(6, "09:30"), slot(6, "11:45"));
      insertSession.run("ses-13", "cls-11", "u-lec-1", "r-505", slot(7, "07:00"), slot(7, "09:15"));
      insertSession.run("ses-14", "cls-12", "u-lec-2", "r-605", slot(8, "07:00"), slot(8, "09:15"));
      insertSession.run("ses-15", "cls-13", "u-lec-1", "r-405", slot(9, "09:30"), slot(9, "11:45"));
      insertSession.run("ses-16", "cls-14", "u-lec-2", "r-505", slot(10, "15:00"), slot(10, "17:15"));
    }

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function resolveDefaultDbPath(): string {
  if (process.env.ROOMSHIFT_DB_PATH) {
    return process.env.ROOMSHIFT_DB_PATH;
  }
  // Vercel Functions mount /var/task as read-only; /tmp is writable for demo/ephemeral SQLite.
  if (process.env.VERCEL === "1" || process.env.VERCEL === "true") {
    return path.join(os.tmpdir(), "roomshift.db");
  }
  return path.join(process.cwd(), "data", "roomshift.db");
}

export function createDb(dbPath?: string): DatabaseSync {
  const targetPath = dbPath ?? resolveDefaultDbPath();

  if (targetPath !== ":memory:") {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }

  const db = new DatabaseSync(targetPath);
  initSchema(db);
  if (!dbPath) {
    seedDatabase(db);
  }
  return db;
}

const globalForDb = globalThis as unknown as { __roomshiftDb?: Database };

export function getDb(): Database {
  if (!globalForDb.__roomshiftDb) {
    if (process.env.TURSO_DATABASE_URL) {
      globalForDb.__roomshiftDb = new SharedSqliteDatabase({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
    } else {
      if (process.env.VERCEL === "1" || process.env.VERCEL === "true") {
        throw new Error("Shared database is required on Vercel; configure TURSO_DATABASE_URL before deployment");
      }
      globalForDb.__roomshiftDb = createDb();
    }
  }
  return globalForDb.__roomshiftDb;
}
