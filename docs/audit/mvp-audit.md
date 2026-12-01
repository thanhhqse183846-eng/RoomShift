# RoomShift MVP — System Audit Report (Phase 0)

**Audit Date:** 2026-12-01  
**Audited Commit:** `c1f9f08` (`main`)  
**Repository:** `thanhhqse183846-eng/RoomShift`  
**GitHub Project:** Project #6 (`Backlog · RoomShift`)  
**References:** `docs/product/roomshift-srs.md`, `docs/architecture/roomshift-design.md`, `open-sdlc-skills/qa/verify.md`, `open-sdlc-skills/reviewer/pr.md`, `open-sdlc-skills/_shared/verification.md`

---

## 1. Executive Summary

RoomShift MVP đã hoàn thành luồng nghiệp vụ cốt lõi end-to-end trên kiến trúc Next.js monolith + SQLite (`node:sqlite`), với `tsc --noEmit`, 6/6 Vitest domain tests, `next build` và GitHub Actions CI (`46639181316`) đều pass.

Tuy nhiên, **Issue `Done` trên Project #6 chưa đồng nghĩa với `production-ready`**. Đối chiếu với chuẩn doanh nghiệp và `open-sdlc-skills`, hệ thống còn nhiều khoảng trống về bảo mật xác thực, database migration, background worker cho Outbox, phân tách FE/BE, kiểm thử API/E2E và môi trường triển khai container.

---

## 2. Technical & Operational Findings

| Area | Current State | Classification | Risk / Gap |
|---|---|---|---|
| **Authentication & Secrets** | HMAC-SHA256 `HttpOnly` cookie (`src/lib/auth.ts`) | **Security Risk** | Fallback secret hardcode (`"roomshift-dev-secret-change-in-prod"`), không có CSRF protection, không có server-side session revocation/refresh, không có rate limiting. |
| **Password Hashing** | SHA-256 + static salt (`src/lib/db.ts`) | **Security Risk** | Không dùng adaptive KDF (`bcrypt` / `argon2id`); mật khẩu demo hardcode trong seed & `LoginView.tsx`. |
| **RBAC & Ownership** | `requireAuth(roles)` + ownership check ở service layer | **Partially Complete** | Bảo vệ 3 vai trò MVP, nhưng thiếu vai trò `ADMIN`, chưa có campus-scoping cho Coordinator. |
| **Database & Concurrency** | SQLite `WAL` + `BEGIN IMMEDIATE` | **Technical Debt** | Chỉ an toàn trên 1 node/1 file; không hỗ trợ scale multi-instance hoặc PostgreSQL production locking. |
| **Migrations** | `CREATE TABLE IF NOT EXISTS` trong `initSchema()` | **Missing** | Không có versioned migration (Flyway/Liquibase); rủi ro mất dữ liệu hoặc lệch schema khi nâng cấp. |
| **Outbox & Retry** | `outbox` table + `processOutbox()` gọi đồng bộ sau commit | **Partially Complete** | Chưa có background scheduler/worker tự động retry các bản ghi `FAILED`. |
| **Time Window Guard** | Chưa kiểm tra `session.start_time > now` khi tạo/duyệt | **Partially Complete** | Cho phép tạo/duyệt yêu cầu cho buổi học đã diễn ra hoặc quá khứ. |
| **Testing & QA Gate** | 6 Vitest service-level tests (`tests/roomshift.test.ts`) | **Partially Complete** | Thiếu HTTP API integration tests, React component tests, và E2E Playwright tests. |
| **SDLC Verification Process** | Issues `#2`–`#9` gắn `needs-verification` nhưng đã đóng trực tiếp | **Technical Debt** | Theo `_shared/verification.md`, cần release verification ticket & E2E evidence trước khi xác nhận verified. |
| **Lint & Containerization** | `"lint": "eslint ."` chưa có config; không có Docker/Compose | **Missing** | Chưa có `Dockerfile`, `docker-compose.yml`, hay PostgreSQL local/staging setup. |

---

## 3. Acceptance Criteria Matrix (AC1 – AC11)

