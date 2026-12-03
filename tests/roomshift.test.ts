import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { createDb, seedDatabase } from "@/lib/db";
import {
  DomainError,
  approveChangeRequest,
  authenticateUser,
  createChangeRequest,
  findEligibleRooms,
  getLecturerRequests,
  getLecturerSessions,
  getRequestDetail,
  getStudentNotifications,
  getStudentSessionDetail,
  getStudentSessions,
  listCoordinatorRequests,
  markNotificationRead,
  processOutbox,
  requestRevision,
  resubmitChangeRequest,
} from "@/lib/services/roomshift";

function setupMemoryDb(): DatabaseSync {
  const db = createDb(":memory:");
  seedDatabase(db);
  return db;
}

describe("RoomShift Core Domain & Acceptance Criteria (AC1 - AC9)", () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = setupMemoryDb();
  });

  afterEach(() => {
    db.close();
  });

  it("AC1: authenticates valid users and enforces role/ownership boundaries", () => {
    const lec1 = authenticateUser(db, "lecturer1@roomshift.edu.vn", "RoomShift@2026");
    expect(lec1?.role).toBe("LECTURER");
    expect(authenticateUser(db, "lecturer1@roomshift.edu.vn", "wrong")).toBeNull();

    // Lecturer 1 cannot create request for Lecturer 2's session (ses-2)
    expect(() =>
      createChangeRequest(db, "u-lec-1", {
        sessionId: "ses-2",
        reason: "Cần phòng lớn hơn",
        studentCount: 40,
        requiredFeatures: ["PROJECTOR"],
      })
    ).toThrowError(DomainError);

    // Student 3 (SE1802) cannot view Student 1's session (ses-1, SE1801)
    expect(() => getStudentSessionDetail(db, "u-stu-3", "ses-1")).toThrowError(DomainError);
  });

  it("AC2: creates PENDING request without changing session, and blocks duplicate open requests", () => {
    const req = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1",
      reason: "Lớp tăng sĩ số lên 40 sinh viên",
      studentCount: 40,
      requiredFeatures: ["PROJECTOR", "AUDIO"],
    });

    expect(req.status).toBe("PENDING");
    const sessions = getLecturerSessions(db, "u-lec-1") as Array<{ id: string; room_id: string }>;
    const ses1 = sessions.find((s) => s.id === "ses-1");
    expect(ses1?.room_id).toBe("r-101"); // Schedule unchanged

    // Duplicate open request rejected
    expect(() =>
      createChangeRequest(db, "u-lec-1", {
        sessionId: "ses-1",
        reason: "Gửi trùng",
        studentCount: 40,
        requiredFeatures: [],
      })
    ).toThrowError(/đã có yêu cầu đổi phòng đang mở/);
  });

  it("AC3 & AC6: supports NEEDS_REVISION -> PENDING resubmission and locks APPROVED requests", () => {
    const created = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1",
      reason: "Đổi phòng",
      studentCount: 40,
      requiredFeatures: ["PROJECTOR"],
    });
    const reqId = String(created.id);

    const rev = requestRevision(db, "u-coord-1", reqId, "Vui lòng ghi rõ thiết bị âm thanh cần dùng");
    expect(rev.status).toBe("NEEDS_REVISION");

    const resubmitted = resubmitChangeRequest(db, "u-lec-1", reqId, {
      reason: "Lớp 40 SV cần máy chiếu và loa",
      studentCount: 40,
      requiredFeatures: ["PROJECTOR", "AUDIO"],
    });
    expect(resubmitted.status).toBe("PENDING");
    expect(resubmitted.events.length).toBe(3);

    // Approve and verify further edits are blocked
    approveChangeRequest(db, "u-coord-1", reqId, "r-201");
    expect(() =>
      resubmitChangeRequest(db, "u-lec-1", reqId, {
        reason: "Sửa sau duyệt",
        studentCount: 40,
        requiredFeatures: [],
      })
    ).toThrowError(/không được phép chỉnh sửa/);
  });

  it("AC4: filters eligible rooms by campus, active status, capacity boundary (39 vs 40), features, and non-overlapping time", () => {
    const created = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1", // 07:30 - 09:30, Campus 1, current r-101
      reason: "Đổi sang phòng 40 chỗ có máy chiếu + âm thanh",
      studentCount: 40,
      requiredFeatures: ["PROJECTOR", "AUDIO"],
    });

    const eligible = findEligibleRooms(db, String(created.id)) as Array<{ id: string; code: string }>;
    const ids = eligible.map((r) => r.id);

    // r-102 has 39 seats -> excluded!
    expect(ids).not.toContain("r-102");
    // r-301 is inactive -> excluded!
    expect(ids).not.toContain("r-301");
    // r-c2-101 is Campus 2 -> excluded!
    expect(ids).not.toContain("r-c2-101");
    // r-202 is occupied 08:00-10:00 (overlaps 07:30-09:30) -> excluded!
    expect(ids).not.toContain("r-202");
    // r-201 has 40 seats, PROJECTOR+AUDIO, and ses-3 is 09:30-11:30 (adjacent, NOT overlapping!) -> included!
    expect(ids).toContain("r-201");
    // r-302 has 50 seats, PROJECTOR+AUDIO, free -> included!
    expect(ids).toContain("r-302");
  });

  it("AC5: prevents double-booking on concurrent approvals and preserves idempotency", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "roomshift-conc-"));
    const dbFile = path.join(tmpDir, "test.db");

    const db1 = createDb(dbFile);
    seedDatabase(db1);
    const db2 = createDb(dbFile);

    try {
      const req1 = createChangeRequest(db1, "u-lec-1", {
        sessionId: "ses-1", // 07:30 - 09:30
        reason: "Cần phòng 40 chỗ",
        studentCount: 40,
        requiredFeatures: ["PROJECTOR"],
      });
      const req2 = createChangeRequest(db2, "u-lec-2", {
        sessionId: "ses-2", // 07:30 - 09:30 (same time!)
        reason: "Cũng cần phòng 40 chỗ",
        studentCount: 40,
        requiredFeatures: ["PROJECTOR"],
      });

      const results = await Promise.allSettled([
        Promise.resolve().then(() => approveChangeRequest(db1, "u-coord-1", String(req1.id), "r-201")),
        Promise.resolve().then(() => approveChangeRequest(db2, "u-coord-2", String(req2.id), "r-201")),
      ]);

      const fulfilled = results.filter((r) => r.status === "fulfilled");
      const rejected = results.filter((r) => r.status === "rejected");

      expect(fulfilled.length).toBe(1);
      expect(rejected.length).toBe(1);

      // Idempotency: calling approve again on the winning request with same targetRoomId does not create duplicate room_changes
      const winningReq = fulfilled[0]!.value;
      approveChangeRequest(db1, "u-coord-1", String(winningReq.id), "r-201");
      const rcCount = db1
        .prepare("SELECT COUNT(*) as count FROM room_changes WHERE request_id = ?")
        .get(String(winningReq.id)) as { count: number };
      expect(rcCount.count).toBe(1);
    } finally {
      db1.close();
      db2.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("AC7, AC8, AC9: sends notifications only to enrolled class, retries outbox safely, and provides map or fallback", () => {
    const req = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1", // Class SE1801 (u-stu-1, u-stu-2)
      reason: "Đổi sang phòng B1.302 không có bản đồ",
      studentCount: 40,
      requiredFeatures: ["PROJECTOR"],
    });

    // Simulate missing floor map for Tầng 3 to verify fallback behavior
    db.prepare("DELETE FROM map_assets WHERE floor = 'Tầng 3'").run();
    // Approve to r-302 (no MapAsset)
    approveChangeRequest(db, "u-coord-1", String(req.id), "r-302");

    // Students in SE1801 receive notification
    const stu1Notifs = getStudentNotifications(db, "u-stu-1") as Array<{
      id: string;
      message: string;
      read_at: string | null;
    }>;
    expect(stu1Notifs.length).toBe(1);
    expect(stu1Notifs[0]!.message).toContain("SWP309.1");
    expect(stu1Notifs[0]!.message).toContain("101");
    expect(stu1Notifs[0]!.message).toContain("302");

    // Mark as read
    const readRes = markNotificationRead(db, "u-stu-1", stu1Notifs[0]!.id);
    expect(readRes.read_at).toBeTruthy();

    // Student in SE1802 receives NO notification
    const stu3Notifs = getStudentNotifications(db, "u-stu-3");
    expect(stu3Notifs.length).toBe(0);

    // Student 1 sees updated current room & fallback location when mapAsset is null
    const stu1Sessions = getStudentSessions(db, "u-stu-1") as Array<{
      id: string;
      current_room_code: string;
      change_count: number;
    }>;
    const updatedSes1 = stu1Sessions.find((s) => s.id === "ses-1");
    expect(updatedSes1?.current_room_code).toBe("302");
    expect(updatedSes1?.change_count).toBe(1);

    const detail = getStudentSessionDetail(db, "u-stu-1", "ses-1");
    expect(detail.mapAsset).toBeNull();
    expect(detail.fallbackLocation).toContain("302");

    // Outbox retry idempotency check
    const retryRes = processOutbox(db);
    expect(retryRes.processed).toBe(0); // Already SENT
    expect(getStudentNotifications(db, "u-stu-1").length).toBe(1);

    // Coordinator list filter check
    const approvedList = listCoordinatorRequests(db, { status: "APPROVED", campusId: "c-1" });
    expect(approvedList.length).toBe(1);
    expect(getLecturerRequests(db, "u-lec-1").length).toBe(1);
    expect(getRequestDetail(db, String(req.id), { id: "u-coord-1", role: "COORDINATOR" }).status).toBe("APPROVED");
  });
});
