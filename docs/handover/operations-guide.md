# RoomShift 3.0 — Deployment, Operations & UAT Handover Guide

## 1. Local Development (Without Docker)
- **Backend (`RoomShift-BE`):**
  ```powershell
  cd RoomShift-BE
  .\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=dev"
  ```
- **Frontend (`RoomShift-FE`):**
  ```powershell
  cd RoomShift-FE
  npm run dev
  ```

## 2. Production / Docker Compose Deployment (`RoomShift-BE`)
1. Copy env variables: `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`, `JWT_SECRET` (>= 32 bytes), `CORS_ALLOWED_ORIGINS`.
2. Do **NOT** enable `dev` profile in production (`DevSeedRunner` & demo quick-access buttons are disabled outside `dev`/`test`).
3. Run PostgreSQL 16 + Spring Boot via `docker compose up -d`. Flyway applies `V1__init_schema.sql` and `V2__v3_smart_campus.sql` automatically.

## 3. Backup & Rollback
- Backup PostgreSQL before applying new Flyway migrations (`pg_dump`).
- Rollback application container to previous image tag if needed; never edit applied Flyway SQL files.

## 4. UAT Checklist (For University Sign-off)
- [ ] Verify Lecturer login, create request, and `NEEDS_REVISION` resubmission.
- [ ] Verify Coordinator room recommendation ranking and concurrent approval conflict (`409`).
- [ ] Verify Student receives notification for enrolled class only and views map/fallback.
- [ ] Verify Admin CSV preview/commit, room status toggle, Outbox retry, and Audit Logs.
- [ ] Verify security scan & PostgreSQL Testcontainers pass in CI/staging before Go-Live.
