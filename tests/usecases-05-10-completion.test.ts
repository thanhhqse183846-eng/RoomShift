import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DatabaseSync } from "node:sqlite";
import { createDb, initSchema, seedDatabase } from "@/lib/db";
import { SESSION_COOKIE_NAME, signSessionToken, type SessionUser } from "@/lib/auth";
import { getSystemSettings as getAdminSettings } from "@/lib/services/admin";
import {
  approveChangeRequest, claimChangeRequest, createChangeRequest, getLecturerSessions,
  getRequestDetail, getSystemSettings, getUserNotifications, requestRevision,
  resubmitChangeRequest, withdrawChangeRequest,
} from "@/lib/services/roomshift";
import { POST as submitPost } from "@/app/api/lecturer/requests/route";
import { POST as withdrawPost } from "@/app/api/lecturer/requests/[id]/withdraw/route";

let db: DatabaseSync;
let sessionUser: SessionUser | null;
vi.mock("@/lib/db", async (original) => ({
  ...await original<typeof import("@/lib/db")>(), getDb: () => db,
}));
vi.mock("next/headers", () => ({ cookies: async () => ({
  get: (name: string) => name === SESSION_COOKIE_NAME && sessionUser
    ? { value: signSessionToken(sessionUser) } : undefined,
}) }));

const input = { sessionId: "ses-1", reason: "Cần phòng có máy chiếu", studentCount: 40, requiredFeatures: ["PROJECTOR"] };
const lecturer: SessionUser = { id: "u-lec-1", name: "Lecturer", email: "lecturer1@roomshift.edu.vn", role: "LECTURER" };

