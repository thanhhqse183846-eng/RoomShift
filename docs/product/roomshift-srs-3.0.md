# Software Requirements Specification (SRS 3.0): RoomShift Smart Campus Platform

**Version:** 3.0.0  
**Date:** 2026-12-02
**Status:** Baseline 3.0 + cập nhật triển khai đã kiểm chứng cho US-05–US-10; các phần còn lại theo backlog.

**Cập nhật triển khai 2026-12-03:** Người dùng yêu cầu hoàn thiện dòng 7–12 của Project (US-05–US-10) và chốt hạn gửi **12 tiếng**. Quyết định triển khai US-07 cho rút yêu cầu được ghi tại mục 5; bằng chứng được theo dõi trong [hồ sơ nghiệm thu](../qa/usecase-05-10-acceptance.md).

**Backlog bổ sung (2026-12-02):** [Phân tích usecase_2](roomshift-usecase-2-analysis.md) và [29 user story chi tiết](roomshift-usecase-2-backlog.md). Phần bổ sung đang ở trạng thái **draft**; chính sách đã xác nhận tại mục 5 vẫn có hiệu lực khi có khác biệt.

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
| Tạo / Bổ sung / Rút yêu cầu đổi phòng | ✅ (own, trạng thái hợp lệ) | ❌ | ❌ | ❌ |
| Nhận xử lý / Trả lại yêu cầu | ❌ | ✅ (claim độc quyền, tự trả lại) | ❌ | ❌ |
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

## 5. Policy Decisions (baseline 2026-12-02; cập nhật triển khai 2026-12-03)
1. **Withdrawal — cập nhật theo yêu cầu triển khai US-07:** Giảng viên được rút yêu cầu của mình khi `PENDING` hoặc `NEEDS_REVISION`, chuyển sang `CANCELLED`; giữ nguyên lịch học, ghi lịch sử và báo điều phối viên đang nhận xử lý nếu có. Chặn rút sau `APPROVED`. Quyết định triển khai này thay thế quy tắc không tự hủy của baseline trong phạm vi US-07; không được diễn giải thành sign-off mới của trường.
2. **Rejection Policy (Confirmed):** Giữ 3 trạng thái MVP (`PENDING`, `NEEDS_REVISION`, `APPROVED`) + hỗ trợ `REJECTED` theo cấu hình trường.
3. **Room Ranking Weights (Confirmed):** Tách cứng điều kiện bắt buộc (sức chứa, thiết bị, không trong lịch bảo trì), sau đó xếp hạng tất định theo **Best-fit sức chứa** rồi mới đến **cùng tòa nhà**.
4. **Campus Scoping (Confirmed):** Điều phối viên phụ trách **toàn trường** trong bản 3.0; bổ sung phân quyền theo Campus ở giai đoạn sau khi trường có nhiều cơ sở độc lập.
5. **Creation Deadline — người dùng xác nhận 12 tiếng:** Server chỉ nhận yêu cầu mới khi thời điểm bắt đầu còn ít nhất 12 tiếng; đúng mốc 12 tiếng hợp lệ. Tham số cấu hình `REQUEST_MINIMUM_LEAD_HOURS` mặc định 12; FE lấy hạn từ server qua `requestDeadline`.
6. **Claim — phạm vi US-10:** Điều phối viên nhận/trả thủ công. Khi đã có claim, chỉ chủ claim được duyệt, yêu cầu bổ sung hoặc trả lại. Chuyển trạng thái và kiểm tra chủ claim trong cùng transaction có khóa dòng yêu cầu.

---

## 6. Bổ sung từ usecase_2 — Draft, chưa thay thế chính sách mục 5

Nguồn mới gồm 7 epic, 29 story, 4 actor, 19 Must / 6 Should / 4 Could; tổng 156 SP theo từng story. Sprint 3 tính lại là 31 SP, khác tổng 33 ghi trong nguồn. SP và sprint là ước lượng đầu vào, chưa phải cam kết ngày giao hàng.

| FR baseline | Story usecase_2 liên quan |
|---|---|
| FR-01: Xác thực và phân quyền | US-01, 02, 26 |
| FR-02: Học vụ và dữ liệu phòng | US-02, 22, 23, 24 |
| FR-03: Giảng viên | US-03, 05, 06, 07, 08 |
| FR-04: Điều phối | US-09, 10, 11, 12, 13, 14, 15, 16, 17 |
| FR-05: Sinh viên | US-04, 20, 21 |
| FR-06: Thông báo | US-18, 19, 29 |
| FR-07: Quản trị | US-22, 23, 24, 25, 26, 27, 29 |
| FR-08: Báo cáo | US-28 |

Các thay đổi quan trọng: claim/trả claim, rút/hết hạn yêu cầu, thông báo cho GV/điều phối viên, đọc tất cả thông báo, quản lý tài khoản/vai trò, cấu hình và nhập Excel. Đây là yêu cầu được phân tích, không phải xác nhận đã triển khai.

- Xung đột US-07 được giải quyết cho đợt triển khai này theo mục 5.1; trạng thái `CANCELLED` được thêm bằng migration mới, không sửa checksum V1/V2.
- `NEED_INFO` là tên trong nguồn, được đối chiếu với `NEEDS_REVISION`; chưa thay đổi enum/API đang có.
- `EXPIRED` là trạng thái đề xuất của US-16; cần chốt điều kiện hết hạn và tranh chấp với thao tác duyệt.
- Nguồn chỉ seed 3 vai trò, trong khi quản trị cần 4: đề xuất bổ sung dữ liệu Admin riêng cho nghiệm thu.
- Hạn tối thiểu được chốt 12 tiếng; claim sử dụng nhận/trả thủ công theo mục 5.6. SLA tra phòng và chính sách bảo trì/import vẫn thuộc các story tương ứng.

Xem [phân tích, máy trạng thái, phụ thuộc và AC kiểm chứng](roomshift-usecase-2-analysis.md) và [backlog truy vết từng story](roomshift-usecase-2-backlog.md). Namespace `US-xx` ở phần này thuộc **usecase_2**, không đồng nhất với ID story trong SRS MVP trước đây.
