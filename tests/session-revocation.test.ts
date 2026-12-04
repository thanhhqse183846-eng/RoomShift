import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { DatabaseSync } from "node:sqlite";
import { createDb, seedDatabase } from "@/lib/db";
import { requireAuth, signSessionToken, SESSION_COOKIE_NAME } from "@/lib/auth";

let db: DatabaseSync;
let token: string;
vi.mock("@/lib/db", async (original) => ({ ...await original<typeof import("@/lib/db")>(), getDb: () => db }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (name: string) => name === SESSION_COOKIE_NAME ? { value: token } : undefined }) }));
beforeEach(() => {
  db = createDb(":memory:"); seedDatabase(db);
  token = signSessionToken({ id: "u-coord-1", name: "Coordinator", email: "coordinator1@roomshift.edu.vn", role: "COORDINATOR" });
});
afterEach(() => db.close());
it("rejects an existing signed session immediately after account deactivation", async () => {
  db.prepare("UPDATE users SET is_active = 0 WHERE id = 'u-coord-1'").run();
  expect((await requireAuth(["COORDINATOR"])).error?.status).toBe(401);
});
it("checks the current database role after an administrator revokes coordinator privileges", async () => {
  db.prepare("UPDATE users SET role = 'STUDENT' WHERE id = 'u-coord-1'").run();
  expect((await requireAuth(["COORDINATOR"])).error?.status).toBe(403);
});
it("rejects a session for a removed account", async () => {
  db.prepare("DELETE FROM users WHERE id = 'u-coord-1'").run();
  expect((await requireAuth(["COORDINATOR"])).error?.status).toBe(401);
});
