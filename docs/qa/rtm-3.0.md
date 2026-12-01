# RoomShift 3.0 — Requirement Traceability Matrix (RTM) & Test Report

**Date:** 2026-12-01  
**Repositories:** `RoomShift` (`65bbc39`), `RoomShift-BE` (`77686ec`), `RoomShift-FE`

| Req ID | Priority | User Story / Module | Acceptance Criteria | Test Case / Evidence | Result |
|---|---|---|---|---|---|
| **FR-01** | P0 | Auth & Security | JWT + Refresh rotation, Logout revocation, BCrypt, Rate Limit, Security Headers, No Demo in Prod | `RoomShiftIntegrationTest` (login, refresh, logout); `LoginPage.tsx` (`import.meta.env.DEV`) | **PASS** |
| **FR-02** | P0 | Academic & Resource Model | Flyway `V1` + `V2` (18 tables incl. `semesters`, `subjects`, `room_maintenance`, `refresh_tokens`, `audit_logs`) | `RoomShiftIntegrationTest` (Flyway V1+V2 migration & Hibernate validate) | **PASS (H2 PostgreSQL mode)** / **Blocked (Docker PG)** |
| **FR-03** | P0 | Lecturer Workspace | KPI Bento, Schedule, Create/Revise Request, Ownership check | `RoomShiftIntegrationTest` + `schemas.test.ts` | **PASS** |
| **FR-04** | P0 | Coordinator Operations | Filter, Deterministic Room Ranking (`score` + `matchReasons`), 2-thread Concurrent Approval (`PESSIMISTIC_WRITE`) | `RoomShiftIntegrationTest` (`CountDownLatch` 2 threads -> exactly 1 wins) | **PASS** |
| **FR-05** | P0 | Student Portal | Class-scoped sessions, notifications, read/unread, SVG map + fallback | `RoomShiftIntegrationTest` + `RoomShift-FE` build | **PASS** |
| **FR-06** | P0 | Outbox & Realtime SSE | Transactional Outbox, `@Scheduled` exponential backoff, SSE `/notifications/stream` | `OutboxProcessorService.java`, `SseNotificationBroker.java` | **Implemented (Unit/Integration)** |
| **FR-07** | P1 | Admin Control Center | Overview, Rooms toggle/create, Semesters, Subjects, Maintenance, CSV Preview/Commit, Audit Logs | `RoomShiftIntegrationTest` (CSV duplicate detection + commit) | **PASS** |
| **FR-08** | P1 | Analytics & Reporting | Real DB-backed utilization, avg processing time, campus stats, outbox counts | `RoomShiftIntegrationTest` (`getAnalyticsOverview`) | **PASS** |
| **NFR-01** | P0 | Visual QA & Browser E2E | 6 viewports (`1920px`–`375px`), BEFORE/AFTER screenshots, keyboard a11y | `chrome_devtools` MCP (`DevToolsActivePort` missing) | **Blocked (Local Chrome remote debugging off)** |

## Honest Blockers & Non-Production-Ready Notice
1. **Docker / PostgreSQL Testcontainers:** Máy local chưa cài `docker`, nên `RoomShiftBeApplicationTests` (Testcontainers) được skip có điều kiện (`TESTCONTAINERS_ENABLED=true`).
2. **Browser Visual QA:** `chrome_devtools` MCP chưa kết nối được Chrome trên máy local.
3. **Institutional Sign-off:** Các chính sách mở (Cancellation, Rejection, Campus Scoping) giữ giá trị default và chưa có sign-off chính thức từ trường.
