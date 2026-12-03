import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDb, hashPassword, initSchema, seedDatabase, verifyPassword } from "@/lib/db";
import { SESSION_COOKIE_NAME, signSessionToken, type SessionUser } from "@/lib/auth";
import { CancelRequestSchema, ChangePasswordInputSchema, LoginInputSchema } from "@/lib/schemas";
import {
  checkLoginRateLimit,
  clearLoginFailures,
  recordLoginFailure,
} from "@/lib/rate-limit";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as changePasswordPost } from "@/app/api/auth/change-password/route";
import { POST as cancelRequestPost } from "@/app/api/lecturer/requests/[id]/cancel/route";
import { GET as lecturerSessionsIcsGet } from "@/app/api/lecturer/sessions/ics/route";
import { GET as studentSessionsIcsGet } from "@/app/api/student/sessions/ics/route";
import { buildSessionsIcs, type IcsSessionItem } from "@/lib/ics";
import {
  authenticateUser,
  cancelChangeRequest,
  changeUserPassword,
  createChangeRequest,
  DomainError,
} from "@/lib/services/roomshift";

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

function legacySha256(password: string): string {
  return crypto.createHash("sha256").update(`roomshift:${password}`).digest("hex");
}

describe("Task 1: scrypt Password Hashing & Legacy Migration", () => {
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

  it("hashPassword produces scrypt:<saltHex>:<derivedKeyHex> with unique random salts", () => {
    const h1 = hashPassword("RoomShift@2026");
    const h2 = hashPassword("RoomShift@2026");

    expect(h1.startsWith("scrypt:")).toBe(true);
    expect(h2.startsWith("scrypt:")).toBe(true);
    expect(h1).not.toBe(h2);

    const parts = h1.split(":");
    expect(parts).toHaveLength(3);
    expect(parts[0]).toBe("scrypt");
    expect(parts[1]).toMatch(/^[0-9a-f]{32}$/);
    expect(parts[2]).toMatch(/^[0-9a-f]{128}$/);
  });

  it("verifyPassword verifies scrypt hashes, legacy SHA-256 hashes, and rejects invalid inputs", () => {
    const scryptHash = hashPassword("Secret@2026");
    expect(verifyPassword("Secret@2026", scryptHash)).toBe(true);
    expect(verifyPassword("WrongPassword", scryptHash)).toBe(false);

    const legacyHash = legacySha256("123456");
    expect(verifyPassword("123456", legacyHash)).toBe(true);
    expect(verifyPassword("654321", legacyHash)).toBe(false);

    expect(verifyPassword("123456", "")).toBe(false);
    expect(verifyPassword("123456", "scrypt:onlysalt")).toBe(false);
    expect(verifyPassword("123456", "scrypt:salt:nothex")).toBe(false);
  });

  it("authenticateUser verifies legacy SHA-256 hash and upgrades stored hash to scrypt in SQLite", () => {
    const db = setupSeededDb();
    const legacyHash = legacySha256("123456");

    db.prepare(
      "INSERT INTO users (id, name, email, password_hash, role, is_active) VALUES (?, ?, ?, ?, ?, ?)"
    ).run("u-legacy-1", "Legacy User", "legacy@roomshift.edu.vn", legacyHash, "LECTURER", 1);

    // Wrong password fails and preserves legacy hash
    expect(authenticateUser(db, "legacy@roomshift.edu.vn", "wrong")).toBeNull();
    const afterWrong = db
      .prepare("SELECT password_hash FROM users WHERE id = ?")
      .get("u-legacy-1") as { password_hash: string };
    expect(afterWrong.password_hash).toBe(legacyHash);

    // Valid legacy password succeeds and upgrades hash to scrypt
    const authed = authenticateUser(db, "legacy@roomshift.edu.vn", "123456");
    expect(authed).toEqual({
      id: "u-legacy-1",
      name: "Legacy User",
      email: "legacy@roomshift.edu.vn",
      role: "LECTURER",
    });

    const upgraded = db
      .prepare("SELECT password_hash FROM users WHERE id = ?")
      .get("u-legacy-1") as { password_hash: string };
    expect(upgraded.password_hash.startsWith("scrypt:")).toBe(true);
    expect(verifyPassword("123456", upgraded.password_hash)).toBe(true);

    // Subsequent login succeeds and keeps the same scrypt hash
    expect(authenticateUser(db, "legacy@roomshift.edu.vn", "123456")?.id).toBe("u-legacy-1");
    const afterSecondLogin = db
      .prepare("SELECT password_hash FROM users WHERE id = ?")
      .get("u-legacy-1") as { password_hash: string };
    expect(afterSecondLogin.password_hash).toBe(upgraded.password_hash);
  });

  it("authenticateUser does not upgrade legacy hash for locked accounts", () => {
    const db = setupSeededDb();
    const legacyHash = legacySha256("123456");

    db.prepare(
      "INSERT INTO users (id, name, email, password_hash, role, is_active) VALUES (?, ?, ?, ?, ?, ?)"
    ).run("u-legacy-locked", "Locked Legacy", "locked@roomshift.edu.vn", legacyHash, "STUDENT", 0);

    expect(authenticateUser(db, "locked@roomshift.edu.vn", "123456")).toBeNull();
    const row = db
      .prepare("SELECT password_hash FROM users WHERE id = ?")
      .get("u-legacy-locked") as { password_hash: string };
    expect(row.password_hash).toBe(legacyHash);
  });
});

