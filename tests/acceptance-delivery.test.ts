import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { DatabaseSync } from "node:sqlite";
import { createDb, seedDatabase } from "@/lib/db";
import { approveChangeRequest, createChangeRequest, getStudentNotifications } from "@/lib/services/roomshift";

describe("School acceptance: approval delivery recovery", () => {
  let db: DatabaseSync;
  beforeEach(() => { db = createDb(":memory:"); seedDatabase(db); });
  afterEach(() => db.close());

  it("retries failed delivery on repeated approval without duplicating schedule changes or inbox entries", () => {
    const request = createChangeRequest(db, "u-lec-1", {
      sessionId: "ses-1", reason: "QA delivery recovery", studentCount: 40, requiredFeatures: [],
    });
    db.exec("CREATE TRIGGER fail_delivery BEFORE INSERT ON notifications BEGIN SELECT RAISE(ABORT, 'delivery unavailable'); END");
    expect(approveChangeRequest(db, "u-coord-1", request.id, "r-201").status).toBe("APPROVED");
    expect(getStudentNotifications(db, "u-stu-1")).toHaveLength(0);
    db.exec("DROP TRIGGER fail_delivery");
    approveChangeRequest(db, "u-coord-1", request.id, "r-201");
    approveChangeRequest(db, "u-coord-1", request.id, "r-201");
    expect(getStudentNotifications(db, "u-stu-1")).toHaveLength(1);
    expect(getStudentNotifications(db, "u-stu-2")).toHaveLength(1);
    expect(getStudentNotifications(db, "u-stu-3")).toHaveLength(0);
    expect(db.prepare("SELECT count(*) AS n FROM room_changes WHERE request_id = ?").get(request.id)).toEqual({ n: 1 });
  });
});
