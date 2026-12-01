# Data Migration & Rollback Plan (MVP SQLite → RoomShift 2.0 PostgreSQL)

**Date:** 2026-12-01  

## 1. Migration Strategy (Flyway)
- **V1__init_schema.sql:** Tạo toàn bộ 13 bảng cốt lõi từ MVP (`users`, `campuses`, `rooms`, `room_features`, `classes`, `enrollments`, `sessions`, `change_requests`, `request_events`, `room_changes`, `notifications`, `outbox`, `map_assets`) cộng thêm `audit_logs` và mở rộng `users.role` hỗ trợ `ADMIN`.
  - Sử dụng `TIMESTAMPTZ` cho toàn bộ timestamp (`start_time`, `end_time`, `created_at`, `applied_at`, `read_at`).
  - Bổ sung `CHECK (end_time > start_time)` trên `sessions` và `UNIQUE (room_change_id, user_id)` trên `notifications`.
  - Bổ sung partial unique index `uq_open_request_per_session` trên `change_requests(session_id) WHERE status IN ('PENDING', 'NEEDS_REVISION')` để bảo vệ ở tầng database.
- **V2__seed_demo_data.sql:** Seed dữ liệu mẫu chuẩn trường đại học (2 cơ sở, phòng, thiết bị, lớp học, lịch học, map assets, tài khoản mẫu với BCrypt hash).

## 2. MVP Data Export / Import (Nếu có dữ liệu thật từ MVP)
1. Đặt MVP ở chế độ read-only.
2. Export CSV/JSON từ SQLite theo thứ tự topological (`campuses` → `users` → `rooms` → `classes` → `enrollments` → `sessions` → `change_requests` → `room_changes` → `notifications` → `outbox` → `map_assets`).
3. Re-hash mật khẩu người dùng hoặc yêu cầu reset mật khẩu khi đăng nhập lần đầu (vì MVP dùng SHA-256).
4. Đối chiếu row count & checksum trước khi mở traffic.

## 3. Rollback Plan
- **Repo preservation:** Repository MVP (`thanhhqse183846-eng/RoomShift`) được giữ nguyên hoàn toàn trên `main`.
- **Database rollback:** Nếu lỗi xảy ra trong quá trình cutover, chuyển DNS/reverse-proxy về lại MVP, giữ nguyên snapshot PostgreSQL trước migration để điều tra.
- **Flyway:** Không sửa file migration đã áp dụng; mọi chỉnh sửa schema tiếp theo đi qua `V3__...sql`.
