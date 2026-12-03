import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { createDb, hashPassword, seedDatabase, verifyPassword } from "@/lib/db";
import { ChangePasswordInputSchema } from "@/lib/schemas";
import { authenticateUser, changeUserPassword, DomainError } from "@/lib/services/roomshift";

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
  });
});
