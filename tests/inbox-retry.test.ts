import { afterEach, expect, it, vi } from "vitest";
import type { DatabaseSync } from "node:sqlite";
import { createDb, seedDatabase } from "@/lib/db";
import { signSessionToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import { approveChangeRequest, createChangeRequest } from "@/lib/services/roomshift";
import { GET } from "@/app/api/student/notifications/route";

let db: DatabaseSync;
vi.mock("@/lib/db", async (original) => ({ ...await original<typeof import("@/lib/db")>(), getDb: () => db }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (name: string) => name === SESSION_COOKIE_NAME ? {
  value: signSessionToken({id: "u-stu-1", name: "Student", email: "student1@roomshift.edu.vn", role: "STUDENT"}),
} : undefined }) }));
afterEach(() => db?.close());
it("recovers failed student delivery on authenticated inbox access without another coordinator action", async () => {
  db = createDb(":memory:"); seedDatabase(db);
  const request = createChangeRequest(db, "u-lec-1", { sessionId: "ses-1", reason: "QA inbox retry", studentCount: 30, requiredFeatures: [] });
  db.exec("CREATE TRIGGER fail_delivery BEFORE INSERT ON notifications BEGIN SELECT RAISE(ABORT, 'delivery unavailable'); END");
  approveChangeRequest(db, "u-coord-1", request.id, "r-201");
  db.exec("DROP TRIGGER fail_delivery");
  const first = await GET(); expect(first.status).toBe(200);
  expect((await first.json()).notifications).toHaveLength(1);
  const second = await GET();
  expect((await second.json()).notifications).toHaveLength(1);
});
