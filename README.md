# RoomShift — Hệ thống Điều phối Đổi phòng học & Thông báo

Ứng dụng web Full-Stack xây dựng bằng **Next.js 15 (App Router)**, **React 19**, **Tailwind CSS v4**, và **Node.js 24 (`node:sqlite`)**, hỗ trợ đầy đủ 4 vai trò (**Giảng viên**, **Điều phối viên**, **Sinh viên**, **Quản trị viên**) cùng hai giao diện **Obsidian Noir (Dark Mode)** và **Pure White (Light Mode)**.

---

## Deploy lên Vercel (Đã cấu hình sẵn)

Repo này đã được thiết lập sẵn (`vercel.json`, Node.js `24.x`, SQLite tự chuyển sang `/tmp/roomshift.db` trên Vercel Serverless, `.env.example`, `.github/workflows/vercel-deploy.yml`) để thành viên tiếp theo có thể import và deploy trực tiếp lên tài khoản Vercel của mình trong 2 phút:

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/import?s=https://github.com/thanhhqse183846-eng/RoomShift)

- **Hướng dẫn chi tiết từng bước (Dashboard / CLI / GitHub Actions & lưu ý Database):** xem tại [`docs/DEPLOY_VERCEL.md`](./docs/DEPLOY_VERCEL.md).
- **Biến môi trường cần cấu hình trên Vercel:** `ROOMSHIFT_SESSION_SECRET` (xem [`.env.example`](./.env.example)).

---

## Chạy ở máy local

**Yêu cầu:** Node.js **24.x** (hoặc Node >= 22.5 có `node:sqlite`).

```bash
npm ci
cp .env.example .env.local
npm run dev
```

Mở http://localhost:3000.

### Kiểm thử & Build

```bash
npm run typecheck   # Kiểm tra TypeScript
npm test            # Chạy Vitest suite
npm run build       # Build Next.js production
```

---

## Tài khoản Demo

| Vai trò | Email | Mật khẩu |
|---|---|---|
| Giảng viên (`LECTURER`) | `lecturer1@roomshift.edu.vn` | `RoomShift@2026` |
| Điều phối viên (`COORDINATOR`) | `coordinator1@roomshift.edu.vn` / `coordinator2@roomshift.edu.vn` | `RoomShift@2026` |
| Sinh viên (`STUDENT`) | `student1@roomshift.edu.vn` | `RoomShift@2026` |
| Quản trị viên (`ADMIN`) | `admin1@roomshift.edu.vn` | `RoomShift@2026` |
