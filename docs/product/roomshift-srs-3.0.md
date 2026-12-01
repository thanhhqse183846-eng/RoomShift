# Software Requirements Specification (SRS 3.0): RoomShift Smart Campus Platform

**Version:** 3.0.0  
**Date:** 2026-12-01  
**Status:** draft (chờ Institutional Sign-off cho các Open Questions)

---

## 1. Product Vision, Scope & Stakeholders

### Vision
Xây dựng **RoomShift 3.0** — nền tảng quản lý điều phối phòng học thông minh (Smart Campus Management Platform) chuẩn doanh nghiệp cho trường đại học, tách biệt hoàn toàn Frontend (`RoomShift-FE`) và Backend (`RoomShift-BE`), đảm bảo toàn vẹn dữ liệu đồng thời trên PostgreSQL, thông báo realtime qua SSE + Outbox, và trải nghiệm Tech-forward Bento Grid cho 4 vai trò.

### Stakeholders
- **Giảng viên (`LECTURER`):** Người gửi/bổ sung/theo dõi yêu cầu đổi phòng.
- **Điều phối viên (`COORDINATOR`):** Người tra cứu, xếp hạng phòng phù hợp và duyệt/phản hồi yêu cầu.
- **Sinh viên (`STUDENT`):** Người xem lịch học hiện hành, nhận thông báo realtime và xem chỉ đường.
- **Quản trị viên (`ADMIN`):** Người quản trị cơ sở, tòa nhà, phòng, thiết bị, học kỳ, lớp, import CSV, giám sát Outbox, Audit Logs và Analytics.

### Scope & Non-Scope
- **In-Scope (3.0):** Toàn bộ tính năng MVP/2.0 + Quản trị học vụ (`Semester`, `Subject`, `Building`, `Floor`, `RoomMaintenance`), CSV/Excel Import với Preview & Validation, Realtime SSE Notifications, Exponential Backoff Outbox + SMTP config, Database-backed Analytics, Security Hardening (Rate Limit, Refresh/Revocation, Security Headers), CI/CD & Docker Compose.
- **Out-of-Scope:** Xếp thời khóa biểu tự động toàn trường, định vị trong nhà real-time (BLE/Wi-Fi), thanh toán, tích hợp ERP trường chưa có API chuẩn.

---

## 2. Role Permission Matrix

| Capability | LECTURER | COORDINATOR | STUDENT | ADMIN |
|---|---|---|---|---|
| Xem lịch dạy / học của bản thân | ✅ (own) | ❌ | ✅ (enrolled) | ✅ (all) |
| Tạo / Bổ sung yêu cầu đổi phòng | ✅ (own) | ❌ | ❌ | ❌ |
| Tra cứu phòng trống & Xếp hạng phòng | ❌ | ✅ | ❌ | ✅ |
| Duyệt / Yêu cầu bổ sung / Từ chối (nếu duyệt) | ❌ | ✅ | ❌ | ❌ |
| Nhận thông báo realtime & Đánh dấu đã đọc | ✅ | ✅ | ✅ | ✅ |
| Quản lý Campus/Building/Floor/Room/Maintenance | ❌ | Read | ❌ | ✅ (CRUD) |
| Import CSV (Preview + Commit) & Export Report | ❌ | Export | ❌ | ✅ |
| Xem Audit Logs, System Health & Outbox Retry | ❌ | ❌ | ❌ | ✅ |

---

## 3. Architecture & Behavioral Diagrams

### System Context Diagram
```mermaid
flowchart LR
    U[Lecturer / Coordinator / Student / Admin] -->|HTTPS / Browser| FE[RoomShift-FE: React + Vite]
    FE -->|REST API + JWT + SSE| BE[RoomShift-BE: Spring Boot 4 + Security]
    BE -->|JPA + Flyway + PESSIMISTIC_WRITE| PG[(PostgreSQL 16)]
    BE -->|Outbox Worker| SMTP[SMTP Server - Optional]
```