describe("Task 2: changeUserPassword", () => {
  const openDbs: DatabaseSync[] = [];
  const globalForDb = globalThis as unknown as { __roomshiftDb?: DatabaseSync };
  let previousGlobalDb: DatabaseSync | undefined;

  function setupSeededDb(): DatabaseSync {
    previousGlobalDb = globalForDb.__roomshiftDb;
    const db = createDb(":memory:");
    seedDatabase(db);
    openDbs.push(db);
    globalForDb.__roomshiftDb = db;
    return db;
  }

  afterEach(() => {
    mockSessionUser = null;
    if (openDbs.length > 0) {
      globalForDb.__roomshiftDb = previousGlobalDb;
      while (openDbs.length > 0) {
        openDbs.pop()?.close();
      }
    }
  });

  it("throws DomainError when current password is wrong and keeps existing password intact", () => {
    const db = setupSeededDb();
    const user = authenticateUser(db, "lecturer1@roomshift.edu.vn", "RoomShift@2026");
    expect(user).not.toBeNull();

    expect(() =>
      changeUserPassword(db, user!.id, "WrongPassword!", "NewSecret@2026")
    ).toThrow(DomainError);

    expect(authenticateUser(db, "lecturer1@roomshift.edu.vn", "RoomShift@2026")?.id).toBe(user!.id);
    expect(authenticateUser(db, "lecturer1@roomshift.edu.vn", "NewSecret@2026")).toBeNull();
  });

  it("updates password hash to scrypt so old password fails and new password succeeds", () => {
    const db = setupSeededDb();
    const user = authenticateUser(db, "lecturer1@roomshift.edu.vn", "RoomShift@2026");
    expect(user).not.toBeNull();

    changeUserPassword(db, user!.id, "RoomShift@2026", "NewSecret@2026");

    const row = db
      .prepare("SELECT password_hash FROM users WHERE id = ?")
      .get(user!.id) as { password_hash: string };
    expect(row.password_hash.startsWith("scrypt:")).toBe(true);

    expect(authenticateUser(db, "lecturer1@roomshift.edu.vn", "RoomShift@2026")).toBeNull();
    expect(authenticateUser(db, "lecturer1@roomshift.edu.vn", "NewSecret@2026")?.id).toBe(user!.id);
  });

  it("throws DomainError for missing or inactive user", () => {
    const db = setupSeededDb();

    expect(() =>
      changeUserPassword(db, "non-existent-user", "RoomShift@2026", "NewSecret@2026")
    ).toThrow(DomainError);

    db.prepare(
      "INSERT INTO users (id, name, email, password_hash, role, is_active) VALUES (?, ?, ?, ?, ?, ?)"
    ).run("u-inactive", "Inactive User", "inactive@roomshift.edu.vn", hashPassword("RoomShift@2026"), "STUDENT", 0);

    expect(() =>
      changeUserPassword(db, "u-inactive", "RoomShift@2026", "NewSecret@2026")
    ).toThrow(DomainError);
  });

  it("ChangePasswordInputSchema validates password length, confirmation match, and difference from current", () => {
    expect(
      ChangePasswordInputSchema.safeParse({
        currentPassword: "OldPassword1",
        newPassword: "NewPassword1",
        confirmPassword: "NewPassword1",
      }).success
    ).toBe(true);

    expect(
      ChangePasswordInputSchema.safeParse({
        currentPassword: "OldPassword1",
        newPassword: "short",
        confirmPassword: "short",
      }).success
    ).toBe(false);

    expect(
      ChangePasswordInputSchema.safeParse({
        currentPassword: "OldPassword1",
        newPassword: "a".repeat(129),
        confirmPassword: "a".repeat(129),
      }).success
    ).toBe(false);

    expect(
      ChangePasswordInputSchema.safeParse({
        currentPassword: "OldPassword1",
        newPassword: "NewPassword1",
        confirmPassword: "MismatchPassword",
      }).success
    ).toBe(false);

    expect(
      ChangePasswordInputSchema.safeParse({
        currentPassword: "SamePassword1",
        newPassword: "SamePassword1",
        confirmPassword: "SamePassword1",
      }).success
    ).toBe(false);

    expect(
      ChangePasswordInputSchema.safeParse({
        currentPassword: "a".repeat(129),
        newPassword: "NewPassword1",
        confirmPassword: "NewPassword1",
      }).success
    ).toBe(false);

    expect(
      LoginInputSchema.safeParse({
        email: "lecturer1@roomshift.edu.vn",
        password: "a".repeat(129),
      }).success
    ).toBe(false);
  });

  it("POST /api/auth/change-password enforces auth (401), validates input (400), and updates password (200)", async () => {
    const db = setupSeededDb();

    const makeReq = (payload: unknown) =>
      new Request("http://localhost/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

    // Unauthenticated -> 401
    mockSessionUser = null;
    const unauthRes = await changePasswordPost(
      makeReq({
        currentPassword: "RoomShift@2026",
        newPassword: "NewSecret@2026",
        confirmPassword: "NewSecret@2026",
      })
    );
    expect(unauthRes.status).toBe(401);

    // Authenticated as lecturer1
    mockSessionUser = {
      id: "u-lec-1",
      name: "TS. Trần Minh Tuấn",
      email: "lecturer1@roomshift.edu.vn",
      role: "LECTURER",
    };

    // Invalid payload (newPassword too short) -> 400
    const badRes = await changePasswordPost(
      makeReq({
        currentPassword: "RoomShift@2026",
        newPassword: "short",
        confirmPassword: "short",
      })
    );
    expect(badRes.status).toBe(400);

    // Valid payload -> 200 and password updated in DB
    const okRes = await changePasswordPost(
      makeReq({
        currentPassword: "RoomShift@2026",
        newPassword: "NewSecret@2026",
        confirmPassword: "NewSecret@2026",
      })
    );
    expect(okRes.status).toBe(200);
    expect(authenticateUser(db, "lecturer1@roomshift.edu.vn", "RoomShift@2026")).toBeNull();
    expect(authenticateUser(db, "lecturer1@roomshift.edu.vn", "NewSecret@2026")?.id).toBe("u-lec-1");
  });
});

describe("Task 3: login rate limiter", () => {
  const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
  const openDbs: DatabaseSync[] = [];
  const trackedKeys: string[] = [];
  const globalForDb = globalThis as unknown as { __roomshiftDb?: DatabaseSync };
  let previousGlobalDb: DatabaseSync | undefined;

  function setupSeededDb(): DatabaseSync {
    previousGlobalDb = globalForDb.__roomshiftDb;
    const db = createDb(":memory:");
    seedDatabase(db);
    openDbs.push(db);
    globalForDb.__roomshiftDb = db;
    return db;
  }

  afterEach(() => {
    while (trackedKeys.length > 0) {
      const key = trackedKeys.pop();
      if (key) clearLoginFailures(key);
    }
    if (openDbs.length > 0) {
      globalForDb.__roomshiftDb = previousGlobalDb;
      while (openDbs.length > 0) {
        openDbs.pop()?.close();
      }
    }
  });

  it("allows 5 failures, blocks the 6th with retryAfterSeconds > 0, and resets after 15m + 1s", () => {
    const key = "192.0.2.10:lecturer1@roomshift.edu.vn";
    trackedKeys.push(key);
    const t0 = 1_700_000_000_000;

    expect(checkLoginRateLimit(key, t0)).toEqual({
      allowed: true,
      remaining: 5,
      retryAfterSeconds: 0,
    });

    for (let attempt = 1; attempt <= 5; attempt++) {
      const res = recordLoginFailure(key, t0 + attempt * 100);
      expect(res.allowed).toBe(true);
      expect(res.remaining).toBe(5 - attempt);
      expect(res.retryAfterSeconds).toBe(0);
    }

    const blockedCheck = checkLoginRateLimit(key, t0 + 1_000);
    expect(blockedCheck.allowed).toBe(false);
    expect(blockedCheck.remaining).toBe(0);
    expect(blockedCheck.retryAfterSeconds).toBeGreaterThan(0);

    const sixthFailure = recordLoginFailure(key, t0 + 1_000);
    expect(sixthFailure.allowed).toBe(false);
    expect(sixthFailure.remaining).toBe(0);
    expect(sixthFailure.retryAfterSeconds).toBeGreaterThan(0);

    // Still blocked 1 second before expiry
    const beforeExpiry = checkLoginRateLimit(key, t0 + 100 + FIFTEEN_MINUTES_MS - 1_000);
    expect(beforeExpiry.allowed).toBe(false);
    expect(beforeExpiry.retryAfterSeconds).toBeGreaterThan(0);

    // Window expires after 15m + 1s from first failure
    const afterExpiry = checkLoginRateLimit(key, t0 + 100 + FIFTEEN_MINUTES_MS + 1_000);
    expect(afterExpiry).toEqual({
      allowed: true,
      remaining: 5,
      retryAfterSeconds: 0,
    });
  });

  it("clearLoginFailures resets a blocked key immediately", () => {
    const key = "192.0.2.11:student1@roomshift.edu.vn";
    trackedKeys.push(key);
    const t0 = 1_700_000_000_000;

    for (let i = 0; i < 5; i++) {
      recordLoginFailure(key, t0);
    }
    expect(checkLoginRateLimit(key, t0).allowed).toBe(false);

    clearLoginFailures(key);

    expect(checkLoginRateLimit(key, t0)).toEqual({
      allowed: true,
      remaining: 5,
      retryAfterSeconds: 0,
    });
  });

  it("POST /api/auth/login returns 429 with Retry-After after 5 failed attempts and clears on success", async () => {
    setupSeededDb();
    const ip = "203.0.113.42";
    const email = "lecturer1@roomshift.edu.vn";
    trackedKeys.push(`${ip}:${email}`);
    trackedKeys.push(`${ip}:student1@roomshift.edu.vn`);

    const makeLoginReq = (targetEmail: string, password: string, clientIp = ip) =>
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": clientIp,
        },
        body: JSON.stringify({ email: targetEmail, password }),
      });

    // 4 failed attempts -> 401
    for (let i = 0; i < 4; i++) {
      const res = await loginPost(makeLoginReq(email, "WrongPassword!"));
      expect(res.status).toBe(401);
    }

    // Success on 5th attempt clears failure count
    const successRes = await loginPost(makeLoginReq(email, "RoomShift@2026"));
    expect(successRes.status).toBe(200);

    // Now 5 more failures are allowed (using mixed-case email to verify normalization)
    for (let i = 0; i < 5; i++) {
      const res = await loginPost(makeLoginReq("Lecturer1@RoomShift.edu.vn", "WrongPassword!"));
      expect(res.status).toBe(401);
    }

    // 6th attempt is blocked with 429 and Retry-After header (even with valid password)
    const blockedRes = await loginPost(makeLoginReq(email, "RoomShift@2026"));
    expect(blockedRes.status).toBe(429);
    const retryAfter = Number(blockedRes.headers.get("Retry-After"));
    expect(retryAfter).toBeGreaterThan(0);

    // Different email from same IP is not blocked
    const otherEmailRes = await loginPost(makeLoginReq("student1@roomshift.edu.vn", "RoomShift@2026"));
    expect(otherEmailRes.status).toBe(200);
  });

  it("evicts oldest tracked entry when MAX_TRACKED_KEYS (2000) is reached without expired entries", () => {
    const t0 = 1_700_000_000_000;
    const prefix = "evict-test:";

    for (let i = 0; i < 2000; i++) {
      const k = `${prefix}${i}`;
      trackedKeys.push(k);
      recordLoginFailure(k, t0);
    }

    // Oldest key is currently tracked (remaining: 4)
    expect(checkLoginRateLimit(`${prefix}0`, t0).remaining).toBe(4);

    // Adding 2001st active key when none are expired must evict the oldest key
    const overflowKey = `${prefix}2000`;
    trackedKeys.push(overflowKey);
    recordLoginFailure(overflowKey, t0 + 100);

    expect(checkLoginRateLimit(`${prefix}0`, t0 + 100)).toEqual({
      allowed: true,
      remaining: 5,
      retryAfterSeconds: 0,
    });
    expect(checkLoginRateLimit(overflowKey, t0 + 100).remaining).toBe(4);
  });
});

