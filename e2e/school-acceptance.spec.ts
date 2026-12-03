import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";

async function actor(browser: Browser, email: string) {
  const context = await browser.newContext({ baseURL: process.env.ROOMSHIFT_E2E_BASE_URL ?? "http://localhost:3100" });
  const response = await context.request.post("/api/auth/login", { data: { email, password: "RoomShift@2026" } });
  expect(response.status()).toBe(200);
  const page = await context.newPage();
  return { context, page };
}
async function data(context: BrowserContext, url: string) {
  const response = await context.request.get(url); expect(response.ok()).toBeTruthy(); return response.json();
}
async function shot(page: Page, name: string) { await page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: true }); }

test("late pending response cannot replace the approved queue", async ({ browser }) => {
  const lecturer = await actor(browser, "lecturer1@roomshift.edu.vn");
  const coord = await actor(browser, "coordinator1@roomshift.edu.vn");
  const post = async (sessionId: string, reason: string) => {
    const response = await lecturer.context.request.post("/api/lecturer/requests", { data: { sessionId, reason, studentCount: 30, requiredFeatures: [] } });
    expect(response.status()).toBe(201); return (await response.json()).request;
  };
  const approved = await post("ses-1", "QA approved queue sentinel");
  const rooms = (await data(coord.context, `/api/coordinator/requests/${approved.id}/rooms`)).rooms;
  expect((await coord.context.request.post(`/api/coordinator/requests/${approved.id}/approve`, { data: { targetRoomId: rooms[0].id } })).ok()).toBeTruthy();
  await post("ses-3", "QA pending queue sentinel");
  await coord.page.goto("/");
  await expect(coord.page.getByText("QA approved queue sentinel", { exact: true })).toBeVisible();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let arrived!: () => void;
  const arrival = new Promise<void>((resolve) => { arrived = resolve; });
  const pendingResponse = coord.page.waitForResponse((r) => new URL(r.url()).searchParams.get("status") === "PENDING");
  await coord.page.route("**/api/coordinator/requests?**", async (route) => {
    const response = await route.fetch();
    if (new URL(route.request().url()).searchParams.get("status") === "PENDING") { arrived(); await gate; }
    await route.fulfill({ response });
  });
  await coord.page.getByRole("button", { name: /Chờ xử lý/ }).first().click();
  await arrival;
  await coord.page.getByRole("button", { name: /Đã duyệt/ }).first().click();
  await expect(coord.page.getByText("QA approved queue sentinel", { exact: true })).toBeVisible();
  release();
  await pendingResponse;
  await coord.page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await expect(coord.page.getByText("QA approved queue sentinel", { exact: true })).toBeVisible();
  await expect(coord.page.getByText("QA pending queue sentinel", { exact: true })).toBeHidden();
  await shot(coord.page, "queue-filter-order");
  await lecturer.context.close(); await coord.context.close();
});

test("lecturer submission → approval → schedule and inbox survive reload across roles", async ({ browser }) => {
  const lecturer = await actor(browser, "lecturer1@roomshift.edu.vn");
  const coord = await actor(browser, "coordinator1@roomshift.edu.vn");
  const student = await actor(browser, "student1@roomshift.edu.vn");
  await lecturer.page.goto("/");
  const sessions = (await data(lecturer.context, "/api/lecturer/sessions")).sessions;
  const session = sessions.find((s: { id: string }) => s.id === "ses-5");
  await lecturer.page.locator("article").filter({ hasText: session.class_name }).getByRole("button", { name: "Gửi yêu cầu đổi phòng", exact: true }).click();
  await lecturer.page.locator("#req-reason").fill("QA school acceptance real browser");
  await lecturer.page.locator("#req-count").fill("30");
  const submitted = lecturer.page.waitForResponse((r) => r.url().endsWith("/api/lecturer/requests") && r.request().method() === "POST");
  await lecturer.page.getByRole("button", { name: "Gửi yêu cầu", exact: true }).click();
  const response = await submitted; expect(response.status()).toBe(201);
  const req = (await response.json()).request;
  await shot(lecturer.page, "lecturer-submitted");
  await coord.page.goto("/");
  await coord.page.locator("#flt-search").fill("QA school acceptance real browser");
  await coord.page.getByRole("button", { name: "Tra phòng & Duyệt", exact: true }).click();
  await coord.page.getByRole("button", { name: "Nhận xử lý", exact: true }).click();
  const rooms = (await data(coord.context, `/api/coordinator/requests/${req.id}/rooms`)).rooms;
  expect(rooms.length).toBeGreaterThan(0);
  await coord.page.getByRole("button").filter({ has: coord.page.getByText(rooms[0].code, { exact: true }) }).click();
  await shot(coord.page, "coordinator-selected-room");
  const approval = coord.page.waitForResponse((r) => r.url().endsWith(`/requests/${req.id}/approve`));
  await coord.page.getByRole("button", { name: "Xác nhận duyệt đổi phòng", exact: true }).click();
  expect((await approval).status()).toBe(200);
  await coord.page.reload(); await shot(coord.page, "coordinator-approved");
  for (let i = 0; i < 3; i++) {
    const current = (await data(lecturer.context, "/api/lecturer/sessions")).sessions.find((s: { id: string }) => s.id === session.id);
    expect(current.room_id).toBe(rooms[0].id);
    const schedule = (await data(student.context, "/api/student/sessions")).sessions.find((s: { id: string }) => s.id === session.id);
    expect(schedule.current_room_code).toBe(rooms[0].code);
  }
  const notices = (await data(lecturer.context, "/api/notifications")).notifications;
  expect(notices.filter((n: { request_id: string; event_type: string }) => n.request_id === req.id && n.event_type === "REQUEST_APPROVED")).toHaveLength(1);
  await student.page.goto("/");
  await student.page.getByRole("button", { name: /Thông báo đổi phòng/ }).first().click();
  await expect(student.page.getByText(rooms[0].code, { exact: false }).first()).toBeVisible();
  await shot(student.page, "student-inbox");
  await lecturer.page.reload(); await shot(lecturer.page, "lecturer-reloaded-schedule");
  await lecturer.context.close(); await coord.context.close(); await student.context.close();
});

