# Hướng dẫn Deploy RoomShift lên Vercel

## Deployment đã xác minh — 2026-12-04

- Production: https://roomshift-blond.vercel.app
- Project: https://vercel.com/thanhhqse183846-eng/roomshift
- Deployment hiện tại: `dpl_4GFgt6mrUWx6r3HSqdPirpGfrvuy`, trạng thái READY; code đã kiểm thử `0e62e31`, hợp nhất trong PR #51.
- Biến `ROOMSHIFT_SESSION_SECRET` được tạo ngẫu nhiên và lưu dạng Sensitive cho Production; không ghi giá trị vào repo.
- Smoke test production: trang chủ HTTP 200; đăng nhập Lecturer/Coordinator/Student/Admin và API theo vai trò đều HTTP 200; API chưa đăng nhập trả 401; cấu hình hạn gửi là 12 giờ.
- Git Integration chưa kết nối được quyền repository. Hiện cần deploy bằng CLI; push GitHub chưa tự deploy.
- Production dùng Turso SQLite dùng chung, gói Starter $0/tháng, schema v1. Các Vercel Function cùng đọc/ghi một database bền vững; không dùng SQLite `/tmp` nữa. Thiếu cấu hình Turso sẽ báo lỗi thay vì tự tạo dữ liệu rỗng.
- Nghiệm thu: 98/98 tests và 3/3 Chromium trong CI; cùng 3 luồng Chromium đã đạt trên production. [Bằng chứng](qa/school-acceptance-2026-12-04.md).
- `.vercelignore` loại repo FE/BE lồng nhau, tooling, dữ liệu cục bộ và các tệp môi trường khỏi upload.

Repo đã được cấu hình sẵn để **bất kỳ thành viên nào** trong nhóm cũng có thể import và deploy trực tiếp lên tài khoản **Vercel** (kể cả gói **Hobby / Free**) mà không cần cấu hình phức tạp.

## Những gì đã được cấu hình sẵn trong repo

1. **[`vercel.json`](../vercel.json)**: Khai báo chuẩn `framework: "nextjs"`, `installCommand: "npm ci"`, `buildCommand: "npm run build"`, region `sin1` (Singapore — gần Việt Nam nhất).
2. **[`package.json`](../package.json)**: Ghim `"engines": { "node": "24.x" }` để Vercel dùng đúng Node.js 24 (hỗ trợ sẵn `node:sqlite`).
3. **[`src/lib/db.ts`](../src/lib/db.ts)**: Vercel dùng `TURSO_DATABASE_URL`/`TURSO_AUTH_TOKEN` qua worker libSQL HTTP. Local development vẫn dùng SQLite cục bộ. Schema và dữ liệu mẫu trên Turso chỉ được khởi tạo rõ ràng một lần; runtime không seed lại.
4. **[`.env.example`](../.env.example)**: Danh sách biến môi trường mẫu.
5. **[`.gitignore`](../.gitignore)**: Đã ignore `.vercel/` để không đẩy nhầm thông tin project cá nhân lên Git.
6. **[`.github/workflows/vercel-deploy.yml`](../.github/workflows/vercel-deploy.yml)**: Workflow deploy thủ công bằng Vercel CLI (tùy chọn, không làm đỏ CI khi chưa điền secret).

---

## Cách 1: Deploy nhanh qua Vercel Dashboard (Khuyên dùng — 2 phút)

1. Đăng nhập tài khoản Vercel còn slot trống tại https://vercel.com/new.
2. Chọn **Import Git Repository** → chọn repo **`thanhhqse183846-eng/RoomShift`** (hoặc bấm trực tiếp link):
   - https://vercel.com/new/import?s=https://github.com/thanhhqse183846-eng/RoomShift
3. Kiểm tra **Framework Preset**: Vercel tự nhận **Next.js** + Node.js **24.x** từ `package.json`.
4. Kết nối Turso qua Marketplace trên gói Starter miễn phí và khởi tạo schema theo mục bên dưới. Trong **Environment Variables**, cần đủ:
   - `ROOMSHIFT_SESSION_SECRET` = một chuỗi ngẫu nhiên dài ít nhất 32 ký tự (ví dụ tạo bằng `openssl rand -base64 32`).
   - `TURSO_DATABASE_URL` và `TURSO_AUTH_TOKEN` do tích hợp Turso cung cấp.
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

## Database dùng chung và khởi tạo schema

Không dùng `/tmp` để lưu dữ liệu chung trên Vercel: mỗi function có thể thấy một file khác nhau. Quyết định và giới hạn được ghi trong [ADR-003](architecture/adr-003-shared-sqlite-vercel.md).

Resource hiện có là `roomshift-shared`, Turso Starter ($0/tháng, không dùng plan overage), region `hnd1`. Không tạo thêm resource khi redeploy. Các biến production đã được cấu hình trên Vercel.

Chỉ khi cấp phát database trống mới, pull biến môi trường vào tệp bị gitignore và chạy bootstrap:

```bash
vercel env pull .env.turso.local --environment production
node --env-file=.env.turso.local node_modules/vite-node/vite-node.mjs scripts/bootstrap-shared-db.ts
```

Bootstrap tạo schema/dữ liệu mẫu trong một transaction; nếu schema v1 đã tồn tại thì giữ nguyên dữ liệu, và từ chối schema lạ. Không chạy lại seed hay reset lịch khi deploy. Những thay đổi schema tiếp theo phải có migration có version. Token và session secret không được commit hoặc ghi vào báo cáo.

---

## Tài khoản Demo sẵn có sau khi Deploy

| Vai trò | Email | Mật khẩu |
|---|---|---|
| Giảng viên (Lecturer) | `lecturer1@roomshift.edu.vn` | `RoomShift@2026` |
| Điều phối viên (Coordinator) | `coordinator1@roomshift.edu.vn` / `coordinator2@roomshift.edu.vn` | `RoomShift@2026` |
| Sinh viên (Student) | `student1@roomshift.edu.vn` | `RoomShift@2026` |
| Quản trị viên (Admin) | `admin1@roomshift.edu.vn` | `RoomShift@2026` |
