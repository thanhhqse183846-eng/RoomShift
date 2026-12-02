import { describe, it, expect, afterEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { createDb, hashPassword, initSchema, seedDatabase } from "@/lib/db";
import { RoleSchema } from "@/lib/schemas";
import { authenticateUser } from "@/lib/services/roomshift";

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
