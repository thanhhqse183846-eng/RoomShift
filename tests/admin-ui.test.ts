import { describe, it, expect } from "vitest";
import React from "react";
(globalThis as unknown as { React: typeof React }).React = React;
import { renderToStaticMarkup } from "react-dom/server";
import { LoginView, DEMO_ACCOUNTS } from "@/components/LoginView";
import {
  AdminDashboard,
  fetchAdminDashboardData,
  resolveRoomStatus,
  toIsoTimestamp,
} from "@/components/AdminDashboard";
import { CreateMaintenanceSchema, ISO_DATETIME_WITH_OFFSET_REGEX } from "@/lib/admin-schemas";

describe("Admin UI (Task 6)", () => {
  it("LoginView includes admin1@roomshift.edu.vn demo button alongside existing roles", () => {
    expect(DEMO_ACCOUNTS.some((acc) => acc.email === "admin1@roomshift.edu.vn" && acc.role === "ADMIN")).toBe(true);

    const html = renderToStaticMarkup(React.createElement(LoginView, { onSuccess: () => {} }));
    expect(html.toLowerCase()).toContain("quản trị");
    expect(html).toContain("Admin");
    expect(html).toContain("lecturer1@roomshift.edu.vn");
  });

  it("AdminDashboard renders all 4 control center tabs without audit logs or US numbers", () => {
    const html = renderToStaticMarkup(React.createElement(AdminDashboard));
    expect(html).toContain("Bảng điều khiển Quản trị viên");
    expect(html).toContain("Cơ sở &amp; Phòng");
    expect(html).toContain("Học vụ &amp; Import");
    expect(html).toContain("Người dùng &amp; Cấu hình");
    expect(html).toContain("Thống kê &amp; Thông báo");
    expect(html).not.toContain("Nhật ký kiểm toán");
    expect(html).not.toContain("Audit Logs");
    expect(html).not.toMatch(/US-\d+/);
  });

  it("resolveRoomStatus marks active rooms with scheduled maintenance as Đang bảo trì", () => {
    const maintenanceRoomIds = new Set(["r-101"]);

    expect(resolveRoomStatus({ id: "r-101", is_active: 1 }, maintenanceRoomIds).label).toBe(
      "Đang bảo trì"
    );
    expect(resolveRoomStatus({ id: "r-102", is_active: 1 }, maintenanceRoomIds).label).toBe(
      "Đang hoạt động"
    );
    expect(resolveRoomStatus({ id: "r-101", is_active: 0 }, maintenanceRoomIds).label).toBe(
      "Ngừng hoạt động"
    );
  });

  it("toIsoTimestamp converts datetime-local input to ISO-8601 UTC string accepted by CreateMaintenanceSchema", () => {
    const isoStart = toIsoTimestamp("2026-12-03T08:00");
    const isoEnd = toIsoTimestamp("2026-12-03T10:30");

    expect(isoStart).toMatch(ISO_DATETIME_WITH_OFFSET_REGEX);
    expect(isoEnd).toMatch(ISO_DATETIME_WITH_OFFSET_REGEX);
    expect(isoStart.endsWith("Z")).toBe(true);

    const parsed = CreateMaintenanceSchema.safeParse({
      roomId: "r-101",
      startTime: isoStart,
      endTime: isoEnd,
      reason: "Bảo trì máy lạnh",
    });
    expect(parsed.success).toBe(true);
    expect(() => toIsoTimestamp("")).toThrow();
    expect(() => toIsoTimestamp("not-a-date")).toThrow();
  });

  it("fetchAdminDashboardData loads all admin datasets in parallel without waterfalls", async () => {
    const requestedUrls: string[] = [];
    const resolvers: Array<(value: Response) => void> = [];

    const mockFetch: typeof fetch = (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      requestedUrls.push(url);
      return new Promise<Response>((resolve) => {
        resolvers.push(resolve);
      });
    };

    const promise = fetchAdminDashboardData(mockFetch);

    // All 7 requests must be dispatched synchronously via Promise.all before any resolves
    expect(requestedUrls).toEqual([
      "/api/admin/infrastructure",
      "/api/admin/maintenance",
      "/api/admin/academics",
      "/api/admin/users",
      "/api/admin/settings",
      "/api/admin/analytics",
      "/api/admin/outbox",
    ]);

    const payloads = [
      { campuses: [], buildings: [], floors: [], rooms: [] },
      { maintenance: [] },
      { semesters: [], subjects: [], classes: [], enrollments: [], sessions: [] },
      { users: [] },
      { settings: { allowReject: false, minLeadHours: 2, rankingWeights: { capacityFit: 50, sameBuilding: 30, featureMatch: 20 } } },
      { summary: { totalRequests: 0, byStatus: { PENDING: 0, NEEDS_REVISION: 0, APPROVED: 0 }, avgProcessingMinutes: 0, topRooms: [] } },
      { jobs: [] },
    ];

    resolvers.forEach((resolve, idx) => {
      resolve(
        new Response(JSON.stringify(payloads[idx]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );
    });

    const result = await promise;
    expect(result.infrastructure.rooms).toEqual([]);
    expect(result.settings.minLeadHours).toBe(2);
    expect(result.analytics.totalRequests).toBe(0);
  });
});
