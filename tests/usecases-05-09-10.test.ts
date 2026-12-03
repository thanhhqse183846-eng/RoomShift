import { describe, it, expect, beforeEach, afterEach } from "vitest";
import type { DatabaseSync } from "node:sqlite";
import { createDb, hashPassword, seedDatabase } from "@/lib/db";
import {
  DomainError,
  approveChangeRequest,
  claimChangeRequest,
  createChangeRequest,
  getRequestDetail,
  listCoordinatorRequests,
  rejectChangeRequest,
  releaseChangeRequest,
  requestRevision,
  updateSystemSettings,
} from "@/lib/services/roomshift";

function setupMemoryDb(): DatabaseSync {
  const db = createDb(":memory:");
  seedDatabase(db);
  return db;
}

describe("RoomShift usecase_2 (US-05, US-09, US-10)", () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = setupMemoryDb();
  });

  afterEach(() => {
    db.close();
  });

  it("US-05: blocks past sessions and enforces configurable minimum lead time (exact boundary allowed)", () => {
    // Exercise an explicit 2-hour override; the confirmed default is 12 hours.
    updateSystemSettings(db, { minLeadHours: 2 });

    // 1. Already started / past session -> 409 SESSION_ALREADY_STARTED
    let errPast: unknown;
    try {
      createChangeRequest(
        db,
        "u-lec-1",
        { sessionId: "ses-1", reason: "Phòng bị hỏng máy chiếu", studentCount: 40, requiredFeatures: ["PROJECTOR"] },
        { referenceNowIso: "2026-12-02T07:30:00+07:00" }
      );
    } catch (err) {
      errPast = err;
    }
    expect(errPast).toBeInstanceOf(DomainError);
    expect((errPast as DomainError).statusCode).toBe(409);
    expect((errPast as DomainError).code).toBe("SESSION_ALREADY_STARTED");

    // 2. Inside 2h lead time (05:31 -> 1h59m before start) -> 409 LEAD_TIME_NOT_MET
    let errLead: unknown;
    try {
      createChangeRequest(
        db,
        "u-lec-1",
        { sessionId: "ses-1", reason: "Phòng bị hỏng máy chiếu", studentCount: 40, requiredFeatures: ["PROJECTOR"] },
        { referenceNowIso: "2026-12-02T05:31:00+07:00" }
      );
    } catch (err) {
      errLead = err;
    }
    expect(errLead).toBeInstanceOf(DomainError);
    expect((errLead as DomainError).statusCode).toBe(409);
    expect((errLead as DomainError).code).toBe("LEAD_TIME_NOT_MET");

    // 3. Exact boundary (05:30 -> exactly 2h before start) -> allowed!
    const created = createChangeRequest(
      db,
      "u-lec-1",
      { sessionId: "ses-1", reason: "Phòng bị hỏng máy chiếu", studentCount: 40, requiredFeatures: ["PROJECTOR"] },
      { referenceNowIso: "2026-12-02T05:30:00+07:00" }
    );
    expect(created.status).toBe("PENDING");
    expect(created.events.length).toBe(1);

    // 4. Configurable minLeadHours = 4h blocks ses-3 (09:30) at 06:00 (3h30m before start)
    updateSystemSettings(db, { minLeadHours: 4 });
    expect(() =>
      createChangeRequest(
        db,
        "u-lec-1",
        { sessionId: "ses-3", reason: "Cần phòng lớn hơn cho lớp", studentCount: 40, requiredFeatures: [] },
        { referenceNowIso: "2026-12-02T06:00:00+07:00" }
      )
    ).toThrowError(/tối thiểu 4 giờ/);
  });

  it("US-09: sorts coordinator requests by urgency (soonest session start_time ASC) with stable tie-breaking and filters", () => {
    // Create request for LATER session (ses-3: 09:30) FIRST
    const laterReq = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-3",
      reason: "Yêu cầu tạo trước nhưng buổi học muộn hơn",
      studentCount: 40,
      requiredFeatures: ["PROJECTOR"],
    });
    // Create requests for EARLIER sessions (ses-1: 07:30, ses-2: 07:30) AFTER
    const earlierReq1 = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1",
      reason: "Yêu cầu buổi sớm hơn (lớp 1)",
      studentCount: 40,
      requiredFeatures: ["PROJECTOR"],
    });
    const earlierReq2 = createChangeRequest(db, "u-lec-2", {
      sessionId: "ses-2",
      reason: "Yêu cầu buổi sớm hơn (lớp 2 cùng 07:30)",
      studentCount: 35,
      requiredFeatures: [],
    });

    // Equal timestamps must preserve submission order, independently of random UUIDs.
    db.prepare("UPDATE change_requests SET created_at = ?").run("2026-12-01T00:00:00Z");
    const list = listCoordinatorRequests(db, { status: "PENDING" }) as Array<{
      id: string;
      start_time: string;
      campus_id: string;
    }>;

    // 07:30 sessions MUST appear before 09:30 session even though 09:30 was created earlier
    expect(list.map((r) => r.id)).toEqual([earlierReq1.id, earlierReq2.id, laterReq.id]);

    // Filter by date and campus
    const filtered = listCoordinatorRequests(db, {
      date: "2026-12-02",
      campusId: "c-1",
      status: "PENDING",
    }) as Array<{ id: string }>;
    expect(filtered.length).toBe(3);

    const emptyCampus = listCoordinatorRequests(db, { campusId: "c-2" }) as Array<{ id: string }>;
    expect(emptyCampus.length).toBe(0);
  });

  it("US-10: supports atomic claim/release and blocks overlapping actions by other coordinators", () => {
    // Ensure second coordinator exists for multi-coordinator claim isolation
    db.prepare(
      "INSERT OR IGNORE INTO users (id, name, email, password_hash, role, is_active) VALUES (?, ?, ?, ?, 'COORDINATOR', 1)"
    ).run("u-coord-2", "Phạm Thu Hà (Điều phối 2)", "coord2@roomshift.edu.vn", hashPassword("RoomShift@2026"));

    const req = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1",
      reason: "Cần phòng có máy chiếu và loa",
      studentCount: 40,
      requiredFeatures: ["PROJECTOR", "AUDIO"],
    });
    const reqId = String(req.id);

    // 1. Coordinator 1 claims the request
    const claimed = claimChangeRequest(db, "u-coord-1", reqId);
    expect(claimed.claimed_by).toBe("u-coord-1");
    expect(claimed.claimed_by_name).toContain("Lê Minh");
    expect(claimed.events.some((e: unknown) => (e as { action: string }).action === "CLAIMED")).toBe(true);

    // List view exposes claimed_by & claimed_by_name for other coordinators
    const list = listCoordinatorRequests(db, {}) as Array<{
      id: string;
      claimed_by: string | null;
      claimed_by_name: string | null;
    }>;
    expect(list[0]?.claimed_by).toBe("u-coord-1");
    expect(list[0]?.claimed_by_name).toContain("Lê Minh");

    // 2. Coordinator 2 cannot double-claim, approve, request revision, reject, or release
    expect(() => claimChangeRequest(db, "u-coord-2", reqId)).toThrowError(/đang được xử lý bởi/);
    expect(() => approveChangeRequest(db, "u-coord-2", reqId, "r-201")).toThrowError(/đang được xử lý bởi/);
    expect(() => requestRevision(db, "u-coord-2", reqId, "Bổ sung")).toThrowError(/đang được xử lý bởi/);
    expect(() => rejectChangeRequest(db, "u-coord-2", reqId, "Từ chối")).toThrowError(/đang được xử lý bởi/);
    expect(() => releaseChangeRequest(db, "u-coord-2", reqId)).toThrowError(/mới có thể trả lại/);

    // 3. Coordinator 1 releases the claim -> Coordinator 2 can now claim and approve
    const released = releaseChangeRequest(db, "u-coord-1", reqId);
    expect(released.claimed_by).toBeNull();
    expect(released.events.some((e: unknown) => (e as { action: string }).action === "RELEASED")).toBe(true);

    const claimedBy2 = claimChangeRequest(db, "u-coord-2", reqId);
    expect(claimedBy2.claimed_by).toBe("u-coord-2");

    const approved = approveChangeRequest(db, "u-coord-2", reqId, "r-201");
    expect(approved.status).toBe("APPROVED");
    // Claim cleared after terminal transition
    const afterDetail = getRequestDetail(db, reqId, { id: "u-coord-1", role: "COORDINATOR" });
    expect(afterDetail.claimed_by).toBeNull();
  });
});