test("rejection preserves schedule; ownership and repeated processing are enforced", async ({ browser }) => {
  const lecturer = await actor(browser, "lecturer1@roomshift.edu.vn");
  const other = await actor(browser, "lecturer2@roomshift.edu.vn");
  const coord = await actor(browser, "coordinator1@roomshift.edu.vn");
  const coord2 = await actor(browser, "coordinator2@roomshift.edu.vn");
  const student = await actor(browser, "student1@roomshift.edu.vn");
  const before = (await data(lecturer.context, "/api/lecturer/sessions")).sessions.find((s: {id: string}) => s.id === "ses-7");
  const inboxBefore = (await data(student.context, "/api/student/notifications")).notifications;
  const response = await lecturer.context.request.post("/api/lecturer/requests", { data: { sessionId: "ses-7", reason: "QA school rejection sentinel", studentCount: 30, requiredFeatures: [] } });
  expect(response.status()).toBe(201);
  const req = (await response.json()).request;
  expect((await other.context.request.get(`/api/lecturer/requests/${req.id}`)).status()).toBe(403);
  expect((await student.context.request.post(`/api/coordinator/requests/${req.id}/approve`, { data: { targetRoomId: "r-101" } })).status()).toBe(403);
  await coord.page.goto("/");
  await coord.page.locator("#flt-search").fill("QA school rejection sentinel");
  await coord.page.getByRole("button", { name: "Tra phòng & Duyệt", exact: true }).click();
  await coord.page.getByRole("button", { name: "Nhận xử lý", exact: true }).click();
  expect((await coord2.context.request.post(`/api/coordinator/requests/${req.id}/claim`)).status()).toBe(409);
  await coord.page.getByRole("button", { name: "Từ chối yêu cầu", exact: true }).click();
  await coord.page.locator("#coord-reject-reason").fill("QA: yêu cầu không còn phù hợp kế hoạch học");
  const rejection = coord.page.waitForResponse((r) => r.url().endsWith(`/requests/${req.id}/reject`));
  await coord.page.getByRole("button", { name: "Xác nhận từ chối", exact: true }).click();
  expect((await rejection).status()).toBe(200);
  expect((await coord.context.request.post(`/api/coordinator/requests/${req.id}/reject`, { data: { reason: "QA repeat rejection" } })).status()).toBe(409);
  await coord.page.reload();
  await shot(coord.page, "rejection-reloaded");
  const after = (await data(lecturer.context, "/api/lecturer/sessions")).sessions.find((s: {id: string}) => s.id === before.id);
  expect(after.room_id).toBe(before.room_id);
  expect((await data(student.context, "/api/student/notifications")).notifications).toHaveLength(inboxBefore.length);
  const notices = (await data(lecturer.context, "/api/notifications")).notifications;
  expect(notices.filter((n: {request_id: string; event_type: string}) => n.request_id === req.id && n.event_type === "REQUEST_REJECTED")).toHaveLength(1);
  for (const role of [lecturer, other, coord, coord2, student]) await role.context.close();
});