describe("Task 4: Lecturer self-cancel request", () => {
  const openDbs: DatabaseSync[] = [];
  const globalForDb = globalThis as unknown as { __roomshiftDb?: DatabaseSync };
  let previousGlobalDb: DatabaseSync | undefined;

  function setupSeededDb(): DatabaseSync {
    previousGlobalDb = globalForDb.__roomshiftDb;
    const db = createDb(":memory:");
    seedDatabase(db);
    openDbs.push(db);
    globalForDb.__roomshiftDb = db;
    return db;
  }

  afterEach(() => {
    mockSessionUser = null;
    if (openDbs.length > 0) {
      globalForDb.__roomshiftDb = previousGlobalDb;
      while (openDbs.length > 0) {
        openDbs.pop()?.close();
      }
    }
  });

  it("cancels a PENDING request, notifies coordinators (REQUEST_CANCELLED), records event, and unlocks the session", () => {
    const db = setupSeededDb();
    const created = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1",
      reason: "Cần đổi phòng có máy chiếu",
      studentCount: 40,
      requiredFeatures: ["PROJECTOR"],
    });

    const result = cancelChangeRequest(db, created.id, "u-lec-1", "Không cần đổi nữa");
    expect(result).toEqual({ id: created.id, status: "CANCELLED" });

    const row = db
      .prepare("SELECT status, version FROM change_requests WHERE id = ?")
      .get(created.id) as { status: string; version: number };
    expect(row.status).toBe("CANCELLED");
    expect(row.version).toBe(2);

    const events = db
      .prepare("SELECT action, actor_id, comment FROM request_events WHERE request_id = ? ORDER BY created_at ASC")
      .all(created.id) as Array<{ action: string; actor_id: string; comment: string }>;
    expect(events.some((e) => e.action === "CANCELLED" && e.actor_id === "u-lec-1" && e.comment === "Không cần đổi nữa")).toBe(true);

    const coordNotifs = db
      .prepare("SELECT user_id, event_type FROM user_notifications WHERE request_id = ? AND event_type = 'REQUEST_CANCELLED'")
      .all(created.id) as Array<{ user_id: string; event_type: string }>;
    expect(coordNotifs.map((n) => n.user_id).sort()).toEqual(["u-coord-1", "u-coord-2"]);

    // Session is unlocked so lecturer can create a new request for ses-1
    const recreated = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1",
      reason: "Tạo lại yêu cầu mới sau khi hủy",
      studentCount: 45,
      requiredFeatures: [],
    });
    expect(recreated.status).toBe("PENDING");
  });

  it("cancels a NEEDS_REVISION request as well", () => {
    const db = setupSeededDb();
    const created = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-3",
      reason: "Cần phòng rộng hơn",
      studentCount: 50,
      requiredFeatures: [],
    });
    db.prepare("UPDATE change_requests SET status = 'NEEDS_REVISION' WHERE id = ?").run(created.id);

    const result = cancelChangeRequest(db, created.id, "u-lec-1");
    expect(result).toEqual({ id: created.id, status: "CANCELLED" });
  });

  it("rejects cancelling another lecturer's request (403) and non-open statuses (409) and missing (404)", () => {
    const db = setupSeededDb();
    const created = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1",
      reason: "Đổi phòng học",
      studentCount: 35,
      requiredFeatures: [],
    });

    // Missing request -> 404
    try {
      cancelChangeRequest(db, "req-does-not-exist", "u-lec-1");
      expect.unreachable("Expected DomainError 404");
    } catch (err) {
      expect(err).toBeInstanceOf(DomainError);
      expect((err as DomainError).statusCode).toBe(404);
    }

    // Another lecturer -> 403
    try {
      cancelChangeRequest(db, created.id, "u-lec-2");
      expect.unreachable("Expected DomainError 403");
    } catch (err) {
      expect(err).toBeInstanceOf(DomainError);
      expect((err as DomainError).statusCode).toBe(403);
    }

    // Already CANCELLED -> 409
    cancelChangeRequest(db, created.id, "u-lec-1");
    try {
      cancelChangeRequest(db, created.id, "u-lec-1");
      expect.unreachable("Expected DomainError 409 for CANCELLED");
    } catch (err) {
      expect(err).toBeInstanceOf(DomainError);
      expect((err as DomainError).statusCode).toBe(409);
    }

    // APPROVED -> 409
    const approvedReq = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-3",
      reason: "Đổi phòng buổi 3",
      studentCount: 35,
      requiredFeatures: [],
    });
    db.prepare("UPDATE change_requests SET status = 'APPROVED' WHERE id = ?").run(approvedReq.id);
    try {
      cancelChangeRequest(db, approvedReq.id, "u-lec-1");
      expect.unreachable("Expected DomainError 409 for APPROVED");
    } catch (err) {
      expect(err).toBeInstanceOf(DomainError);
      expect((err as DomainError).statusCode).toBe(409);
    }
  });

  it("CancelRequestSchema accepts optional reason", () => {
    expect(CancelRequestSchema.safeParse({}).success).toBe(true);
    expect(CancelRequestSchema.safeParse({ reason: "Thay đổi kế hoạch" }).success).toBe(true);
    expect(CancelRequestSchema.safeParse({ reason: "a".repeat(501) }).success).toBe(false);
  });

  it("initSchema non-destructively migrates legacy change_requests table lacking CANCELLED while preserving rows", () => {
    const db = new DatabaseSync(":memory:");
    openDbs.push(db);
    db.exec("PRAGMA foreign_keys = ON;");

    // Minimal legacy schema where change_requests CHECK lacks 'CANCELLED'
    db.exec(`
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1
      );
      CREATE TABLE campuses (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        address TEXT NOT NULL
      );
      CREATE TABLE rooms (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        campus_id TEXT NOT NULL REFERENCES campuses(id),
        building TEXT NOT NULL,
        floor TEXT NOT NULL,
        capacity INTEGER NOT NULL,
        features_json TEXT NOT NULL DEFAULT '[]'
      );
      CREATE TABLE sessions (
        id TEXT PRIMARY KEY,
        class_code TEXT NOT NULL,
        class_name TEXT NOT NULL,
        lecturer_id TEXT NOT NULL REFERENCES users(id),
        current_room_id TEXT NOT NULL REFERENCES rooms(id),
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL
      );
      CREATE TABLE change_requests (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES sessions(id),
        requester_id TEXT NOT NULL REFERENCES users(id),
        reason TEXT NOT NULL,
        student_count INTEGER NOT NULL CHECK (student_count > 0),
        required_features_json TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL CHECK (status IN ('PENDING', 'NEEDS_REVISION', 'APPROVED', 'REJECTED', 'EXPIRED')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1
      );
      CREATE TABLE request_events (
        id TEXT PRIMARY KEY,
        request_id TEXT NOT NULL REFERENCES change_requests(id) ON DELETE CASCADE,
        actor_id TEXT NOT NULL REFERENCES users(id),
        action TEXT NOT NULL,
        comment TEXT,
        created_at TEXT NOT NULL
      );
    `);

    db.prepare("INSERT INTO users (id, name, email, password_hash, role, is_active) VALUES (?, ?, ?, ?, ?, ?)").run(
      "u-lec-legacy",
      "Legacy Lecturer",
      "legacy-lec@roomshift.edu.vn",
      hashPassword("RoomShift@2026"),
      "LECTURER",
      1
    );
    db.prepare("INSERT INTO campuses (id, name, address) VALUES (?, ?, ?)").run("c-1", "Campus 1", "Addr 1");
    db.prepare("INSERT INTO rooms (id, code, campus_id, building, floor, capacity, features_json) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
      "r-1",
      "A101",
      "c-1",
      "A",
      "1",
      50,
      "[]"
    );
    db.prepare("INSERT INTO sessions (id, class_code, class_name, lecturer_id, current_room_id, start_time, end_time) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
      "ses-legacy",
      "CS101",
      "Intro CS",
      "u-lec-legacy",
      "r-1",
      "2026-12-10T07:30:00+07:00",
      "2026-12-10T09:30:00+07:00"
    );
    db.prepare(
      "INSERT INTO change_requests (id, session_id, requester_id, reason, student_count, required_features_json, status, created_at, updated_at, version) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(
      "req-legacy-1",
      "ses-legacy",
      "u-lec-legacy",
      "Legacy request",
      40,
      "[]",
      "PENDING",
      "2026-12-01T00:00:00.000Z",
      "2026-12-01T00:00:00.000Z",
      1
    );
    db.prepare(
      "INSERT INTO request_events (id, request_id, actor_id, action, comment, created_at) VALUES (?, ?, ?, ?, ?, ?)"
    ).run("ev-legacy-1", "req-legacy-1", "u-lec-legacy", "CREATED", "Initial", "2026-12-01T00:00:00.000Z");

    // Run initSchema migration
    initSchema(db);

    const crSql = db
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'change_requests'")
      .get() as { sql: string };
    expect(crSql.sql).toContain("'CANCELLED'");

    const preservedReq = db
      .prepare("SELECT id, status, reason FROM change_requests WHERE id = ?")
      .get("req-legacy-1") as { id: string; status: string; reason: string } | undefined;
    expect(preservedReq).toEqual({
      id: "req-legacy-1",
      status: "PENDING",
      reason: "Legacy request",
    });

    const preservedEv = db
      .prepare("SELECT id, request_id, action FROM request_events WHERE id = ?")
      .get("ev-legacy-1") as { id: string; request_id: string; action: string } | undefined;
    expect(preservedEv).toEqual({
      id: "ev-legacy-1",
      request_id: "req-legacy-1",
      action: "CREATED",
    });

    // Updating to CANCELLED now succeeds
    db.prepare("UPDATE change_requests SET status = 'CANCELLED' WHERE id = ?").run("req-legacy-1");
    const updated = db.prepare("SELECT status FROM change_requests WHERE id = ?").get("req-legacy-1") as { status: string };
    expect(updated.status).toBe("CANCELLED");
  });

  it("POST /api/lecturer/requests/[id]/cancel enforces auth/role (401/403), handles empty/whitespace/invalid JSON (400), and cancels (200)", async () => {
    const db = setupSeededDb();
    const created = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1",
      reason: "Đổi phòng học",
      studentCount: 40,
      requiredFeatures: [],
    });

    const makeReq = (bodyText: string) =>
      new Request(`http://localhost/api/lecturer/requests/${created.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: bodyText,
      });
    const ctx = { params: Promise.resolve({ id: created.id }) };

    // 401 when unauthenticated
    mockSessionUser = null;
    expect((await cancelRequestPost(makeReq("{}"), ctx)).status).toBe(401);

    // 403 when non-LECTURER role
    mockSessionUser = {
      id: "u-stu-1",
      name: "Student One",
      email: "student1@roomshift.edu.vn",
      role: "STUDENT",
    };
    expect((await cancelRequestPost(makeReq("{}"), ctx)).status).toBe(403);

    // Authenticated as LECTURER
    mockSessionUser = {
      id: "u-lec-1",
      name: "TS. Trần Minh Tuấn",
      email: "lecturer1@roomshift.edu.vn",
      role: "LECTURER",
    };

    // Invalid JSON -> 400
    const badJsonRes = await cancelRequestPost(makeReq("{invalid-json"), ctx);
    expect(badJsonRes.status).toBe(400);

    // Whitespace-only body -> 200 (treated as empty {})
    const whitespaceRes = await cancelRequestPost(makeReq("   \n\t  "), ctx);
    expect(whitespaceRes.status).toBe(200);
    const whitespaceData = await whitespaceRes.json();
    expect(whitespaceData.request).toEqual({ id: created.id, status: "CANCELLED" });

    // Empty body on a second request -> 200
    const created2 = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-3",
      reason: "Đổi phòng buổi 3",
      studentCount: 40,
      requiredFeatures: [],
    });
    const emptyRes = await cancelRequestPost(
      new Request(`http://localhost/api/lecturer/requests/${created2.id}/cancel`, { method: "POST" }),
      { params: Promise.resolve({ id: created2.id }) }
    );
    expect(emptyRes.status).toBe(200);
    const emptyData = await emptyRes.json();
    expect(emptyData.request).toEqual({ id: created2.id, status: "CANCELLED" });
  });
});

