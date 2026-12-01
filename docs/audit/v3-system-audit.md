# RoomShift 3.0 — Phase 0 Full System Audit & Upgrade Impact Analysis

**Audit Date:** 2026-12-01  
**Repositories Audited:**
- `thanhhqse183846-eng/RoomShift` (`main` @ `f8dd0f1`)
- `thanhhqse183846-eng/RoomShift-FE` (`main` @ `44cb9ac`)
- `thanhhqse183846-eng/RoomShift-BE` (`main` @ `306f236`)

---

## 1. Evidence-Based Capability Classification

| Capability | Classification | Actual Evidence / Gap |
|---|---|---|
| **FE Build & TypeScript Strict** | **Verified** | `RoomShift-FE` CI run `46646654086` **PASS** (`tsc --noEmit`, `vitest` 2/2, `vite build`). |
| **BE CI Pipeline (`RoomShift-BE`)** | **Security/Ops Gap (Failed CI)** | `RoomShift-BE` CI run `46646662703` **FAILED** (`./mvnw: Permission denied`, exit 126) do file `mvnw` chưa có quyền thực thi (`100755`). |
| **BE Concurrency & Domain Logic** | **Implemented but unverified (on PostgreSQL)** | `RoomShiftIntegrationTest` pass 1/1 trên H2 `MODE=PostgreSQL` (2-thread concurrent approval, `PESSIMISTIC_WRITE`, 39 vs 40, adjacent session). `RoomShiftBeApplicationTests` (Testcontainers) bị skip do máy local chưa cài Docker. |
| **Authentication & RBAC** | **Partially implemented** | Có BCrypt + JWT stateless + 4 roles (`LECTURER`, `COORDINATOR`, `STUDENT`, `ADMIN`), nhưng chưa có refresh/revocation, rate limiting, security headers (CSP/HSTS), và demo credentials vẫn hiển thị mặc định trên `LoginPage.tsx`. |
| **Academic Domain Model** | **Partially implemented** | Mới có `campuses`, `rooms`, `room_features`, `classes`, `enrollments`, `sessions`; thiếu `buildings`, `floors`, `semesters`, `subjects`, `room_maintenance` và pagination/sorting chuẩn. |
| **Lecturer Workspace** | **Partially implemented** | Có tạo yêu cầu & resubmit `NEEDS_REVISION`; thiếu calendar (day/week/month), filters, session detail drawer, KPI Bento đầy đủ và cancellation policy. |
| **Coordinator Operations Center** | **Partially implemented** | Có lọc cơ bản, tra phòng trống, duyệt & yêu cầu bổ sung; thiếu room availability calendar, deterministic ranking engine tách biệt mandatory vs preference, rejection workflow, và conflict visualization. |
| **Student Smart Campus Portal** | **Partially implemented** | Có lịch học, thông báo, đánh dấu đã đọc, SVG map + fallback; thiếu upcoming class hero, day/week/month view, realtime notification delivery. |
| **Admin Control Center** | **Partially implemented** | Mới có overview KPI, toggle room status, manual outbox retry, audit log list; thiếu 14 module quản trị đầy đủ & Excel/CSV import (preview, validation, duplicate detection). |
| **Realtime & Email Notifications** | **Partially implemented** | Có `Outbox` + `@Scheduled` retry, nhưng chưa có SSE/WebSocket realtime push, chưa có exponential backoff, chưa có SMTP email channel. |
| **Analytics & Reporting** | **Missing** | Chưa có API/UI phân tích utilization rate, average processing time, request trends, campus breakdown, export CSV/report. |
| **Browser Visual Audit (BEFORE Screenshots)** | **Blocked** | `chrome_devtools` MCP không kết nối được Chrome (`DevToolsActivePort` ENOENT — Chrome remote debugging chưa bật trên máy local). |

---

## 2. Upgrade Impact Analysis (2.0 → 3.0)

1. **Non-breaking preservation:** Toàn bộ quy tắc cốt lõi MVP (3 trạng thái `PENDING | NEEDS_REVISION | APPROVED`, điều kiện phòng cùng cơ sở/active/đủ sức chứa/đủ thiết bị, công thức giao giờ `existing.start < target.end AND existing.end > target.start`, 1 open request/session, Outbox không rollback lịch) được giữ nguyên.
2. **Additive Flyway Migrations (`V2__v3_academic_and_security.sql`):** Bổ sung `buildings`, `floors`, `semesters`, `subjects`, `room_maintenance`, `refresh_tokens`, `outbox.next_retry_at` backoff, và các index tối ưu truy vấn mà không xóa/làm hỏng dữ liệu `V1`.
3. **Frontend Design System Overhaul:** Tái thiết kế hoàn toàn sang hệ màu Brand Palette (`#14213D` Deep Navy, `#315CF5` Electric Blue, `#F4F6FA` Cloud, `#FFFFFF` White, `#111827` Ink), font `Geist` + `Be Vietnam Pro`, AppShell với collapsible sidebar, breadcrumbs, user menu, notification bell, Light/Dark mode và Split-screen Login (ẩn demo credentials khi `PROD`).
