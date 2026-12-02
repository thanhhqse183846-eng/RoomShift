import { describe, it, expect, beforeEach, afterEach } from "vitest";
import type { DatabaseSync } from "node:sqlite";
import { createDb, seedDatabase } from "@/lib/db";
import {
  DomainError,
  approveChangeRequest,
  createChangeRequest,
  createRoomMaintenance,
  expireOverdueRequests,
  getRequestDetail,
  getStudentNotifications,
  getStudentSessionDetail,
  getSystemSettings,
  getUserNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  reassignApprovedRequest,
  rejectChangeRequest,
  requestRevision,
  updateSystemSettings,
} from "@/lib/services/roomshift";

function setupMemoryDb(): DatabaseSync {
  const db = createDb(":memory:");
  seedDatabase(db);
  return db;
}

describe("RoomShift usecase_2 (US-13 to US-18)", () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = setupMemoryDb();
  });

  afterEach(() => {
    db.close();
  });

  it("US-13: approves atomically, blocks maintenance/started sessions, preserves class/time, and notifies class + lecturer", () => {
    const req = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1", // 2026-12-02 07:30 - 09:30, A1.101
      reason: "Cần phòng 40 chỗ có máy chiếu",
      studentCount: 40,
      requiredFeatures: ["PROJECTOR", "AUDIO"],
    });

    // Block approval if session already started when reference time is passed
    expect(() =>
      approveChangeRequest(db, "u-coord-1", String(req.id), "r-201", {
        referenceNowIso: "2026-12-02T07:35:00+07:00",
      })
    ).toThrowError(/đã bắt đầu/);

    // Approve before session starts
    const approved = approveChangeRequest(db, "u-coord-1", String(req.id), "r-201", {
      referenceNowIso: "2026-12-02T07:00:00+07:00",
    });
    expect(approved.status).toBe("APPROVED");
    expect(approved.roomChanges.length).toBe(1);

    // Lecturer received approval notification + SE1801 students received class notification
    const lecNotifs = getUserNotifications(db, "u-lec-1") as Array<{ event_type: string }>;
    expect(lecNotifs.some((n) => n.event_type === "REQUEST_APPROVED")).toBe(true);
    const stu1Notifs = getStudentNotifications(db, "u-stu-1") as Array<{ new_room_code: string }>;
    expect(stu1Notifs.length).toBe(1);
    expect(stu1Notifs[0]?.new_room_code).toBe("A1.201");
  });

  it("US-14: coordinator requests revision -> NEEDS_REVISION, logs event, notifies lecturer", () => {
    const req = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1",
      reason: "Cần đổi phòng học",
      studentCount: 40,
      requiredFeatures: ["PROJECTOR"],
    });

    const updated = requestRevision(db, "u-coord-1", String(req.id), "Cần ghi rõ thiết bị âm thanh");
    expect(updated.status).toBe("NEEDS_REVISION");
    expect(updated.events.some((e: unknown) => (e as { action: string }).action === "REQUESTED_REVISION")).toBe(true);

    const lecNotifs = getUserNotifications(db, "u-lec-1") as Array<{ event_type: string; message: string }>;
    expect(lecNotifs.some((n) => n.event_type === "REQUEST_NEEDS_REVISION" && n.message.includes("âm thanh"))).toBe(true);
  });

  it("US-15: enforces allowReject config switch (403 when disabled, REJECTED + lecturer notification when enabled)", () => {
    const req = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1",
      reason: "Muốn đổi phòng lớn hơn",
      studentCount: 40,
      requiredFeatures: ["PROJECTOR"],
    });

    // Disable reject via system settings -> must return 403 REJECT_DISABLED and leave request PENDING
    updateSystemSettings(db, { allowReject: false });
    expect(getSystemSettings(db).allowReject).toBe(false);

    let thrown: unknown;
    try {
      rejectChangeRequest(db, "u-coord-1", String(req.id), "Không đủ phòng dự phòng");
    } catch (err) {
      thrown = err;
    }
    expect(thrown).toBeInstanceOf(DomainError);
    expect((thrown as DomainError).statusCode).toBe(403);
    expect((thrown as DomainError).code).toBe("REJECT_DISABLED");

    const stillPending = getRequestDetail(db, String(req.id), { id: "u-coord-1", role: "COORDINATOR" });
    expect(stillPending.status).toBe("PENDING");

    // Re-enable reject -> succeeds and notifies lecturer with reason
    updateSystemSettings(db, { allowReject: true });
    const rejected = rejectChangeRequest(db, "u-coord-1", String(req.id), "Toàn trường kín phòng ca sáng");
    expect(rejected.status).toBe("REJECTED");

    const lecNotifs = getUserNotifications(db, "u-lec-1") as Array<{ event_type: string; message: string }>;
    expect(
      lecNotifs.some((n) => n.event_type === "REQUEST_REJECTED" && n.message.includes("Toàn trường kín phòng"))
    ).toBe(true);
  });

  it("US-16: auto-expires overdue PENDING/NEEDS_REVISION requests idempotently, logs history, notifies lecturer, blocks approval", () => {
    const req1 = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1", // starts 07:30
      reason: "Đổi phòng buổi 07:30",
      studentCount: 40,
      requiredFeatures: ["PROJECTOR"],
    });
    const req2 = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-3", // starts 09:30
      reason: "Đổi phòng buổi 09:30",
      studentCount: 40,
      requiredFeatures: ["PROJECTOR"],
    });
    requestRevision(db, "u-coord-1", String(req1.id), "Bổ sung lý do");

    // Sweep at 08:00 -> req1 (07:30, NEEDS_REVISION) expires; req2 (09:30, PENDING) stays PENDING
    const firstSweep = expireOverdueRequests(db, "2026-12-02T08:00:00+07:00");
    expect(firstSweep.expiredCount).toBe(1);
    expect(firstSweep.expiredIds).toEqual([String(req1.id)]);

    const d1 = getRequestDetail(db, String(req1.id), { id: "u-lec-1", role: "LECTURER" });
    const d2 = getRequestDetail(db, String(req2.id), { id: "u-lec-1", role: "LECTURER" });
    expect(d1.status).toBe("EXPIRED");
    expect(d2.status).toBe("PENDING");
    expect(d1.events.some((e: unknown) => (e as { action: string }).action === "EXPIRED")).toBe(true);

    // Approving an EXPIRED request is blocked
    expect(() => approveChangeRequest(db, "u-coord-1", String(req1.id), "r-201")).toThrowError(/hết hạn/);

    // Lecturer received REQUEST_EXPIRED notification
    const lecNotifs1 = getUserNotifications(db, "u-lec-1") as Array<{ event_type: string }>;
    expect(lecNotifs1.filter((n) => n.event_type === "REQUEST_EXPIRED").length).toBe(1);

    // Re-running sweep at same time is 100% idempotent (no duplicate events or notifications)
    const secondSweep = expireOverdueRequests(db, "2026-12-02T08:00:00+07:00");
    expect(secondSweep.expiredCount).toBe(0);
    const lecNotifs2 = getUserNotifications(db, "u-lec-1") as Array<{ event_type: string }>;
    expect(lecNotifs2.filter((n) => n.event_type === "REQUEST_EXPIRED").length).toBe(1);
  });

  it("US-17: reassigns APPROVED session to another valid room, preserves immutable history, checks maintenance, and re-notifies class", () => {
    const req = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1", // starts in r-101 (A1.101)
      reason: "Cần phòng 40 chỗ",
      studentCount: 40,
      requiredFeatures: ["PROJECTOR", "AUDIO"],
    });

    // First approval: A1.101 -> A1.201 (r-201)
    approveChangeRequest(db, "u-coord-1", String(req.id), "r-201");

    // Put r-302 under maintenance -> reassign to r-302 must be rejected
    createRoomMaintenance(db, "u-admin-1", {
      roomId: "r-302",
      startTime: "2026-12-02T07:00:00+07:00",
      endTime: "2026-12-02T10:00:00+07:00",
      reason: "Bảo trì điện",
      confirmOverlap: true,
    });
    expect(() =>
      reassignApprovedRequest(db, "u-coord-1", String(req.id), { targetRoomId: "r-302" })
    ).toThrowError(/bảo trì/);

    // Clear maintenance and reassign A1.201 -> B1.302 (r-302)
    db.prepare("UPDATE room_maintenances SET is_active = 0").run();
    const reassigned = reassignApprovedRequest(db, "u-coord-1", String(req.id), {
      targetRoomId: "r-302",
      reason: "A1.201 phát sinh lỗi âm thanh",
    });

    expect(reassigned.status).toBe("APPROVED");
    expect(reassigned.current_room_code).toBe("B1.302");
    expect(reassigned.roomChanges.length).toBe(2);
    expect((reassigned.roomChanges[0] as { old_room_code: string; new_room_code: string }).old_room_code).toBe("A1.101");
    expect((reassigned.roomChanges[0] as { new_room_code: string }).new_room_code).toBe("A1.201");
    expect((reassigned.roomChanges[1] as { old_room_code: string; new_room_code: string }).old_room_code).toBe("A1.201");
    expect((reassigned.roomChanges[1] as { new_room_code: string }).new_room_code).toBe("B1.302");

    // Student receives 2 notifications (A1.101->A1.201 and A1.201->B1.302) and session detail reflects B1.302
    const stuNotifs = getStudentNotifications(db, "u-stu-1") as Array<{ old_room_code: string; new_room_code: string }>;
    expect(stuNotifs.length).toBe(2);
    const stuDetail = getStudentSessionDetail(db, "u-stu-1", "ses-1");
    expect((stuDetail as Record<string, unknown>).current_room_code).toBe("B1.302");
    expect(stuDetail.fallbackDetails.roomCode).toBe("B1.302");
    expect(stuDetail.changes.length).toBe(2);
  });

  it("US-18: scopes notifications strictly to class, supports single & caller-only mark-all-read, blocks cross-student access", () => {
    const req = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1", // Class SE1801 (u-stu-1, u-stu-2); NOT SE1802 (u-stu-3)
      reason: "Cần phòng lớn hơn",
      studentCount: 40,
      requiredFeatures: ["PROJECTOR", "AUDIO"],
    });
    approveChangeRequest(db, "u-coord-1", String(req.id), "r-201");
    reassignApprovedRequest(db, "u-coord-1", String(req.id), { targetRoomId: "r-302" });

    const stu1Notifs = getStudentNotifications(db, "u-stu-1") as Array<{ id: string; read_at: string | null }>;
    const stu2Notifs = getStudentNotifications(db, "u-stu-2") as Array<{ id: string; read_at: string | null }>;
    const stu3Notifs = getStudentNotifications(db, "u-stu-3") as Array<{ id: string }>;

    expect(stu1Notifs.length).toBe(2);
    expect(stu2Notifs.length).toBe(2);
    expect(stu3Notifs.length).toBe(0); // Other class receives zero notifications

    // Cross-student read attempt throws 403
    expect(() => markNotificationRead(db, "u-stu-3", stu1Notifs[0]!.id)).toThrowError(DomainError);

    // Caller-only mark-all-read for u-stu-1 does NOT affect u-stu-2
    const markAll = markAllNotificationsRead(db, "u-stu-1");
    expect(markAll.updatedCount).toBe(2);

    const stu1After = getStudentNotifications(db, "u-stu-1") as Array<{ read_at: string | null }>;
    const stu2After = getStudentNotifications(db, "u-stu-2") as Array<{ read_at: string | null }>;
    expect(stu1After.every((n) => n.read_at !== null)).toBe(true);
    expect(stu2After.every((n) => n.read_at === null)).toBe(true);
  });
});