| AC | Requirement Summary | Implementation | Test Evidence | Status |
|---|---|---|---|---|
| **AC1** | Đăng nhập & phân quyền 3 vai trò; BE từ chối trái quyền | `src/lib/auth.ts`, API routes, `LoginView.tsx` | `roomshift.test.ts` (service RBAC) | **Partially Complete** *(Security Risk ở hashing/secret)* |
| **AC2** | GV xem lịch, gửi yêu cầu `PENDING`, chặn trùng yêu cầu mở | `LecturerDashboard.tsx`, `createChangeRequest` | `roomshift.test.ts` (happy + duplicate) | **Partially Complete** *(thiếu check buổi đã bắt đầu)* |
| **AC3** | GV theo dõi, xem phản hồi, gửi lại `NEEDS_REVISION` → `PENDING` | `LecturerDashboard.tsx`, `resubmitChangeRequest` | `roomshift.test.ts` (resubmit + lock `APPROVED`) | **Verified Complete** |
| **AC4** | ĐPV lọc yêu cầu, tra phòng trống (cơ sở, active, sức chứa, thiết bị, giờ) | `CoordinatorDashboard.tsx`, `findEligibleRooms` | `roomshift.test.ts` (39 vs 40, adjacent 09:30) | **Verified Complete** |
| **AC5** | Duyệt giao dịch chống trùng đồng thời, idempotency, rollback | `approveChangeRequest` (`BEGIN IMMEDIATE`) | `roomshift.test.ts` (`Promise.allSettled` 2 connections) | **Partially Complete** *(SQLite single-node debt)* |
| **AC6** | ĐPV yêu cầu bổ sung bắt buộc lý do → `NEEDS_REVISION` | `CoordinatorDashboard.tsx`, `requestRevision` | `roomshift.test.ts` | **Verified Complete** |
| **AC7** | Thông báo đúng lớp, không trùng, không rollback lịch khi lỗi | `processOutbox`, `notifications` UNIQUE | `roomshift.test.ts` (SE1801 vs SE1802) | **Partially Complete** *(thiếu retry worker)* |
| **AC8** | SV xem lịch hiện hành, dấu hiệu đổi phòng, không ảnh hưởng buổi khác | `StudentDashboard.tsx`, `getStudentSessions` | `roomshift.test.ts` | **Verified Complete** |
| **AC9** | SV xem sơ đồ chỉ đường hoặc fallback địa chỉ nội bộ | `StudentDashboard.tsx`, `public/maps/*.svg` | `roomshift.test.ts` (`mapAsset === null` fallback) | **Verified Complete** |
| **AC10** | Dữ liệu động từ BE API, trạng thái loading/empty/error/retry | React Dashboards (`loading`, `error`, `retry`) | Chưa có UI/E2E test tự động | **Partially Complete** |
| **AC11** | Responsive >= 375px, nhãn chữ cho trạng thái, nổi bật phòng mới | Tailwind responsive, `StatusBadge.tsx` | Chưa có Playwright/a11y audit | **Partially Complete** |

---

## 4. Audit Verdict & Modernization Scope (RoomShift 2.0)

**Verdict:** MVP đạt mức **Prototype / Demo Verified** nhưng **KHÔNG production-ready**.

Để đạt chuẩn triển khai chính thức tại trường đại học (RoomShift 2.0), cần:
1. Tách kiến trúc thành **2 repositories độc lập**: `RoomShift-FE` (React + TypeScript + Vite + Tailwind + shadcn/ui + TanStack Query + RHF + Zod + Motion) và `RoomShift-BE` (Java 21 + Spring Boot 3 + Spring Security + Spring Data JPA + PostgreSQL + Flyway + OpenAPI).
2. Nâng cấp bảo mật: `BCryptPasswordEncoder`, JWT/Session chuẩn Spring Security, CORS/CSRF rõ ràng, không hardcode secret, bổ sung `ADMIN` role & Audit Logging.
3. Nâng cấp toàn vẹn dữ liệu: PostgreSQL + Flyway migrations + Pessimistic Lock (`@Lock(PESSIMISTIC_WRITE)` / `SELECT FOR UPDATE`) hoặc Serializable transaction cho duyệt phòng đồng thời + Scheduled Outbox Retry Worker.
4. Bổ sung UI/UX Tech-forward & Bento Grid (Light/Dark theme, 4 dashboards: Lecturer, Coordinator, Student, Admin) và bộ test đầy đủ (JUnit + Testcontainers, Vitest, Playwright E2E, CI/CD độc lập).
