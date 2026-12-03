# Hướng dẫn Deploy RoomShift lên Vercel

## Deployment đã xác minh — 2026-12-04

- Production: https://roomshift-blond.vercel.app
- Project: https://vercel.com/thanhhqse183846-eng/roomshift
- Deployment: `dpl_3JZ1nB7BERNMjUkvzSQS9xWMH5ro`, trạng thái READY; deploy bằng Vercel CLI từ source commit `5352322`.
- Biến `ROOMSHIFT_SESSION_SECRET` được tạo ngẫu nhiên và lưu dạng Sensitive cho Production; không ghi giá trị vào repo.
- Smoke test production: trang chủ HTTP 200; đăng nhập Lecturer/Coordinator/Student/Admin và API theo vai trò đều HTTP 200; API chưa đăng nhập trả 401; cấu hình hạn gửi là 12 giờ.
- Git Integration chưa kết nối được quyền repository. Hiện cần deploy bằng CLI; push GitHub chưa tự deploy.
- Bản này dùng SQLite tạm trong `/tmp`, dữ liệu có thể reset khi instance khởi động lại. Chưa chuyển sang database bền vững.
- `.vercelignore` loại repo FE/BE lồng nhau, tooling, dữ liệu cục bộ và các tệp môi trường khỏi upload.

Repo đã được cấu hình sẵn để **bất kỳ thành viên nào** trong nhóm cũng có thể import và deploy trực tiếp lên tài khoản **Vercel** (kể cả gói **Hobby / Free**) mà không cần cấu hình phức tạp.

## Những gì đã được cấu hình sẵn trong repo

1. **[`vercel.json`](../vercel.json)**: Khai báo chuẩn `framework: "nextjs"`, `installCommand: "npm ci"`, `buildCommand: "npm run build"`, region `sin1` (Singapore — gần Việt Nam nhất).
2. **[`package.json`](../package.json)**: Ghim `"engines": { "node": "24.x" }` để Vercel dùng đúng Node.js 24 (hỗ trợ sẵn `node:sqlite`).
3. **[`src/lib/db.ts`](../src/lib/db.ts)**: Tự động nhận diện môi trường Vercel (`process.env.VERCEL === "1"`) để lưu SQLite vào `/tmp/roomshift.db` (thay vì `./data/roomshift.db` vốn chỉ-đọc trên Serverless), tránh lỗi `EROFS: read-only file system` và tự động seed dữ liệu demo ngay khi khởi chạy.
4. **[`.env.example`](../.env.example)**: Danh sách biến môi trường mẫu.
5. **[`.gitignore`](../.gitignore)**: Đã ignore `.vercel/` để không đẩy nhầm thông tin project cá nhân lên Git.
6. **[`.github/workflows/vercel-deploy.yml`](../.github/workflows/vercel-deploy.yml)**: Workflow deploy thủ công bằng Vercel CLI (tùy chọn, không làm đỏ CI khi chưa điền secret).

---

## Cách 1: Deploy nhanh qua Vercel Dashboard (Khuyên dùng — 2 phút)

1. Đăng nhập tài khoản Vercel còn slot trống tại https://vercel.com/new.
2. Chọn **Import Git Repository** → chọn repo **`thanhhqse183846-eng/RoomShift`** (hoặc bấm trực tiếp link):
   - https://vercel.com/new/import?s=https://github.com/thanhhqse183846-eng/RoomShift
3. Kiểm tra **Framework Preset**: Vercel tự nhận **Next.js** + Node.js **24.x** từ `package.json`.
4. Mở mục **Environment Variables** và thêm biến bắt buộc:
   - `ROOMSHIFT_SESSION_SECRET` = một chuỗi ngẫu nhiên dài ít nhất 32 ký tự (ví dụ tạo bằng `openssl rand -base64 32`).
5. Nhấn **Deploy**.
6. Sau khi deploy xong (~1–2 phút), mọi lần push lên nhánh `main` sau đó sẽ tự động deploy bản Production mới, và mọi PR sẽ tự có Preview URL.

---

## Cách 2: Deploy từ máy cá nhân bằng Vercel CLI

```bash
# 1. Cài Vercel CLI (nếu chưa có)
npm i -g vercel

# 2. Đăng nhập tài khoản Vercel của bạn
vercel login

# 3. Link repo với project mới trên tài khoản của bạn (tạo file .vercel/ cục bộ, đã được gitignore)
vercel link

# 4. Thêm biến môi trường Production
vercel env add ROOMSHIFT_SESSION_SECRET production

# 5. Deploy Production
vercel --prod
```

---

## Cách 3: Deploy thủ công qua GitHub Actions (Tùy chọn)

Nếu muốn bấm chạy deploy ngay trong tab **Actions → Deploy to Vercel (Manual)**:
1. Lấy 3 giá trị:
   - `VERCEL_TOKEN`: tạo tại https://vercel.com/account/tokens
   - `VERCEL_ORG_ID` và `VERCEL_PROJECT_ID`: lấy trong file `.vercel/project.json` sau khi chạy `vercel link` ở máy local.
2. Vào **GitHub Repo → Settings → Secrets and variables → Actions** và thêm 3 secret trên.
3. Mở tab **Actions → Deploy to Vercel (Manual) → Run workflow**.

---

## Lưu ý về cơ sở dữ liệu trên Vercel

- **Chế độ Demo / Chấm bài (mặc định, không cần thêm dịch vụ ngoài):**
  - Ứng dụng tự tạo & seed SQLite tại `/tmp/roomshift.db` cho mỗi instance Vercel Function.
  - Phù hợp để demo nhanh đầy đủ 4 vai trò mà không cần cài đặt thêm database bên ngoài.
  - **Lưu ý:** `/tmp` là bộ nhớ tạm theo vòng đời Serverless instance, nên dữ liệu thay đổi trong phiên demo có thể reset lại về dữ liệu seed sau khi instance cold-start.
- **Nếu cần lưu dữ liệu bền vững cho Production thực tế:**
  - Chuyển lớp truy vấn trong `src/lib/db.ts` sang **Neon Postgres** (Vercel Marketplace), **Supabase Postgres**, hoặc **Turso (libSQL)** rồi thêm `DATABASE_URL` vào Vercel Environment Variables.

---

## Tài khoản Demo sẵn có sau khi Deploy

| Vai trò | Email | Mật khẩu |
|---|---|---|
| Giảng viên (Lecturer) | `lecturer1@roomshift.edu.vn` | `RoomShift@2026` |
| Điều phối viên (Coordinator) | `coordinator1@roomshift.edu.vn` / `coordinator2@roomshift.edu.vn` | `RoomShift@2026` |
| Sinh viên (Student) | `student1@roomshift.edu.vn` | `RoomShift@2026` |
| Quản trị viên (Admin) | `admin1@roomshift.edu.vn` | `RoomShift@2026` |
