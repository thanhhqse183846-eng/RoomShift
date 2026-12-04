import { expect, it } from "vitest";
import { formatDate, formatDateTime, formatTimeRange } from "@/lib/format";
import { createDb, seedDatabase } from "@/lib/db";
import { approveChangeRequest, createChangeRequest, getStudentNotifications, getUserNotifications, listCoordinatorRequests } from "@/lib/services/roomshift";

it("displays the same Vietnam date/time for equivalent UTC and offset timestamps", () => {
  expect(formatDateTime("2026-12-03T19:44:00Z")).toBe("2026-12-04 02:44");
  expect(formatDateTime("2026-12-04T02:44:00+07:00")).toBe("2026-12-04 02:44");
  expect(formatDate("2026-12-01T23:30:00Z")).toBe("2026-12-02");
  expect(formatTimeRange("2026-12-01T23:30:00Z", "2026-12-02T01:30:00Z")).toBe("06:30 – 08:30");
});

it("filters coordinator sessions by the Vietnam day even when storage uses UTC", () => {
  const db = createDb(":memory:");
  try {
    seedDatabase(db);
    db.prepare("UPDATE sessions SET start_time = ?, end_time = ? WHERE id = 'ses-1'").run("2026-12-01T23:30:00Z", "2026-12-02T01:30:00Z");
    const request = createChangeRequest(db, "u-lec-1", { sessionId: "ses-1", reason: "QA timezone filter", studentCount: 30, requiredFeatures: [] });
    expect(listCoordinatorRequests(db, { date: "2026-12-02" }).map((row) => row.id)).toEqual([request.id]);
    expect(listCoordinatorRequests(db, { date: "2026-12-01" })).toEqual([]);
    approveChangeRequest(db, "u-coord-1", request.id, "r-201");
    const lecturerNotices = getUserNotifications(db, "u-lec-1");
    const studentNotices = getStudentNotifications(db, "u-stu-1");
    expect(lecturerNotices).toHaveLength(1);
    expect(studentNotices).toHaveLength(1);
    const lecturerMessage = lecturerNotices[0]?.message;
    const studentMessage = studentNotices[0]?.message;
    for (const message of [lecturerMessage, studentMessage]) {
      expect(message).toContain("2026-12-02");
      expect(message).toContain("06:30");
      expect(message).toContain("08:30");
    }
  } finally { db.close(); }
});
