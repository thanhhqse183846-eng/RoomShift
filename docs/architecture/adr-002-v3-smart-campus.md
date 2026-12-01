# ADR-002: RoomShift 3.0 Smart Campus Architecture & Realtime Strategy

**Date:** 2026-12-01  
**Status:** Accepted  

## 1. Realtime Delivery: Server-Sent Events (SSE) vs WebSocket
- **Decision:** Sử dụng **SSE (`SseEmitter` trên Spring Boot + `EventSource` / fetch-stream trên React)** cho thông báo realtime một chiều từ server xuống client.
- **Rationale:** Nhẹ hơn WebSocket/STOMP, đi qua HTTP/HTTPS chuẩn không cần proxy upgrade phức tạp, kết hợp hoàn hảo với bảng `Outbox` và `unreadCount`.

## 2. Deterministic Room Recommendation Engine
- **Decision:** Tách 2 tầng rõ ràng:
  1. **Mandatory Eligibility (Hard Filter):** Cùng `campus_id`, khác `current_room_id`, `is_active = true`, không có lịch `room_maintenance` trùng giờ, `capacity >= studentCount`, có đủ `requiredFeatures`, không trùng `sessions` (`existing.start < target.end AND existing.end > target.start`).
  2. **Deterministic Ranking (Soft Score):** Ưu tiên phòng cùng `building` (+30), cùng `floor` (+10), và `best-fit capacity` (chênh lệch `capacity - studentCount` nhỏ nhất để tránh lãng phí phòng lớn).

## 3. Caching & Rate Limiting
- **Decision:** Sử dụng **in-memory token-bucket rate limiter** cho `/api/v1/auth/login` trong Modular Monolith; **chưa thêm Redis** ở giai đoạn này vì single/dual-instance deployment chưa phát sinh yêu cầu distributed cache. Sẽ kích hoạt Redis nếu triển khai horizontal cluster > 2 nodes.
