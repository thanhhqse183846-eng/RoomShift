# ADR-001: Tách kiến trúc RoomShift 2.0 thành Frontend & Backend độc lập

**Date:** 2026-12-01  
**Status:** Accepted  
**Context:** Audit MVP (`docs/audit/mvp-audit.md`) chỉ ra SQLite single-node lock, SHA-256 password hash, thiếu Flyway migrations, thiếu background outbox worker và thiếu Admin/Audit Logging.

## Decision
Tách RoomShift 2.0 thành **2 Git repositories độc lập**:
1. **`RoomShift-BE`** (Java 21, Spring Boot 3.4, Spring Security + JWT/BCrypt, Spring Data JPA, PostgreSQL 16, Flyway, OpenAPI/Swagger, Modular Monolith, JUnit 5 + Testcontainers).
2. **`RoomShift-FE`** (React 19, TypeScript strict, Vite, Tailwind CSS + shadcn/ui, TanStack Query, React Hook Form + Zod, Motion, Feature-based architecture).

## Consequences
- **Positive:** Tách biệt chu kỳ release & CI/CD; PostgreSQL + `PESSIMISTIC_WRITE` hỗ trợ multi-instance an toàn; Flyway kiểm soát schema versioned; OpenAPI là contract chuẩn giữa FE và BE.
- **Negative:** Tăng chi phí vận hành CORS/API contract và cần Docker Compose để chạy full-stack local.
- **Preserved MVP Rules:** Giữ nguyên toàn bộ Business Rules (3 trạng thái `PENDING | NEEDS_REVISION | APPROVED`, điều kiện phòng cùng cơ sở/active/sức chứa/thiết bị, công thức giao giờ `existing.start < target.end AND existing.end > target.start`, 1 open request/session, Outbox không rollback lịch khi gửi lỗi).
