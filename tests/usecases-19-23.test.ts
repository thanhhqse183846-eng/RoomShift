import { describe, it, expect, beforeEach, afterEach } from "vitest";
import type { DatabaseSync } from "node:sqlite";
import { createDb, seedDatabase } from "@/lib/db";
import {
  DomainError,
  approveChangeRequest,
  authenticateUser,
  cancelRoomMaintenance,
  createCampus,
  createChangeRequest,
  createRoom,
  createRoomMaintenance,
  findEligibleRooms,
  getStudentSessionDetail,
  getUserNotifications,
  listAdminCampuses,
  listAdminRooms,
  listRoomMaintenances,
  markUserNotificationRead,
  rejectChangeRequest,
  requestRevision,
  resubmitChangeRequest,
  setCampusActive,
  setRoomActive,
  updateCampus,
  updateRoom,
} from "@/lib/services/roomshift";

function setupMemoryDb(): DatabaseSync {
  const db = createDb(":memory:");
  seedDatabase(db);
  return db;
}

describe("RoomShift Backlog US-19 to US-23", () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = setupMemoryDb();
  });

  afterEach(() => {
    db.close();
  });

  it("US-19: notifies coordinators on submit/resubmit and lecturers on revision/approve/reject with ownership check", () => {
    // 1. Lecturer submits -> Coordinators receive REQUEST_SUBMITTED
    const req = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1",
      reason: "Cần phòng lớn hơn cho buổi báo cáo",
      studentCount: 40,
      requiredFeatures: ["PROJECTOR", "AUDIO"],
    });

    const coordNotifsAfterSubmit = getUserNotifications(db, "u-coord-1") as Array<{
      id: string;
      event_type: string;
      request_id: string;
      read_at: string | null;
    }>;
    expect(coordNotifsAfterSubmit.some((n) => n.event_type === "REQUEST_SUBMITTED" && n.request_id === req.id)).toBe(
      true
    );

    // 2. Coordinator requests revision -> Lecturer receives REQUEST_NEEDS_REVISION
    requestRevision(db, "u-coord-1", req.id, "Vui lòng xác nhận lại thiết bị âm thanh");
    const lecNotifsAfterRev = getUserNotifications(db, "u-lec-1") as Array<{
      id: string;
      event_type: string;
      request_id: string;
    }>;
    expect(lecNotifsAfterRev.some((n) => n.event_type === "REQUEST_NEEDS_REVISION" && n.request_id === req.id)).toBe(
      true
    );

    // 3. Lecturer resubmits -> Coordinators receive REQUEST_RESUBMITTED
    resubmitChangeRequest(db, "u-lec-1", req.id, {
      reason: "Đã xác nhận cần máy chiếu và âm thanh",
      studentCount: 40,
      requiredFeatures: ["PROJECTOR", "AUDIO"],
    });
    const coordNotifsAfterResubmit = getUserNotifications(db, "u-coord-1") as Array<{ event_type: string }>;
    expect(coordNotifsAfterResubmit.some((n) => n.event_type === "REQUEST_RESUBMITTED")).toBe(true);

    // 4. Coordinator approves -> Lecturer receives REQUEST_APPROVED
    approveChangeRequest(db, "u-coord-1", req.id, "r-201");
    const lecNotifsAfterApprove = getUserNotifications(db, "u-lec-1") as Array<{
      id: string;
      event_type: string;
    }>;
    expect(lecNotifsAfterApprove.some((n) => n.event_type === "REQUEST_APPROVED")).toBe(true);

    // 5. Coordinator rejects another request -> Lecturer 2 receives REQUEST_REJECTED
    const req2 = createChangeRequest(db, "u-lec-2", {
      sessionId: "ses-2",
      reason: "Muốn đổi sang phòng khác",
      studentCount: 35,
      requiredFeatures: ["PROJECTOR"],
    });
    const rejected = rejectChangeRequest(db, "u-coord-1", req2.id, "Không còn phòng trống phù hợp");
    expect(rejected.status).toBe("REJECTED");

    const lec2Notifs = getUserNotifications(db, "u-lec-2") as Array<{ id: string; event_type: string }>;
    expect(lec2Notifs.some((n) => n.event_type === "REQUEST_REJECTED")).toBe(true);

    // 6. Ownership check on markUserNotificationRead
    const targetNotifId = lec2Notifs[0]!.id;
    expect(() => markUserNotificationRead(db, "u-lec-1", targetNotifId)).toThrowError(DomainError);
    const marked = markUserNotificationRead(db, "u-lec-2", targetNotifId);
    expect(marked.read_at).toBeTruthy();
  });

  it("US-20 & US-21: shows current room across multiple changes, separates approval time vs schedule time, and keeps map/fallback", () => {
    // First change: r-101 -> r-201 (r-201 HAS map asset /maps/a1-floor2.svg)
    const req1 = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1",
      reason: "Đổi lần 1 sang phòng 40 chỗ",
      studentCount: 40,
      requiredFeatures: ["PROJECTOR"],
    });
    approveChangeRequest(db, "u-coord-1", req1.id, "r-201");

    const detailAfter1 = getStudentSessionDetail(db, "u-stu-1", "ses-1") as unknown as {
      current_room_code: string;
      changeCount: number;
      changes: Array<{ old_room_code: string; new_room_code: string; applied_at: string; start_time: string; end_time: string }>;
      mapAsset: { svg_or_image_url: string; directions_text: string } | null;
      fallbackDetails: { campusName: string; building: string; floor: string; roomCode: string };
    };
    expect(detailAfter1.current_room_code).toBe("201");
    expect(detailAfter1.changeCount).toBe(1);
    expect(detailAfter1.changes[0]?.old_room_code).toBe("101");
    expect(detailAfter1.changes[0]?.new_room_code).toBe("201");
    expect(detailAfter1.changes[0]?.applied_at).toBeTruthy();
    expect(detailAfter1.changes[0]?.start_time).toBe("2026-12-02T07:30:00+07:00");
    expect(detailAfter1.mapAsset?.svg_or_image_url).toBe("/maps/fptu-floor-2.jpg");

    // Second change: r-201 -> r-302 (remove Tầng 3 map asset in this test -> must fallback, no fake map)
    db.prepare("DELETE FROM map_assets WHERE floor = 'Tầng 3'").run();
    const req2 = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1",
      reason: "Đổi lần 2 sang phòng 50 chỗ",
      studentCount: 45,
      requiredFeatures: ["PROJECTOR"],
    });
    approveChangeRequest(db, "u-coord-1", req2.id, "r-302");

    const detailAfter2 = getStudentSessionDetail(db, "u-stu-1", "ses-1") as unknown as typeof detailAfter1;
    expect(detailAfter2.current_room_code).toBe("302");
    expect(detailAfter2.changeCount).toBe(2);
    expect(detailAfter2.changes[0]?.old_room_code).toBe("201");
    expect(detailAfter2.changes[0]?.new_room_code).toBe("302");
    expect(detailAfter2.mapAsset).toBeNull();
    expect(detailAfter2.fallbackDetails.building).toBe("Tòa nhà Chính");
    expect(detailAfter2.fallbackDetails.floor).toBe("Tầng 3");
    expect(detailAfter2.fallbackDetails.roomCode).toBe("302");
  });

  it("US-22: admin CRUD + soft delete for campuses/rooms, blocking deactivation with future sessions or approved changes", () => {
    const admin = authenticateUser(db, "admin1@roomshift.edu.vn", "RoomShift@2026");
    expect(admin?.role).toBe("ADMIN");

    // Create & update campus
    const createdCampus = createCampus(db, { name: "Cơ sở 3 - Quận 7", address: "Nguyễn Hữu Thọ, Q7" }) as {
      id: string;
      name: string;
    };
    const updatedCampus = updateCampus(db, createdCampus.id, {
      name: "Cơ sở 3 - Nam Sài Gòn",
      address: "Nguyễn Hữu Thọ, Q7, TP.HCM",
    }) as { id: string; name: string };
    expect(updatedCampus.name).toBe("Cơ sở 3 - Nam Sài Gòn");
    expect(listAdminCampuses(db).length).toBeGreaterThanOrEqual(3);

    // Create & update room with features
    const createdRoom = createRoom(db, {
      code: "C3.101",
      campusId: createdCampus.id,
      building: "Tòa C3",
      floor: "Tầng 1",
      capacity: 55,
      features: ["PROJECTOR", "AIR_CONDITIONER"],
    });
    expect(createdRoom.code).toBe("C3.101");
    expect(createdRoom.features.map((f) => f.feature_code).sort()).toEqual(["AIR_CONDITIONER", "PROJECTOR"]);

    const updatedRoom = updateRoom(db, createdRoom.id, {
      code: "C3.101",
      campusId: createdCampus.id,
      building: "Tòa C3",
      floor: "Tầng 1",
      capacity: 60,
      features: ["PROJECTOR", "AUDIO"],
    });
    expect(updatedRoom.capacity).toBe(60);
    expect(updatedRoom.features.map((f) => f.feature_code).sort()).toEqual(["AUDIO", "PROJECTOR"]);

    // Soft-deactivate unused room succeeds
    const deactivated = setRoomActive(db, createdRoom.id, false, "2026-12-01T00:00:00+07:00");
    expect(deactivated.is_active).toBe(0);
    expect(listAdminRooms(db, { includeInactive: false }).some((r) => r.id === createdRoom.id)).toBe(false);

    // Soft-deactivate campus with no future sessions succeeds
    const deactivatedCampus = setCampusActive(db, createdCampus.id, false, "2026-12-01T00:00:00+07:00") as {
      is_active: number;
    };
    expect(deactivatedCampus.is_active).toBe(0);

    // Blocking deactivation of room r-101 when ses-1 is in the future (2026-12-02)
    expect(() => setRoomActive(db, "r-101", false, "2026-12-01T00:00:00+07:00")).toThrowError(
      /buổi học tương lai/
    );

    // Blocking deactivation of room r-302 when it has a future approved room change
    const req = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1",
      reason: "Chuyển sang B1.302",
      studentCount: 40,
      requiredFeatures: ["PROJECTOR"],
    });
    approveChangeRequest(db, "u-coord-1", req.id, "r-302");
    expect(() => setRoomActive(db, "r-302", false, "2026-12-01T00:00:00+07:00")).toThrowError(
      /Không thể vô hiệu hóa phòng 302/
    );

    // When reference time is AFTER the session ended (past), deactivation is allowed
    const pastDeactivated = setRoomActive(db, "r-302", false, "2026-12-03T00:00:00+07:00");
    expect(pastDeactivated.is_active).toBe(0);
  });

  it("US-23: warns with affected sessions on overlapping maintenance and blocks room from search and approval", () => {
    // 1. Overlapping maintenance on r-101 (ses-1 is 07:30-09:30) -> returns warning & affectedSessions without saving
    const warnResult = createRoomMaintenance(db, "u-admin-1", {
      roomId: "r-101",
      startTime: "2026-12-02T08:00:00+07:00",
      endTime: "2026-12-02T10:00:00+07:00",
      reason: "Bảo trì hệ thống điện",
      confirmOverlap: false,
    });
    expect(warnResult.created).toBe(false);
    expect(warnResult.warning).toBe(true);
    expect(warnResult.affectedSessions.length).toBe(1);
    expect(warnResult.affectedSessions[0]?.class_code).toBe("SWP309.1");

    // 2. Confirm overlap -> saves maintenance
    const confirmed = createRoomMaintenance(db, "u-admin-1", {
      roomId: "r-101",
      startTime: "2026-12-02T08:00:00+07:00",
      endTime: "2026-12-02T10:00:00+07:00",
      reason: "Bảo trì hệ thống điện",
      confirmOverlap: true,
    });
    expect(confirmed.created).toBe(true);
    expect(listRoomMaintenances(db, "r-101").length).toBe(1);

    // 3. Put r-201 under maintenance during 07:30-09:30 (no session in r-201 at that time)
    const mnt201 = createRoomMaintenance(db, "u-admin-1", {
      roomId: "r-201",
      startTime: "2026-12-02T07:30:00+07:00",
      endTime: "2026-12-02T09:30:00+07:00",
      reason: "Sửa máy chiếu",
      confirmOverlap: false,
    });
    expect(mnt201.created).toBe(true);
    expect(mnt201.warning).toBe(false);

    // 4. Lecturer creates request for ses-1 (07:30-09:30) -> r-201 MUST NOT appear in eligible rooms
    const req = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1",
      reason: "Cần phòng 40 chỗ",
      studentCount: 40,
      requiredFeatures: ["PROJECTOR"],
    });
    const eligible = findEligibleRooms(db, req.id);
    expect(eligible.some((r) => r.id === "r-201")).toBe(false);
    expect(eligible.some((r) => r.id === "r-302")).toBe(true);

    // 5. Direct approval to r-201 MUST be blocked with ROOM_UNDER_MAINTENANCE
    expect(() => approveChangeRequest(db, "u-coord-1", req.id, "r-201")).toThrowError(/bảo trì/);

    // 6. Cancel maintenance -> r-201 appears in eligible rooms again
    const mntId = (mnt201.maintenance as { id: string }).id;
    cancelRoomMaintenance(db, mntId);
    const eligibleAfterCancel = findEligibleRooms(db, req.id);
    expect(eligibleAfterCancel.some((r) => r.id === "r-201")).toBe(true);
  });
});
