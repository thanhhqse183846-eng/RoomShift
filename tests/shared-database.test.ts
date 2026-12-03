import { afterEach, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createDb, seedDatabase } from "@/lib/db";
import { SharedSqliteDatabase } from "@/lib/shared-database";
import { approveChangeRequest, createChangeRequest, getLecturerSessions, getStudentNotifications, listCoordinatorRequests } from "@/lib/services/roomshift";

const connections: SharedSqliteDatabase[] = [];
const directories: string[] = [];
afterEach(async () => {
  for (const db of connections.splice(0)) await db.dispose();
  for (const directory of directories.splice(0)) {
    if (path.dirname(path.resolve(directory)) !== path.resolve(os.tmpdir()) || !path.basename(directory).startsWith("roomshift-shared-contract-")) throw new Error("Unexpected cleanup path");
    await fs.promises.rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

it("independent SQLite clients share requests, atomic approval, schedule and unique notifications across reconnects", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "roomshift-shared-contract-")); directories.push(directory);
  const file = path.join(directory, "shared.db");
  const seed = createDb(file); seedDatabase(seed); seed.close();
  const connect = () => { const db = new SharedSqliteDatabase({ url: `file:${file}` }); connections.push(db); return db; };
  const lecturer = connect(); const coordinator = connect();
  const request = createChangeRequest(lecturer, "u-lec-1", { sessionId: "ses-1", reason: "QA shared SQLite", studentCount: 40, requiredFeatures: [] });
  expect(listCoordinatorRequests(coordinator, {}).some((r: unknown) => (r as { id: string }).id === request.id)).toBe(true);
  approveChangeRequest(coordinator, "u-coord-1", request.id, "r-201");
  approveChangeRequest(coordinator, "u-coord-1", request.id, "r-201");
  const reconnected = connect();
  expect((getLecturerSessions(reconnected, "u-lec-1") as Array<{id: string; room_id: string}>).find((s) => s.id === "ses-1")?.room_id).toBe("r-201");
  expect(getStudentNotifications(reconnected, "u-stu-1")).toHaveLength(1);
  expect(getStudentNotifications(reconnected, "u-stu-3")).toHaveLength(0);
  expect(reconnected.prepare("SELECT count(*) AS n FROM room_changes").get()).toEqual({ n: 1 });
});

it("rolls back all statements after a constraint failure", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "roomshift-shared-contract-")); directories.push(directory);
  const db = new SharedSqliteDatabase({ url: `file:${path.join(directory, "rollback.db")}` }); connections.push(db);
  db.exec("CREATE TABLE entries (id TEXT PRIMARY KEY, count INTEGER CHECK(count > 0))");
  db.exec("BEGIN IMMEDIATE");
  db.prepare("INSERT INTO entries VALUES (?, ?)").run("first", 1);
  expect(() => db.prepare("INSERT INTO entries VALUES (?, ?)").run("invalid", 0)).toThrow();
  db.exec("ROLLBACK");
  expect(db.prepare("SELECT * FROM entries").all()).toEqual([]);
});

it("reports invalid connection configuration promptly instead of hanging the request", () => {
  const db = new SharedSqliteDatabase({ url: "invalid-url" }); connections.push(db);
  expect(() => db.prepare("SELECT 1").get()).toThrow();
});
