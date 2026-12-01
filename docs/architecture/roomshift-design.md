# Architecture Design: RoomShift

**Date:** 2026-12-01  
**Status:** accepted  
**SRS:** `docs/product/roomshift-srs.md`

---

## 1. Overview & Language Choice

RoomShift là ứng dụng web điều phối đổi phòng học cho 3 vai trò (`LECTURER`, `COORDINATOR`, `STUDENT`).

- **Component layout:** Monolith Next.js (App Router) + TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`) + Tailwind CSS + SQLite (`node:sqlite` / `better-sqlite3`).
- **Language choice:** **TypeScript** duy nhất cho cả Frontend (React/Next.js) và Backend (Next.js Route Handlers + Domain Services).
  - *Lý do:* Dự án web IO-bound chia sẻ trực tiếp `zod` schemas, DTOs và business rules giữa client và server, loại bỏ chi phí vận hành đa ngôn ngữ.
- **Boundary validation:** Mọi API request/response và form input đều được parse bằng **Zod** (không dùng type assertion `as` cho dữ liệu bên ngoài).

---

## 2. Database Schema (13 Entities)

Sử dụng SQLite với `WAL` mode và `PRAGMA foreign_keys = ON`. Giao dịch duyệt đổi phòng sử dụng `BEGIN IMMEDIATE` để đảm bảo **serializable write lock**, ngăn chặn race condition khi 2 điều phối viên duyệt đồng thời.

1. `users` (`id`, `name`, `email`, `password_hash`, `role`: `LECTURER | COORDINATOR | STUDENT`)
2. `campuses` (`id`, `name`, `address`)
3. `rooms` (`id`, `code`, `campus_id`, `building`, `floor`, `capacity`, `is_active`)
4. `room_features` (`id`, `room_id`, `feature_code`, `feature_label`)
5. `classes` (`id`, `code`, `name`)
6. `enrollments` (`id`, `class_id`, `student_id`)
7. `sessions` (`id`, `class_id`, `lecturer_id`, `room_id`, `start_time`, `end_time`, `version`)
8. `change_requests` (`id`, `session_id`, `requester_id`, `reason`, `student_count`, `required_features_json`, `status`: `PENDING | NEEDS_REVISION | APPROVED`, `created_at`, `updated_at`, `version`)
9. `request_events` (`id`, `request_id`, `actor_id`, `action`, `comment`, `created_at`)
10. `room_changes` (`id`, `request_id` UNIQUE, `session_id`, `old_room_id`, `new_room_id`, `approved_by`, `applied_at`, `start_time`, `end_time`)
11. `notifications` (`id`, `room_change_id`, `user_id`, `title`, `message`, `created_at`, `read_at`, UNIQUE(`room_change_id`, `user_id`))
12. `outbox` (`id`, `room_change_id` UNIQUE, `status`: `PENDING | SENT | FAILED`, `attempts`, `next_retry_at`, `last_error`, `created_at`)
13. `map_assets` (`id`, `campus_id`, `building`, `floor`, `svg_or_image_url`, `directions_text`)

---

## 3. Core Contracts & Data Flow

### Authentication & RBAC
- `POST /api/auth/login` — xác thực email/password, cấp HMAC-SHA256 signed `HttpOnly` cookie.
- `POST /api/auth/logout` — xóa session cookie.
- `GET /api/auth/me` — trả về user hiện tại hoặc `401`.
- Mọi endpoint `/api/lecturer/*`, `/api/coordinator/*`, `/api/student/*` kiểm tra role và ownership ở server; trả `401` (chưa đăng nhập) hoặc `403` (sai vai trò / không sở hữu buổi học hoặc lớp).

### Concurrency-Safe Approval (`POST /api/coordinator/requests/[id]/approve`)
1. Mở SQLite transaction `BEGIN IMMEDIATE`.
2. Kiểm tra `change_requests.status === 'PENDING'` (nếu đã `APPROVED`, trả về kết quả idempotent hoặc `409` nếu là thao tác khác).
3. Kiểm tra lại phòng đích: `is_active = 1`, `campus_id === session.campus_id`, `room_id !== session.room_id`, `capacity >= request.student_count`, đủ `required_features`.
4. Kiểm tra trùng lịch trên `sessions`: `start_time < target.end_time AND end_time > target.start_time` với `id != session.id`. Nếu trùng → `ROLLBACK` + trả `409 Conflict`.
5. Trong cùng transaction:
   - `UPDATE sessions SET room_id = ?, version = version + 1`
   - `INSERT INTO room_changes (...)`
   - `UPDATE change_requests SET status = 'APPROVED', version = version + 1`
   - `INSERT INTO request_events (...)`
   - `INSERT INTO outbox (room_change_id, status='PENDING', ...)`
6. `COMMIT`, sau đó gọi `processOutbox()` bất đồng bộ/ngay lập tức để tạo `notifications` cho đúng danh sách `enrollments` của `session.class_id`. Nếu gửi lỗi, `outbox` tăng `attempts` và đặt `next_retry_at` mà **không** hoàn tác lịch đã duyệt.

---

## 4. Test Strategy (TDD)

- **Unit & Integration Tests (Vitest):**
  - `rbac.test.ts`: Kiểm tra từ chối 401/403 khi gọi API sai vai trò hoặc trái ownership.
  - `lecturer-requests.test.ts`: Validation sĩ số dương, chống tạo trùng request đang mở, luồng `NEEDS_REVISION` -> `PENDING`, khóa sửa khi `APPROVED`.
  - `coordinator-approval.test.ts`: Điều kiện lọc phòng (39 vs 40 chỗ, nối tiếp giờ không trùng), **concurrent approval race condition** (2 request song song vào cùng phòng -> tối đa 1 thành công, 1 trả `409`), idempotency, rollback khi lỗi.
  - `outbox-student.test.ts`: Thông báo gửi đúng lớp, không gửi lớp khác, retry không trùng lặp, hiển thị `MapAsset` và fallback địa chỉ nội bộ.
- **Typecheck & Build Gate (CI):**
  - `npx tsc --noEmit`
  - `npx vitest run`
  - `npm run build`