describe("Task 5: RFC 5545 .ics calendar export", () => {
  const openDbs: DatabaseSync[] = [];
  const globalForDb = globalThis as unknown as { __roomshiftDb?: DatabaseSync };
  let previousGlobalDb: DatabaseSync | undefined;

  function setupSeededDb(): DatabaseSync {
    previousGlobalDb = globalForDb.__roomshiftDb;
    const db = createDb(":memory:");
    seedDatabase(db);
    openDbs.push(db);
    globalForDb.__roomshiftDb = db;
    return db;
  }

  afterEach(() => {
    mockSessionUser = null;
    if (openDbs.length > 0) {
      globalForDb.__roomshiftDb = previousGlobalDb;
      while (openDbs.length > 0) {
        openDbs.pop()?.close();
      }
    }
  });

  it("buildSessionsIcs outputs valid RFC 5545 VCALENDAR/VEVENT with CRLF, UTC timestamps, and escaped text", () => {
    const items: IcsSessionItem[] = [
      {
        id: "ses-ics-1",
        start_time: "2026-12-02T07:30:00+07:00",
        end_time: "2026-12-02T09:30:00+07:00",
        class_code: "SE101",
        class_name: "Công nghệ phần mềm, Nhóm 1; Ca sáng\\A",
        room_code: "B101",
        building: "Tòa B, Khu 1",
        floor: "Tầng 1; Cánh Đông",
        campus_name: "Cơ sở chính\nQuận 1",
        lecturer_name: "TS. Nguyễn Văn A",
      },
    ];

    const ics = buildSessionsIcs(items, "Lịch học, RoomShift; 2026");

    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    // Every LF must be preceded by CR
    expect(ics.replace(/\r\n/g, "")).not.toContain("\n");

    expect(ics).toContain("VERSION:2.0\r\n");
    expect(ics).toContain("X-WR-CALNAME:Lịch học\\, RoomShift\\; 2026\r\n");
    expect(ics).toContain("BEGIN:VEVENT\r\n");
    expect(ics).toContain("UID:ses-ics-1@roomshift.edu.vn\r\n");
    expect(ics).toMatch(/DTSTAMP:\d{8}T\d{6}Z\r\n/);
    expect(ics).toContain("DTSTART:20261202T003000Z\r\n");
    expect(ics).toContain("DTEND:20261202T023000Z\r\n");
    expect(ics).toContain("SUMMARY:[SE101] Công nghệ phần mềm\\, Nhóm 1\\; Ca sáng\\\\A\r\n");
    expect(ics).toContain("LOCATION:B101 - Tòa B\\, Khu 1\\, Tầng 1\\; Cánh Đông\\, Cơ sở chính\\nQuận 1\r\n");
    expect(ics).toContain("DESCRIPTION:");
    expect(ics).toContain("END:VEVENT\r\n");
  });

  it("buildSessionsIcs handles an empty session list cleanly", () => {
    const ics = buildSessionsIcs([], "Lịch trống");
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics).not.toContain("BEGIN:VEVENT");
  });

  it("GET /api/lecturer/sessions/ics enforces LECTURER role and returns downloadable .ics calendar", async () => {
    setupSeededDb();

    mockSessionUser = null;
    expect((await lecturerSessionsIcsGet()).status).toBe(401);

    mockSessionUser = {
      id: "u-stu-1",
      name: "Student One",
      email: "student1@roomshift.edu.vn",
      role: "STUDENT",
    };
    expect((await lecturerSessionsIcsGet()).status).toBe(403);

    mockSessionUser = {
      id: "u-lec-1",
      name: "TS. Trần Minh Tuấn",
      email: "lecturer1@roomshift.edu.vn",
      role: "LECTURER",
    };
    const res = await lecturerSessionsIcsGet();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename=".*\.ics"$/);
    expect(res.headers.get("cache-control")).toBe("no-store");

    const body = await res.text();
    expect(body.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(body).toContain("BEGIN:VEVENT\r\n");
    expect(body).toContain("UID:ses-1@roomshift.edu.vn\r\n");
    expect(body).toContain("DTSTART:20261202T003000Z\r\n");
    expect(body.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  it("GET /api/student/sessions/ics enforces STUDENT role and returns downloadable .ics calendar", async () => {
    setupSeededDb();

    mockSessionUser = null;
    expect((await studentSessionsIcsGet()).status).toBe(401);

    mockSessionUser = {
      id: "u-lec-1",
      name: "TS. Trần Minh Tuấn",
      email: "lecturer1@roomshift.edu.vn",
      role: "LECTURER",
    };
    expect((await studentSessionsIcsGet()).status).toBe(403);

    mockSessionUser = {
      id: "u-stu-1",
      name: "Nguyễn Hải An",
      email: "student1@roomshift.edu.vn",
      role: "STUDENT",
    };
    const res = await studentSessionsIcsGet();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename=".*\.ics"$/);
    expect(res.headers.get("cache-control")).toBe("no-store");

    const body = await res.text();
    expect(body.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(body).toContain("BEGIN:VEVENT\r\n");
    expect(body).toContain("UID:ses-1@roomshift.edu.vn\r\n");
    expect(body.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });
});

describe("CI deterministic tie-breaking under identical millisecond timestamps", () => {
  it("preserves insertion order for coordinator requests and newest-first order for same-ms room_changes", async () => {
    const { listCoordinatorRequests, getStudentSessions, getStudentSessionDetail } = await import(
      "@/lib/services/roomshift"
    );
    const db = createDb(":memory:");
    seedDatabase(db);
    try {
      const fixedTs = "2026-12-01T08:00:00.000Z";

      // Insert two PENDING requests on same-start-time sessions (ses-1 and ses-2 both start 07:30)
      // with identical created_at and inverted UUID order (req-zzzz first, req-0000 second)
      db.prepare(
        `INSERT INTO change_requests (id, session_id, requester_id, reason, student_count, required_features_json, status, created_at, updated_at, version)
         VALUES (?, 'ses-1', 'u-lec-1', 'First inserted', 35, '[]', 'PENDING', ?, ?, 1)`
      ).run("req-zzzz9999", fixedTs, fixedTs);
      db.prepare(
        `INSERT INTO change_requests (id, session_id, requester_id, reason, student_count, required_features_json, status, created_at, updated_at, version)
         VALUES (?, 'ses-2', 'u-lec-2', 'Second inserted', 35, '[]', 'PENDING', ?, ?, 1)`
      ).run("req-00001111", fixedTs, fixedTs);

      const coordList = listCoordinatorRequests(db, { status: "PENDING" }) as Array<{ id: string }>;
      const ids = coordList.map((r) => r.id);
      expect(ids.indexOf("req-zzzz9999")).toBeLessThan(ids.indexOf("req-00001111"));

      // Insert two room_changes for ses-1 in the exact same millisecond (approve room0 -> room1, then reassign room1 -> room2)
      const seedRooms = db.prepare("SELECT id, code FROM rooms ORDER BY id ASC LIMIT 3").all() as Array<{
        id: string;
        code: string;
      }>;
      const [room0, room1, room2] = seedRooms;
      if (!room0 || !room1 || !room2) {
        throw new Error("Expected at least 3 seeded rooms");
      }
      db.prepare("UPDATE change_requests SET status = 'APPROVED' WHERE id = 'req-zzzz9999'").run();
      db.prepare("UPDATE sessions SET room_id = ? WHERE id = 'ses-1'").run(room2.id);
      db.prepare(
        `INSERT INTO room_changes (id, request_id, session_id, old_room_id, new_room_id, approved_by, applied_at, start_time, end_time)
         VALUES ('rc-zzzz1', 'req-zzzz9999', 'ses-1', ?, ?, 'u-coord-1', ?, '2026-12-02T07:30:00+07:00', '2026-12-02T09:30:00+07:00')`
      ).run(room0.id, room1.id, fixedTs);
      db.prepare(
        `INSERT INTO room_changes (id, request_id, session_id, old_room_id, new_room_id, approved_by, applied_at, start_time, end_time)
         VALUES ('rc-00002', 'req-zzzz9999', 'ses-1', ?, ?, 'u-coord-1', ?, '2026-12-02T07:30:00+07:00', '2026-12-02T09:30:00+07:00')`
      ).run(room1.id, room2.id, fixedTs);

      const stuSessions = getStudentSessions(db, "u-stu-1") as Array<{ id: string; last_old_room_code: string }>;
      const ses1 = stuSessions.find((s) => s.id === "ses-1")!;
      expect(ses1.last_old_room_code).toBe(room1.code);

      const detail = getStudentSessionDetail(db, "u-stu-1", "ses-1");
      expect((detail.changes[0] as { id: string }).id).toBe("rc-00002");
    } finally {
      db.close();
    }
  });
});