describe("Selected rows 7–12: deadline, withdrawal and migration regressions", () => {
  beforeEach(() => { db = createDb(":memory:"); seedDatabase(db); sessionUser = lecturer; });
  afterEach(() => db.close());

  it("defaults to 12 hours in both settings APIs; enforces server time including the exact boundary", () => {
    expect(getSystemSettings(db).minLeadHours).toBe(12);
    expect(getAdminSettings(db).minLeadHours).toBe(12);
    vi.setSystemTime(new Date("2026-12-01T19:30:00.001+07:00"));
    expect(() => createChangeRequest(db, lecturer.id, input)).toThrow(/tối thiểu 12 giờ/);
    vi.setSystemTime(new Date("2026-12-01T19:30:00+07:00"));
    expect(createChangeRequest(db, lecturer.id, input).status).toBe("PENDING");
  });

  it("ignores a forged client clock and rejects invalid student counts at the HTTP boundary", async () => {
    vi.setSystemTime(new Date("2026-12-02T06:00:00+07:00"));
    const send = (body: unknown) => submitPost(new Request("http://localhost/api/lecturer/requests", {
      method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" },
    }));
    const forged = await send({ ...input, referenceNowIso: "2026-01-01T00:00:00Z" });
    expect(forged.status).toBe(409);
    for (const studentCount of [0, -1, 1.5]) expect((await send({ ...input, studentCount })).status).toBe(400);
    expect(db.prepare("SELECT count(*) AS n FROM change_requests").get()).toEqual({ n: 0 });
  });

  it.each(["PENDING", "NEEDS_REVISION"])("withdraws owned %s, keeps schedule/history, notifies the claim owner and permits a new request", (status) => {
    const req = createChangeRequest(db, lecturer.id, input);
    const schedule = db.prepare("SELECT * FROM sessions WHERE id = 'ses-1'").get();
    claimChangeRequest(db, "u-coord-1", req.id);
    if (status === "NEEDS_REVISION") requestRevision(db, "u-coord-1", req.id, "Bổ sung thiết bị");
    const cancelled = withdrawChangeRequest(db, lecturer.id, req.id);
    expect(cancelled.status).toBe("CANCELLED");
    expect(cancelled.claimed_by).toBeNull();
    expect((cancelled.events.at(-1) as { action: string }).action).toBe("CANCELLED");
    expect(db.prepare("SELECT * FROM sessions WHERE id = 'ses-1'").get()).toEqual(schedule);
    expect(db.prepare("SELECT count(*) AS n FROM room_changes").get()).toEqual({ n: 0 });
    expect(getUserNotifications(db, "u-coord-1").filter((n) => n.event_type === "REQUEST_CANCELLED")).toHaveLength(1);
    expect(getUserNotifications(db, "u-coord-2").filter((n) => n.event_type === "REQUEST_CANCELLED")).toHaveLength(0);
    expect((getLecturerSessions(db, lecturer.id) as Array<{ id: string; open_request_id: string | null }>).find((s) => s.id === "ses-1")?.open_request_id).toBeNull();
    expect(() => withdrawChangeRequest(db, lecturer.id, req.id)).toThrow();
    expect(createChangeRequest(db, lecturer.id, input).status).toBe("PENDING");
  });

  it("rejects other owners and terminal states without adding events or altering approval", () => {
    const req = createChangeRequest(db, lecturer.id, input);
    expect(() => withdrawChangeRequest(db, "u-lec-2", req.id)).toThrow(/quyền/);
    expect(getRequestDetail(db, req.id, lecturer).events).toHaveLength(1);
    const approved = approveChangeRequest(db, "u-coord-1", req.id, "r-201");
    expect(() => withdrawChangeRequest(db, lecturer.id, req.id)).toThrow();
    expect(getRequestDetail(db, req.id, lecturer).roomChange).toEqual(approved.roomChange);
  });

  it("protects the withdrawal endpoint with authentication, role and ownership checks", async () => {
    const req = createChangeRequest(db, lecturer.id, input);
    const withdraw = () => withdrawPost(new Request("http://localhost/withdraw", { method: "POST" }), { params: Promise.resolve({ id: req.id }) });
    sessionUser = null; expect((await withdraw()).status).toBe(401);
    sessionUser = { ...lecturer, id: "u-coord-1", role: "COORDINATOR" }; expect((await withdraw()).status).toBe(403);
    sessionUser = { ...lecturer, id: "u-lec-2" }; expect((await withdraw()).status).toBe(403);
    sessionUser = lecturer; expect((await withdraw()).status).toBe(200);
    expect((await withdraw()).status).toBe(409);
  });

  it("rejects resubmission after the session starts and preserves the revision", () => {
    const req = createChangeRequest(db, lecturer.id, input);
    requestRevision(db, "u-coord-1", req.id, "Bổ sung thiết bị");
    vi.setSystemTime(new Date("2026-12-02T07:30:00+07:00"));
    expect(() => resubmitChangeRequest(db, lecturer.id, req.id, input)).toThrow(/bắt đầu/);
    expect(getRequestDetail(db, req.id, lecturer).status).toBe("NEEDS_REVISION");
  });

  it.each(["2026-12-03T23:59:00+07:00", "2027-02-15T23:59:00+07:00"])("seeds fresh demo sessions in the future at %s", (now) => {
    vi.setSystemTime(new Date(now));
    const fresh = createDb(":memory:");
    try {
      seedDatabase(fresh);
      const sessions = getLecturerSessions(fresh, lecturer.id) as Array<{ start_time: string }>;
      expect(sessions.every((s) => Date.parse(s.start_time) - Date.now() >= 12 * 3_600_000)).toBe(true);
      expect(createChangeRequest(fresh, lecturer.id, input).status).toBe("PENDING");
    } finally { fresh.close(); }
  });

  it("upgrades the previous status constraint without losing claims, child records or indexes, and is repeatable", () => {
    const req = createChangeRequest(db, lecturer.id, input);
    claimChangeRequest(db, "u-coord-1", req.id);
    const before = getRequestDetail(db, req.id, lecturer);
    const { sql } = db.prepare("SELECT sql FROM sqlite_master WHERE name = 'change_requests'").get() as { sql: string };
    db.exec("PRAGMA foreign_keys = OFF");
    db.exec(sql.replace("change_requests", "legacy_requests").replace(", 'CANCELLED'", ""));
    db.exec("INSERT INTO legacy_requests SELECT * FROM change_requests; DROP TABLE change_requests; ALTER TABLE legacy_requests RENAME TO change_requests; CREATE INDEX idx_request_owner ON change_requests(requester_id)");
    db.exec("PRAGMA foreign_keys = ON");
    initSchema(db); initSchema(db);
    const after = getRequestDetail(db, req.id, lecturer);
    expect(after.claimed_by).toBe(before.claimed_by);
    expect(after.claimed_at).toBe(before.claimed_at);
    expect(after.events).toEqual(before.events);
    expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    expect(db.prepare("SELECT name FROM sqlite_master WHERE name = 'idx_request_owner'").get()).toBeTruthy();
    expect(withdrawChangeRequest(db, lecturer.id, req.id).status).toBe("CANCELLED");
  });
});
