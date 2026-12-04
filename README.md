<div align="center">

# RoomShift — Hệ thống Điều phối Đổi phòng học & Chỉ đường Thông minh

**Xây dựng theo quy trình Vibe Coding có kỷ luật (Human-in-the-Loop SDLC) với bộ AI Skills, Google Stitch, GitHub Backlog 29 User Stories và nghiệm thu E2E trên Vercel Production.**

[![Live Production](https://img.shields.io/badge/Live%20Demo-Vercel%20Production-000000?style=for-the-badge&logo=vercel)](https://roomshift-blond.vercel.app)
[![SDLC](https://img.shields.io/badge/Process-7--Phase%20AI%20Skills%20SDLC-2563EB?style=for-the-badge)](#1-quy-trình-vibe-coding-có-kỷ-luật-7-giai-đoạn)
[![Backlog](https://img.shields.io/badge/Backlog-29%2F29%20User%20Stories-7C3AED?style=for-the-badge)](#2-phân-công-thành-viên--backlog-29-user-stories)
[![CI](https://github.com/thanhhqse183846-eng/RoomShift/actions/workflows/ci.yml/badge.svg)](https://github.com/thanhhqse183846-eng/RoomShift/actions/workflows/ci.yml)

[Quy trình 7 Phase dùng AI Skills](#1-quy-trình-vibe-coding-có-kỷ-luật-7-giai-đoạn) •
[Phân công & Backlog 29 US](#2-phân-công-thành-viên--backlog-29-user-stories) •
[Tính năng nổi bật](#3-tính-năng-nổi-bật-theo-4-vai-trò) •
[Công nghệ & Cấu trúc](#4-công-nghệ-sử-dụng--cấu-trúc-dự-án) •
[Cài đặt & Deploy](#5-cài-đặt-local-kiểm-thử--deploy-vercel)

</div>

---

[Quy trình Agent tự chủ với open-sdlc-skills](#autonomous-sdlc) •
[Bằng chứng nghiệm thu theo phiên bản](#acceptance-evidence)

## 1. Quy trình Vibe Coding có kỷ luật (7 Giai đoạn)

Thay vì "prompt đại rồi sửa chắp vá", nhóm vận hành **RoomShift** theo quy trình **Human-in-the-Loop SDLC gồm 7 giai đoạn**, kết hợp gói **[AI Skills (`skills/`)](./skills/README.md)** ([`brainstorming`](./skills/brainstorming/SKILL.md), [`ui-ux-pro-max`](./skills/ui-ux-pro-max/SKILL.md), [`writing-plans`](./skills/writing-plans/SKILL.md), [`ponytail`](./skills/ponytail/SKILL.md)) cùng các công cụ thực tế (**Google Stitch**, **GitHub CLI `gh`**, **Vitest**, **Playwright**, **Vercel**).

### 5 Nguyên tắc kỷ luật bắt buộc (Mandatory Rules)

1. **Không có Spec = Không có Code:** Tuyệt đối không viết code khi chưa chốt xong tài liệu đặc tả SRS (`docs/product/`) và bộ tiêu chí nghiệm thu (`AC-01`, `AC-02`...).
2. **File trên ổ cứng là bộ nhớ duy nhất (Single Source of Truth):** Mọi quyết định nghiệp vụ (`POLICY-01` → `POLICY-07`), kiến trúc (`ADR-001` → `ADR-003`), kế hoạch và bằng chứng QA đều lưu xuống thư mục `docs/` để giữ mạch nhất quán giữa các thành viên và các phiên chat.
3. **1 Issue / 1 Cụm US = 1 Phiên làm việc mới:** Mỗi User Story được tách thành nhánh/phiên làm việc riêng, đóng phiên sau khi test pass và commit để giữ ngữ cảnh sạch.
4. **Cấm dữ liệu giả âm thầm:** Không dùng `localStorage` hay mảng mock cứng thay thế persistence thật; mọi luồng đều chạy qua CSDL thật (**SQLite / Turso libSQL**) với transaction nguyên tử.
5. **Bằng chứng (Evidence) thay cho lời hứa:** Chỉ đánh dấu hoàn thành Issue khi có kết quả chạy kiểm thử thực tế (`tsc --noEmit`, `vitest`, `next build` và bằng chứng trình duyệt thật từ Playwright).

### Sơ đồ tổng quan vòng đời 7 Phase

```mermaid
flowchart LR
    P1["Phase 1<br/>Discovery & Spec<br/>(brainstorming)"] --> P2["Phase 2<br/>UI/UX Design<br/>(Google Stitch + ui-ux-pro-max)"]
    P2 --> P3["Phase 3<br/>Technical Planning<br/>(writing-plans + ponytail-audit)"]
    P3 --> P4["Phase 4<br/>GitHub Backlog<br/>(gh CLI + Project #6)"]
    P4 --> P5["Phase 5<br/>Execution & TDD<br/>(executing-plans + ponytail + TDD)"]
    P5 --> P6["Phase 6<br/>Verification E2E<br/>(verification + Playwright)"]
    P6 --> P7["Phase 7<br/>Review & Ship<br/>(code-review + Vercel)"]
```

### Bản đồ tổng quan 7 giai đoạn & Chốt chặn duyệt (Human-in-the-Loop Gates)

| Giai đoạn | Tên bước | Skill & Công cụ kích hoạt | Đầu ra (Artifact thực tế) | Chốt chặn (Human-in-the-Loop Gate) |
| :--- | :--- | :--- | :--- | :--- |
| **Phase 1** | **Discovery & Spec** | `brainstorming` | [`roomshift-srs.md`](./docs/product/roomshift-srs.md), [`roomshift-srs-3.0.md`](./docs/product/roomshift-srs-3.0.md), [`roomshift-usecase-2-analysis.md`](./docs/product/roomshift-usecase-2-analysis.md) | **Chưa viết code.** Trả lời từng câu hỏi nghiệp vụ & chốt Spec + AC ID. |
| **Phase 2** | **UI/UX Design** | **Google Stitch**, `ui-ux-pro-max`, `design-system`, `ui-styling` | 19 màn hình Dark/Light mode, Design Tokens (`globals.css`), 4 Portal & `FptuWayfindingMap` | Duyệt bố cục, màu sắc và 5 trạng thái UI (Default/Loading/Empty/Error/Focus) trước khi nối API. |
| **Phase 3** | **Technical Planning** | `writing-plans`, `ponytail-audit` | [`roomshift-design.md`](./docs/architecture/roomshift-design.md), `ADR-001..003`, [`api-contract.md`](./docs/architecture/api-contract.md), [`data-migration-plan.md`](./docs/architecture/data-migration-plan.md) | **Chưa code, chưa tạo Issue.** Duyệt kiến trúc, schema DB, chống trùng lịch & tái sử dụng file sẵn có. |
| **Phase 4** | **GitHub Backlog** | **GitHub CLI (`gh`)**, `scripts/sync-usecase-2.py` | [`roomshift-usecase-2-backlog.md`](./docs/product/roomshift-usecase-2-backlog.md), **29 Issues (`US-01`–`US-29`)** trên GitHub Project #6 | Duyệt bản nháp toàn bộ 29 Issues, Labels, Sprint, SP và phân công trước khi đồng bộ lên GitHub. |
| **Phase 5** | **Execution & TDD** | `executing-plans`, `ponytail`, `test-driven-development` | Mã nguồn sạch (`src/`) + **14 file test (99 unit/integration tests)** trong `tests/` | Mỗi cụm US làm trên nhánh riêng, viết test song song code, chỉ commit khi test pass. |
| **Phase 6** | **Verification E2E** | `verification-before-completion`, `systematic-debugging`, **Playwright** | [`e2e/school-acceptance.spec.ts`](./e2e/school-acceptance.spec.ts), [`school-acceptance-2026-12-04.md`](./docs/qa/school-acceptance-2026-12-04.md) & ảnh bằng chứng | Cấm báo "xong" bằng lời; truy tận gốc lỗi bằng `systematic-debugging` và đối chiếu đủ Evidence. |
| **Phase 7** | **Review & Ship** | `requesting-code-review`, `ponytail-review`, **Vercel CLI** | Bản build sạch trên [`roomshift-blond.vercel.app`](https://roomshift-blond.vercel.app), [`DEPLOY_VERCEL.md`](./docs/DEPLOY_VERCEL.md) | Rà soát code trùng lặp, kiểm tra bảo mật (`scrypt`, rate-limit, RBAC, CSV injection) & smoke test live. |

---

### Chi tiết cách dùng Skill qua từng Phase

#### Phase 1 — Discovery & Chốt Spec (`brainstorming`)
- **Cách thực hiện:** Đọc tài liệu nghiệp vụ nguồn [`usecase_2.md`](./docs/product/sources/usecase_2.md), AI hỏi từng câu hỏi trọng tâm kèm trade-off để chốt đối tượng sử dụng (4 vai trò), luồng đổi phòng, quy tắc chống trùng lịch đồng thời, thời hạn gửi tối thiểu (`12h` / cấu hình động) và chính sách `POLICY-01` → `POLICY-07`.
- **Kết quả:** Chốt bộ SRS (`roomshift-srs.md`, `roomshift-srs-3.0.md`) kèm ma trận tiêu chí nghiệm thu (`AC-01` → `AC-09`) trước khi mở bất kỳ file code nào.
<details>
<summary>Prompt chuẩn nhóm áp dụng cho Phase 1</summary>

```text
Dùng skill brainstorming. Tôi muốn xây dựng hệ thống RoomShift (điều phối đổi phòng học & thông báo).
Hãy đọc tài liệu hiện có, sau đó hỏi tôi TỪNG CÂU HỎI QUAN TRỌNG MỘT (kèm so sánh 2-3 lựa chọn và trade-off) để làm rõ: 4 vai trò sử dụng, luồng chính, phân quyền, chống xung đột dữ liệu đồng thời, edge cases và phạm vi MVP.
Quy tắc bắt buộc: Tuyệt đối chưa viết code, chưa tạo file nguồn và chưa tạo GitHub Issue.
Sau khi tôi chốt hết các câu hỏi, tổng hợp thành tài liệu đặc tả chuẩn kèm tiêu chí nghiệm thu (AC-01, AC-02...) lưu vào docs/product/ và dừng lại chờ tôi duyệt.
```
</details>

#### Phase 2 — Thiết kế UI/UX & Prototype (**Google Stitch** + `ui-ux-pro-max` + `design-system` + `ui-styling`)
- **Cách thực hiện:** Thiết kế hệ thống **19 màn hình** trên **Google Stitch** cho cả 2 chế độ **Obsidian Noir (Dark Mode)** và **Pure White (Light Mode)**, thiết lập bộ CSS Design Tokens thống nhất (`src/app/globals.css`), xây dựng khung giao diện đầy đủ 5 trạng thái (*Default, Loading skeleton, Empty, Error, Hover/Focus*), nâng cấp giao diện chi tiết thành trang toàn màn hình và tích hợp **sơ đồ mặt bằng 6 tầng thực tế Đại học FPT TP.HCM** (`FptuWayfindingMap`).
- **Chốt chặn:** Review trực quan toàn bộ màn hình & contrast trước khi gắn logic xử lý phức tạp.
<details>
<summary>Prompt chuẩn nhóm áp dụng cho Phase 2</summary>

```text
Dùng skill ui-ux-pro-max, design-system và ui-styling kết hợp Google Stitch.
Dựa trên SRS đã chốt:
1. Thiết lập bộ design tokens thống nhất cho cả Dark Mode (Obsidian Noir) và Light Mode (Pure White) — tránh màu gradient mặc định của AI.
2. Dựng khung giao diện Next.js + Tailwind CSS đầy đủ 5 trạng thái cho từng màn hình: Default, Loading (skeleton), Empty, Error và Hover/Focus.
3. Xuất giao diện và ảnh kiểm chứng để review trực quan trước khi nối logic backend.
```
</details>

#### Phase 3 — Lập Kế hoạch Kỹ thuật (`writing-plans` + `ponytail-audit`)
- **Cách thực hiện:** Quét toàn bộ thư mục `src/` bằng `ponytail-audit` để tái sử dụng component/service sẵn có và tránh phình code. Lập tài liệu thiết kế hệ thống [`roomshift-design.md`](./docs/architecture/roomshift-design.md), hợp đồng API [`api-contract.md`](./docs/architecture/api-contract.md) và 3 bản ghi quyết định kiến trúc:
  - [`ADR-001`](./docs/architecture/adr-001-enterprise-split.md): Phân tách tầng dịch vụ doanh nghiệp.
  - [`ADR-002`](./docs/architecture/adr-002-v3-smart-campus.md): Mở rộng Smart Campus v3 (Admin Control Center, Wayfinding).
  - [`ADR-003`](./docs/architecture/adr-003-shared-sqlite-vercel.md): Kiến trúc **Turso Shared SQLite** cho Vercel Serverless đảm bảo đồng nhất dữ liệu giữa các function.
- **Chốt chặn:** Duyệt toàn bộ schema DB, ràng buộc transaction & danh sách biến môi trường trước khi tạo Issue.

#### Phase 4 — Chia nhỏ Backlog lên GitHub (**GitHub CLI `gh`** + Project #6)
- **Cách thực hiện:** Chuyển hóa toàn bộ đặc tả thành **29 User Stories (`US-01` → `US-29`)** chia thành **7 Epics** và **5 Sprints** trong [`roomshift-usecase-2-backlog.md`](./docs/product/roomshift-usecase-2-backlog.md), gắn đủ nhãn (`usecase-2`, `phase-1-flow`, `product`, `size:M/L`), ước lượng Story Point (SP), phụ thuộc (`Blocked by`) và đồng bộ lên **GitHub Issues & GitHub Project #6** bằng bộ script [`prepare-usecase-2.py`](./scripts/prepare-usecase-2.py) / [`sync-usecase-2.py`](./scripts/sync-usecase-2.py).
- **Chốt chặn:** Duyệt danh sách bản nháp & phân công cho 5 thành viên trước khi chạy lệnh tạo/đồng bộ Issues.

#### Phase 5 — Thực thi từng Cụm US theo TDD (`executing-plans` + `ponytail` + `test-driven-development`)
- **Cách thực hiện:** Mỗi thành viên nhận cụm User Stories phụ trách trên nhánh độc lập. Trước khi thêm file mới luôn rà soát tái sử dụng theo tinh thần `ponytail` (giải pháp gọn nhất giải quyết trọn vẹn bài toán). Viết test tự động song song với code (chống double-booking khi duyệt đồng thời, khóa Claim/Release nguyên tử, phân quyền `403`, chống CSV Formula Injection, hash `scrypt` + rate limiter `429`).
- **Kết quả:** **14 bộ test / 99 unit & integration tests** pass hoàn toàn qua `vitest`.

#### Phase 6 — Kiểm thử thực tế E2E (`verification-before-completion` + `systematic-debugging` + **Playwright**)
- **Cách thực hiện:** Chạy ứng dụng thực tế và kiểm thử toàn luồng trên trình duyệt Chromium bằng [`e2e/school-acceptance.spec.ts`](./e2e/school-acceptance.spec.ts) (Lecturer gửi yêu cầu → Coordinator nhận/duyệt/từ chối → Student nhận thông báo & kiểm tra phòng mới sau F5 → Admin cấu hình). Khi phát hiện sự cố không đồng nhất dữ liệu giữa các Vercel Serverless Function, nhóm kích hoạt `systematic-debugging` để truy tận gốc và giải quyết dứt điểm bằng `Turso Shared SQLite` (`PR #51`).
- **Kết quả:** Toàn bộ bằng chứng (log + 8 ảnh chụp màn hình nghiệm thu) được lưu công khai tại [`docs/qa/school-acceptance-2026-12-04.md`](./docs/qa/school-acceptance-2026-12-04.md).

#### Phase 7 — Rà soát chéo & Deploy Production (`requesting-code-review` + `ponytail-review` + **Vercel**)
- **Cách thực hiện:** Review chéo mọi PR trước khi merge vào `main` theo chuẩn `ponytail-review` (loại bỏ code chết, siết chặt kiểm soát truy cập, kiểm tra bảo mật mật khẩu `scrypt`, thu hồi phiên, `.vercelignore`), xác minh `npm run typecheck`, `npm test` (99/99), `npm run build`, rồi phát hành bản Production lên Vercel tại **[https://roomshift-blond.vercel.app](https://roomshift-blond.vercel.app)**.

---

## 2. Phân công thành viên & Backlog 29 User Stories

### 2.1. Phân công phụ trách theo từng thành viên (5 thành viên)

| Thành viên | Vai trò chính | Cụm US phụ trách | Hạng mục & Đầu ra đã bàn giao |
| :--- | :--- | :--- | :--- |
| **Hồ Quang Thành**<br>(`@thanhhqse183846-eng`) | **Tech Lead, Architecture, QA & Deployment** | `US-01` → `US-10` (Foundation & SRS Acceptance)<br>Quản trị Backlog 29 US | • Chủ trì Phase 1, 3, 4, 6, 7: SRS 1.0 → 3.0, ADR-001..003, API Contract, RTM 3.0 & Handover Guide.<br>• Đồng bộ toàn bộ 29 User Stories lên GitHub Issues & Project #6.<br>• Dựng nền MVP, nghiệm thu SRS dòng 7–12 (`PR #49`), tích hợp **Turso Shared SQLite** (`PR #51`), chạy Playwright E2E và deploy Production. |
| **VectorNguyen**<br>(`@VectorNguyen`) | **UI/UX Lead (Google Stitch), Coordinator & Campus Maps** | `US-05`, `US-09`, `US-10`<br>`US-13` → `US-18`, `US-20`, `US-21` | • Chủ trì Phase 2: thiết kế lại toàn bộ UI Dark/Light bằng **Google Stitch** (`Obsidian Noir` & `Pure White`), nâng cấp trang chi tiết full-page.<br>• Triển khai luồng Điều phối viên: xếp theo độ khẩn, Claim/Release khóa phiên, Reject policy switch, Auto-expire, Reassign sau duyệt, đánh dấu đọc tất cả.<br>• Chuẩn hóa dữ liệu **Đại học FPT TP.HCM** (6 tầng × 20 phòng `101–620`, 12 môn ngành SE) & **Sơ đồ 6 tầng thực tế kèm chỉ đường SVG động**.<br>• Cấu hình sẵn Vercel + hoàn thiện trạng thái phòng `Đang bảo trì` và giao diện Admin. |
| **hnhan06**<br>(`@hnhan06`) | **Admin Control Center & Security Lead** | `US-22` → `US-29`<br>Security & Self-Service | • Xây dựng trọn bộ **Admin Control Center** (API + UI `AdminDashboard`): Cơ sở/Phòng, Bảo trì, Học vụ, Nhập CSV Preview/Commit (chống CSV Formula Injection), Quản lý tài khoản & RBAC, Cấu hình hệ thống, Thống kê xuất CSV, Giám sát Outbox.<br>• Nâng cấp bảo mật mật khẩu sang **`scrypt`**, Login Rate Limiter (`429`), Đổi mật khẩu, Hủy yêu cầu & Xuất lịch **`.ics` (RFC 5545)**. |
| **NguyenQuocTrong-bonmat**<br>(`@NguyenQuocTrong-bonmat`) | **Notifications, Map Fallback & Facility APIs** | `US-19` → `US-23` | • Triển khai thông báo đa vai trò (Giảng viên & Điều phối viên), lịch sử thay đổi phòng học và bản đồ chỉ đường dự phòng.<br>• Xây dựng nhóm API quản trị cơ sở vật chất (Campuses/Rooms) & lịch bảo trì phòng. |
| **Tran Thien Nhan** | **Core Auth & Lecturer Experience** | `US-01` → `US-06` | • Mở rộng phân quyền vai trò `ADMIN` ở lớp nền.<br>• Xây dựng bộ lọc lịch giảng dạy và bộ lọc danh sách yêu cầu phía Giảng viên. |

---

### 2.2. Ma trận Product Backlog chi tiết (`US-01` → `US-29`)

Trạng thái trong bảng là bản tổng hợp đã có của dự án. Khi nhận công việc,
đối chiếu lại [GitHub Project](https://github.com/users/thanhhqse183846-eng/projects/6)
và bằng chứng theo commit ở mục 7; không dùng bảng này để xác nhận thay đổi mới đã đạt AC.

| Mã US | Epic | Nội dung User Story | Actor | MoSCoW | Sprint | Thành viên xử lý | Trạng thái |
| :--- | :--- | :--- | :--- | :---: | :---: | :--- | :---: |
| **US-01** | Epic 1: Xác thực & Nền tảng | Đăng nhập, đăng xuất theo vai trò (RBAC 4 vai trò) | All Roles | Must | 1 | Hồ Quang Thành, Tran Thien Nhan | Done |
| **US-02** | Epic 1: Xác thực & Nền tảng | Dữ liệu nền: tài khoản, lớp FPT SE, ánh xạ GV/SV–lớp | Dev / QA | Must | 1 | Hồ Quang Thành, VectorNguyen | Done |
| **US-03** | Epic 2: Lịch học | Giảng viên xem lịch giảng và chi tiết buổi học | `LECTURER` | Must | 1 | Hồ Quang Thành, Tran Thien Nhan | Done |
| **US-04** | Epic 2: Lịch học | Sinh viên xem lịch học và chi tiết buổi học đa môn | `STUDENT` | Must | 3 | Hồ Quang Thành, VectorNguyen | Done |
| **US-05** | Epic 3: Yêu cầu phía GV | Tạo yêu cầu đổi phòng (kiểm tra hạn báo trước & chống trùng) | `LECTURER` | Must | 1 | Hồ Quang Thành, VectorNguyen | Done |
| **US-06** | Epic 3: Yêu cầu phía GV | Xem danh sách, chi tiết, trạng thái & lịch sử yêu cầu của mình | `LECTURER` | Must | 1 | Hồ Quang Thành, Tran Thien Nhan | Done |
| **US-07** | Epic 3: Yêu cầu phía GV | Rút / hủy yêu cầu khi `PENDING` hoặc `NEEDS_REVISION` | `LECTURER` | Must | 3 | hnhan06, Hồ Quang Thành | Done |
| **US-08** | Epic 3: Yêu cầu phía GV | Đọc phản hồi, bổ sung thông tin và gửi lại yêu cầu | `LECTURER` | Must | 3 | Hồ Quang Thành | Done |
| **US-09** | Epic 4: Điều phối viên | Xem danh sách, lọc theo ngày/cơ sở/trạng thái & xếp theo độ khẩn | `COORDINATOR` | Must | 2 | VectorNguyen, Hồ Quang Thành | Done |
| **US-10** | Epic 4: Điều phối viên | Nhận xử lý (Claim) & trả lại (Release) chống duyệt chồng | `COORDINATOR` | Should | 2 | VectorNguyen, Hồ Quang Thành | Done |
| **US-11** | Epic 4: Điều phối viên | Tra cứu phòng trống (lọc cứng sức chứa, thiết bị, bảo trì, trùng giờ) | `COORDINATOR` | Must | 2 | Hồ Quang Thành | Done |
| **US-12** | Epic 4: Điều phối viên | Xếp hạng gợi ý phòng tối ưu (**Best-fit Ranking**) | `COORDINATOR` | Must | 2 | Hồ Quang Thành | Done |
| **US-13** | Epic 4: Điều phối viên | Chọn phòng và duyệt đổi phòng nguyên tử (chống double-booking) | `COORDINATOR` | Must | 2 | Hồ Quang Thành, VectorNguyen | Done |
| **US-14** | Epic 4: Điều phối viên | Yêu cầu giảng viên bổ sung thông tin (`NEEDS_REVISION`) | `COORDINATOR` | Must | 3 | VectorNguyen | Done |
| **US-15** | Epic 4: Điều phối viên | Từ chối yêu cầu đổi phòng (bật/tắt theo cấu hình chính sách) | `COORDINATOR` | Should | 3 | VectorNguyen | Done |
| **US-16** | Epic 4: Điều phối viên | Tự động hết hạn yêu cầu quá giờ (`EXPIRED`) | System | Should | 3 | VectorNguyen | Done |
| **US-17** | Epic 4: Điều phối viên | Đổi lại phòng khác sau khi đã duyệt (giữ lịch sử bất biến) | `COORDINATOR` | Could | 5 | VectorNguyen | Done |
| **US-18** | Epic 5: Thông báo | Thông báo đổi phòng đúng lớp qua Outbox, đánh dấu đã đọc | `STUDENT` | Must | 3 | VectorNguyen, Hồ Quang Thành | Done |
| **US-19** | Epic 5: Thông báo | Thông báo đa vai trò cho Giảng viên và Điều phối viên | `LECTURER`, `COORDINATOR` | Should | 3 | NguyenQuocTrong-bonmat | Done |
| **US-20** | Epic 6: Trải nghiệm SV | Xem phòng hiện hành và lịch sử thay đổi `Phòng cũ → Phòng mới` | `STUDENT` | Must | 3 | NguyenQuocTrong-bonmat, VectorNguyen | Done |
| **US-21** | Epic 6: Trải nghiệm SV | Sơ đồ mặt bằng 6 tầng FPTU HCMC & hướng dẫn chỉ đường động | `STUDENT` | Could | 5 | VectorNguyen, NguyenQuocTrong-bonmat | Done |
| **US-22** | Epic 7: Quản trị (Admin) | Quản lý Cơ sở, Tòa nhà, Tầng, Phòng học, Thiết bị | `ADMIN` | Must | 4 | hnhan06, NguyenQuocTrong-bonmat | Done |
| **US-23** | Epic 7: Quản trị (Admin) | Lập lịch bảo trì phòng & cảnh báo trùng buổi học | `ADMIN` | Should | 4 | hnhan06, NguyenQuocTrong-bonmat, VectorNguyen | Done |
| **US-24** | Epic 7: Quản trị (Admin) | Quản lý dữ liệu học vụ (Học kỳ, Môn, Lớp, Buổi học) | `ADMIN` | Must | 4 | hnhan06 | Done |
| **US-25** | Epic 7: Quản trị (Admin) | Nhập dữ liệu CSV (Preview kiểm lỗi + Commit an toàn) | `ADMIN` | Must | 4 | hnhan06 | Done |
| **US-26** | Epic 7: Quản trị (Admin) | Quản lý người dùng, gán vai trò & khóa/mở khóa tài khoản | `ADMIN` | Must | 4 | hnhan06 | Done |
| **US-27** | Epic 7: Quản trị (Admin) | Cấu hình hệ thống (hạn báo trước, trọng số Best-fit, bật/tắt từ chối) | `ADMIN` | Should | 4 | hnhan06 | Done |
| **US-28** | Epic 7: Quản trị (Admin) | Thống kê vận hành & xuất báo cáo CSV | `ADMIN`, `COORDINATOR` | Could | 5 | hnhan06 | Done |
| **US-29** | Epic 7: Quản trị (Admin) | Giám sát hàng đợi thông báo Outbox & Retry gửi lại | `ADMIN` | Could | 5 | hnhan06 | Done |

---

## 3. Tính năng nổi bật theo 4 vai trò

Hệ thống mô phỏng sát dữ liệu thực tế tại **Đại học FPT TP.HCM** (6 tầng × 20 phòng `101–620`, 12 môn chuẩn ngành SE: `SWP309.1`, `PRJ301.1`, `CSD201.1`, `DBI202.1`, `PRF192.1`, `PRO192.1`...) với giao diện kép **Obsidian Noir (Dark)** & **Pure White (Light)**:

| Vai trò | Năng lực chính |
| :--- | :--- |
| **Giảng viên (`LECTURER`)** | • Xem lịch giảng theo tuần/ngày, xuất lịch chuẩn `.ics` (RFC 5545).<br>• Gửi yêu cầu đổi phòng có kiểm tra thời hạn báo trước, sĩ số, thiết bị; bổ sung thông tin khi `NEEDS_REVISION` hoặc rút yêu cầu trước khi duyệt. |
| **Điều phối viên (`COORDINATOR`)** | • Hàng đợi xếp theo độ khẩn, Claim/Release khóa phiên chống duyệt chồng.<br>• Tra cứu & xếp hạng phòng **Best-fit**, duyệt atomic chống double-booking, yêu cầu bổ sung, từ chối theo chính sách, tự động hết hạn và đổi lại phòng sau duyệt. |
| **Sinh viên (`STUDENT`)** | • Xem lịch học nhiều môn tự động cập nhật phòng mới (`Phòng cũ → Phòng mới`), nhận thông báo đổi phòng tức thì & xuất lịch `.ics`.<br>• Mở **sơ đồ mặt bằng 6 tầng thực tế FPTU HCMC** kèm đường chỉ lối SVG động từ phòng cũ đến phòng mới. |
| **Quản trị viên (`ADMIN`)** | • CRUD Cơ sở/Tòa/Tầng/Phòng/Thiết bị & **Lịch bảo trì phòng** (tự chuyển trạng thái phòng sang **Đang bảo trì**).<br>• Quản lý học vụ, nhập CSV 2 bước (Preview/Commit chống CSV Injection), quản lý người dùng & RBAC, cấu hình hệ thống, thống kê xuất CSV & giám sát hàng đợi Outbox. |

---

## 4. Công nghệ sử dụng & Cấu trúc dự án

### Tech Stack
- **Frontend:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, Lucide Icons, Google Stitch UI Design.
- **Backend:** Next.js Route Handlers (40+ REST API endpoints), Zod validation, giao dịch nguyên tử chống race-condition.
- **Database:** Node.js 24 `node:sqlite` (Local) và **Turso libSQL** dùng chung (Vercel Production — xem [ADR-003](./docs/architecture/adr-003-shared-sqlite-vercel.md)).
- **Bảo mật:** Hash mật khẩu `scrypt` (kèm tự nâng cấp hash cũ), Session cookie `HttpOnly` + thu hồi phiên, Login Rate Limiter (`429`), RBAC theo từng endpoint, chống CSV Formula Injection.
- **Kiểm thử:** Vitest (14 suites / 99 tests) + Playwright Chromium E2E (`e2e/school-acceptance.spec.ts`).

### Cấu trúc thư mục
```text
RoomShift/
├── src/
│   ├── app/                  # Next.js App Router pages & 40+ API routes (/api/auth, /lecturer, /coordinator, /student, /admin)
│   ├── components/           # 4 Dashboards, AppShell, SlideOverDrawer, FptuWayfindingMap, ThemeToggle
│   └── lib/                  # SQLite/Turso adapter, services (roomshift, admin), auth (scrypt), schemas, .ics export
├── public/maps/              # 6 ảnh sơ đồ mặt bằng thực tế Tầng 1–6 Đại học FPT TP.HCM
├── tests/                    # 14 bộ kiểm thử Vitest (99 unit & integration tests)
├── e2e/                      # Kiểm thử E2E trình duyệt thật bằng Playwright
├── scripts/                  # Bootstrap Turso DB & script đồng bộ Backlog lên GitHub Project
├── skills/                   # Gói AI Skills (brainstorming, ui-ux-pro-max, writing-plans, ponytail)
└── docs/
    ├── product/              # SRS 1.0 / 3.0, phân tích & backlog 29 US (usecase_2)
    ├── architecture/         # Thiết kế hệ thống, API Contract, ADR-001..003, kế hoạch migration
    ├── qa/                   # RTM 3.0 & báo cáo bằng chứng nghiệm thu Playwright + Vercel
    └── DEPLOY_VERCEL.md      # Hướng dẫn deploy & vận hành Turso trên Vercel
```

---

## 5. Cài đặt Local, Kiểm thử & Deploy Vercel

### Chạy ở máy local
**Yêu cầu:** Node.js **24.x** (hoặc Node ≥ 22.5 có sẵn `node:sqlite`).

```bash
npm ci
cp .env.example .env.local
npm run dev
```
Mở trình duyệt tại **http://localhost:3000** (CSDL SQLite cục bộ tự khởi tạo tại `data/roomshift.db`).

### Kiểm thử & Build
```bash
npm run typecheck   # Kiểm tra TypeScript (0 lỗi)
npm test            # Chạy toàn bộ 99 unit/integration tests (Vitest)
npm run build       # Build Next.js production
```

### Deploy lên Vercel Production
Dự án đang live tại **[https://roomshift-blond.vercel.app](https://roomshift-blond.vercel.app)** (xem chi tiết cấu hình Turso & biến môi trường tại [`docs/DEPLOY_VERCEL.md`](./docs/DEPLOY_VERCEL.md)).

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/import?s=https://github.com/thanhhqse183846-eng/RoomShift)

```bash
git pull origin main
vercel --prod
```

### Tài khoản Demo

| Vai trò | Email | Mật khẩu |
| :--- | :--- | :--- |
| **Giảng viên (`LECTURER`)** | `lecturer1@roomshift.edu.vn` | `RoomShift@2026` |
| **Điều phối viên (`COORDINATOR`)** | `coordinator1@roomshift.edu.vn` / `coordinator2@roomshift.edu.vn` | `RoomShift@2026` |
| **Sinh viên (`STUDENT`)** | `student1@roomshift.edu.vn` | `RoomShift@2026` |
| **Quản trị viên (`ADMIN`)** | `admin1@roomshift.edu.vn` | `RoomShift@2026` |

---

<a id="autonomous-sdlc"></a>

## 6. Quy trình Agent tự chủ với open-sdlc-skills

Khi người dùng giao quyền phát triển tự chủ, áp dụng chế độ dưới đây trên
quy trình nền ở mục 1. Agent tự xử lý các bước kỹ thuật đã được cho phép;
chỉ chuyển tới người dùng những trường hợp cần hỗ trợ hoặc quyết định
nghiệp vụ quan trọng. Không yêu cầu duyệt lại các bước thông thường đã
được ủy quyền.

Agent đảm nhiệm các vai trò PM, BA, Software Architect, Frontend Developer,
Backend Developer, QA và DevOps; áp dụng
[open-sdlc-skills](https://github.com/FootprintAI/open-sdlc-skills)
trong toàn bộ chu trình. Thư mục kỹ năng `open-sdlc-skills/` tại workspace
là tooling cục bộ và được gitignore.

| Giai đoạn | Công việc và điều kiện chuyển bước | Kỹ năng tương ứng |
|---|---|---|
| Phân tích | Đọc source, SRS, Use Case và Project; xác định phạm vi, AC, phụ thuộc và quyết định đã chốt. | `coordinator/status`, `product/define`, `architect/design` |
| Lập kế hoạch | Chọn công việc tiếp theo theo phụ thuộc và ưu tiên trong phạm vi được giao; liên kết issue, kế hoạch và tiêu chí kiểm thử. | `pm/sprint-delivery`, `scrum/master` |
| Triển khai | Thực sự sửa code theo kiến trúc và AC; giữ thay đổi nhỏ, có thể review; bổ sung kiểm thử phù hợp. | `engineer/implement` |
| Kiểm thử | Tự kiểm tra sau mỗi chỉnh sửa; chạy unit, integration, typecheck, build và E2E phù hợp với phạm vi. | `qa/unit-test`, `qa/integration-test`, `qa/e2e-test` |
| Sửa lỗi | Tái hiện và ghi nhận lỗi, sửa nguyên nhân, chạy lại kiểm thử liên quan; tiếp tục vòng sửa/kiểm tra đến khi đạt. | `qa/issue-report`, `engineer/implement` |
| Nghiệm thu | Đối chiếu từng AC với kết quả thực thi, review và bằng chứng gắn với commit/môi trường. | `qa/verify`, `reviewer/pr` |
| Đồng bộ GitHub | Cập nhật tiến độ thực lên issue/Project và PR; ghi rõ CI, merge, deploy và trạng thái chờ xác minh. | `pm/sprint-delivery`, `coordinator/status`, `writer/docs` |

Nguyên tắc vận hành:

- Tự tìm thông tin trong workspace trước; tự phân tích, trả lời các câu hỏi
  kỹ thuật có đủ bằng chứng và trực tiếp triển khai.
- Sau mỗi nhiệm vụ, chủ động xác định nhiệm vụ khả thi tiếp theo trong
  phạm vi SRS và công việc đã giao.
- Không tự thay đổi nghiệp vụ, mở rộng phạm vi hoặc tự quyết các chính
  sách quan trọng chưa được chốt.
- Chỉ yêu cầu người dùng hỗ trợ khi thiếu credential/quyền truy cập, gặp
  blocker thực sự hoặc cần quyết định nghiệp vụ quan trọng.
- Khi một việc bị chặn, ghi rõ nguyên nhân và tiếp tục những việc khả thi
  khác; không chuyển trạng thái thành hoàn thành để bỏ qua blocker.
- Không báo hoàn thành khi kiểm thử chưa thành công. Trạng thái Project
  phải phản ánh bằng chứng thực tế, kể cả đang làm, lỗi và chờ xác minh.
- Không tự thực hiện thao tác phá hủy dữ liệu hoặc ghi đè production.
  Merge, release và deploy phải tuân thủ quyền hạn, bảo vệ nhánh và các
  điều kiện của kỹ năng tương ứng.
- Chỉ kết thúc phạm vi được giao khi toàn bộ Acceptance Criteria đã đạt.
  Kết quả local, CI và xác minh sau deploy được ghi riêng theo đúng phiên bản.

---

<a id="acceptance-evidence"></a>

## 7. Bằng chứng nghiệm thu và phạm vi xác minh

Bảng dưới tổng hợp **hồ sơ đã lưu**, không thay thế trạng thái trực tiếp
của GitHub Project hoặc xác nhận toàn bộ SRS 3.0 đã hoàn tất.

| Phạm vi | Kết quả đã ghi nhận | Bằng chứng |
|---|---|---|
| US-05–US-10, issue #24–#29 | Đã triển khai và hợp nhất; có kiểm thử hạn 12 giờ, ownership, rút/bổ sung, lọc và claim cạnh tranh. | [Nghiệm thu 6 story](docs/qa/usecase-05-10-acceptance.md) |
| Next.js — đợt sửa tính nhất quán dữ liệu ngày 04/12/2026 | CI đạt 98/98 tests, typecheck, build và 3/3 luồng Chromium trên code head `0e62e31`. | [CI được ghi trong hồ sơ](https://github.com/thanhhqse183846-eng/RoomShift/actions/runs/47251951559) |
| Bản Vercel được nghiệm thu trong cùng đợt | 3 luồng Chromium đạt; claim và duyệt cạnh tranh cho một kết quả thành công; các lần đọc độc lập thấy cùng dữ liệu. | [Báo cáo và ảnh](docs/qa/school-acceptance-2026-12-04.md), [kết quả máy đọc được](docs/qa/evidence/2026-12-04/results.json) |

SRS 3.0 còn mô tả hệ thống tách
[RoomShift-FE](https://github.com/thanhhqse183846-eng/RoomShift-FE) và
[RoomShift-BE](https://github.com/thanhhqse183846-eng/RoomShift-BE).
Đó là hai repository độc lập với kiến trúc Vite/Spring Boot/PostgreSQL;
kết quả kiểm thử Next.js trong repo này không xác nhận thay cho chúng.
Xem [ADR tách hệ thống](docs/architecture/adr-001-enterprise-split.md) và
[RTM 3.0 theo phiên bản](docs/qa/rtm-3.0.md).

## 8. Cấu hình database dùng chung và triển khai

| Biến | Mục đích |
|---|---|
| `ROOMSHIFT_SESSION_SECRET` | Khóa riêng để ký session cookie; dùng giá trị ngẫu nhiên mạnh, ít nhất 32 ký tự cho production. |
| `ROOMSHIFT_DB_PATH` | Tùy chọn đường dẫn SQLite cục bộ; cũng được dùng để tách database kiểm thử. |
| `TURSO_DATABASE_URL` | Địa chỉ database dùng chung cho Vercel. |
| `TURSO_AUTH_TOKEN` | Credential truy cập Turso; lưu trong môi trường triển khai, không commit. |

**Vercel cần database dùng chung.** Runtime hiện từ chối khởi động database
nếu thiếu `TURSO_DATABASE_URL` trên Vercel; không dùng SQLite `/tmp` làm
kho dữ liệu chung giữa các Function.

Khởi tạo schema/database mới theo
[hướng dẫn triển khai](docs/DEPLOY_VERCEL.md) và
[ADR-003](docs/architecture/adr-003-shared-sqlite-vercel.md).
Database dùng chung được bootstrap rõ ràng một lần; runtime không seed lại.
Không reset dữ liệu hoặc chạy bootstrap như một bước redeploy thông thường.

Có thể cấu hình Git Integration hoặc chạy
[workflow deploy thủ công](.github/workflows/vercel-deploy.yml).
Workflow cần các GitHub Actions secrets: `VERCEL_TOKEN`,
`VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, cùng cấu hình runtime trên Vercel.
Theo hồ sơ ngày 04/12/2026, Git Integration của project đang dùng chưa kết
nối quyền repository; không mặc định coi push GitHub là đã deploy.