### Entity Relationship Diagram (Core 3.0)
```mermaid
erDiagram
    CAMPUS ||--o{ BUILDING : has
    BUILDING ||--o{ FLOOR : has
    FLOOR ||--o{ ROOM : contains
    ROOM ||--o{ ROOM_FEATURE : has
    ROOM ||--o{ ROOM_MAINTENANCE : scheduled
    SEMESTER ||--o{ CLASS : runs
    SUBJECT ||--o{ CLASS : defines
    CLASS ||--o{ ENROLLMENT : enrolls
    USER ||--o{ ENROLLMENT : attends
    CLASS ||--o{ SESSION : schedules
    ROOM ||--o{ SESSION : hosts
    SESSION ||--o{ CHANGE_REQUEST : triggers
    CHANGE_REQUEST ||--o{ REQUEST_EVENT : logs
    CHANGE_REQUEST ||--o| ROOM_CHANGE : produces
    ROOM_CHANGE ||--o| OUTBOX : enqueues
    ROOM_CHANGE ||--o{ NOTIFICATION : sends
```

### Critical Concurrency Approval Sequence
```mermaid
sequenceDiagram
    participant C1 as Coordinator 1
    participant C2 as Coordinator 2
    participant BE as RoomShiftService
    participant DB as PostgreSQL
    C1->>BE: POST /approve (room R201)
    C2->>BE: POST /approve (room R201)
    BE->>DB: SELECT ... FOR UPDATE (room R201)
    Note over DB: C1 acquires row lock; C2 waits
    DB-->>BE: Check overlap -> Free
    BE->>DB: Update Session + Insert RoomChange + Outbox + AuditLog
    DB-->>C1: 200 OK (APPROVED)
    Note over DB: Lock released; C2 checks overlap -> Conflict!
    DB-->>C2: 409 Conflict (ROOM_CONFLICT)
```

---

## 4. Prioritized Requirements & Traceability Matrix

| ID | Priority | Requirement | User Story / Module | Verification Method |
|---|---|---|---|---|
| **FR-01** | **P0** | Auth JWT + BCrypt + Refresh/Logout + Rate Limiting + No Demo in Prod | Security & Auth | Spring Security Test + JUnit |
| **FR-02** | **P0** | Academic Hierarchy (`Campus` → `Building` → `Floor` → `Room` + `Semester`/`Subject`) | Phase 4 Backend | Flyway Migration + API Test |
| **FR-03** | **P0** | Lecturer Workspace (KPI Bento, Calendar Day/Week/Month, Create/Revise Request) | Phase 5 FE+BE | Vitest + API Test + E2E |
| **FR-04** | **P0** | Coordinator Operations (Filter, Deterministic Room Ranking, Concurrent Approval) | Phase 6 FE+BE | 2-thread Concurrency Test (PostgreSQL) |
| **FR-05** | **P0** | Student Portal (Upcoming Hero, Schedules, Map SVG / Fallback, Alerts) | Phase 7 FE+BE | Ownership Test + E2E |
| **FR-06** | **P0** | Transactional Outbox + SSE Realtime Push + Exponential Backoff + Retry | Phase 9 FE+BE | Outbox Failure/Retry Test |
| **FR-07** | **P1** | Admin Control Center (14 modules + CSV Import Preview/Validation/Commit) | Phase 8 FE+BE | CSV Validation Test + RBAC |
| **FR-08** | **P1** | Database-backed Analytics & CSV Report Export | Phase 10 FE+BE | SQL Aggregation Test |
| **NFR-01** | **P0** | Responsive 375px–1920px, Brand Palette `#14213D`/`#315CF5`, Geist + Be Vietnam Pro | Phase 3 & 14 | Browser QA across 6 viewports |

---

## 5. Risks & Open Questions (Institutional Validation Required)
1. **Cancellation Policy:** Giảng viên có được tự hủy yêu cầu khi đang `PENDING` không? *(Default: chỉ cho phép thu hồi khi `PENDING`/`NEEDS_REVISION`, không hủy sau `APPROVED`.)*
2. **Rejection Policy:** Điều phối viên có được từ chối (`REJECTED`) thay vì chỉ `NEEDS_REVISION` không? *(Default: giữ 3 trạng thái MVP + hỗ trợ `REJECTED` qua feature flag/chính sách trường.)*
3. **Room Ranking Weights:** Trọng số ưu tiên phòng dư sức chứa ít nhất (best-fit) vs cùng tòa nhà? *(Default: Mandatory eligibility tách biệt hoàn toàn với deterministic best-fit score.)*
4. **Campus Scoping:** Điều phối viên phụ trách 1 cơ sở hay toàn trường? *(Default: toàn trường trong 3.0, hỗ trợ scope theo campus khi trường cấu hình.)*
