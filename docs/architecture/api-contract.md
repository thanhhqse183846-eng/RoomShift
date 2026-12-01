# RoomShift 2.0 API Contract (OpenAPI Summary)

**Base URL:** `/api/v1` (OpenAPI UI tại `/swagger-ui.html`, spec tại `/v3/api-docs`)

## Auth & Identity
- `POST /api/v1/auth/login` — Email + Password → `{ accessToken, user: { id, name, email, role } }`
- `GET /api/v1/auth/me` — Thông tin user đang đăng nhập (Bearer JWT)

## Lecturer (`ROLE_LECTURER`)
- `GET /api/v1/lecturer/sessions` — Danh sách buổi học được phân công
- `GET /api/v1/lecturer/requests` — Danh sách yêu cầu đã gửi
- `GET /api/v1/lecturer/requests/{id}` — Chi tiết yêu cầu & lịch sử `RequestEvent`
- `POST /api/v1/lecturer/requests` — Tạo yêu cầu `PENDING` (chặn trùng open request, chặn buổi đã bắt đầu)
- `PATCH /api/v1/lecturer/requests/{id}` — Bổ sung thông tin (`NEEDS_REVISION` → `PENDING`)

## Coordinator (`ROLE_COORDINATOR`)
- `GET /api/v1/coordinator/requests?date=&campusId=&status=` — Lọc danh sách yêu cầu
- `GET /api/v1/coordinator/requests/{id}/eligible-rooms` — Tra phòng trống phù hợp
- `POST /api/v1/coordinator/requests/{id}/approve` — Duyệt đổi phòng (`PESSIMISTIC_WRITE` lock trên target room + session, `409 Conflict` nếu trùng)
- `POST /api/v1/coordinator/requests/{id}/revision` — Yêu cầu bổ sung (`NEEDS_REVISION`)

## Student (`ROLE_STUDENT`)
- `GET /api/v1/student/sessions` — Lịch học hiện hành của các lớp đã đăng ký
- `GET /api/v1/student/sessions/{id}` — Chi tiết buổi học, lịch sử đổi phòng & `MapAsset` / fallback
- `GET /api/v1/student/notifications` — Thông báo đổi phòng của lớp mình
- `PATCH /api/v1/student/notifications/{id}/read` — Đánh dấu đã đọc

## Admin (`ROLE_ADMIN`)
- `GET /api/v1/admin/overview` — Thống kê tổng quan hệ thống
- `GET /api/v1/admin/rooms` / `POST /api/v1/admin/rooms` / `PATCH /api/v1/admin/rooms/{id}/status` — Quản lý danh mục phòng & trạng thái hoạt động
- `GET /api/v1/admin/audit-logs` — Xem nhật ký kiểm toán (`AuditLog`)
- `GET /api/v1/admin/outbox` / `POST /api/v1/admin/outbox/retry` — Giám sát & kích hoạt retry Outbox
