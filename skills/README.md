# RoomShift — Gói AI Skills (Human-in-the-Loop SDLC)

Thư mục này lưu trọn bộ các **AI Skills** cốt lõi mà nhóm sử dụng xuyên suốt quy trình 7 Phase xây dựng **RoomShift**, theo đúng chuẩn `SKILL.md` (tương thích Antigravity, Claude Code, Codex, Cursor).

## Danh sách Skills trong gói

| Skill | Đường dẫn | Giai đoạn áp dụng | Mục đích chính |
| :--- | :--- | :---: | :--- |
| **`brainstorming`** | [`brainstorming/SKILL.md`](./brainstorming/SKILL.md) | Phase 1 (Discovery & Spec) | Khai thác yêu cầu theo từng câu hỏi trọng tâm, so sánh hướng tiếp cận & chốt tài liệu thiết kế trước khi viết bất kỳ dòng code nào. |
| **`ui-ux-pro-max`** | [`ui-ux-pro-max/SKILL.md`](./ui-ux-pro-max/SKILL.md) | Phase 2 (UI/UX Design) | Bộ chuẩn thiết kế giao diện (Accessibility, Contrast 4.5:1, Responsive, Design System tokens, Dark/Light mode & Pre-Delivery Checklist). |
| **`writing-plans`** | [`writing-plans/SKILL.md`](./writing-plans/SKILL.md) | Phase 3 (Technical Planning) | Viết kế hoạch triển khai kỹ thuật từng Task nhỏ có đầy đủ Files, Interfaces, TDD steps và Review Focus trước khi chia Issue. |
| **`ponytail`** | [`ponytail/SKILL.md`](./ponytail/SKILL.md) | Phase 5 & 7 (Execution & Review) | Kỷ luật viết code tối giản (`YAGNI`): tái sử dụng mã có sẵn, diff ngắn nhất giải quyết trọn vẹn bài toán, không đẻ abstraction thừa. |

## Cách sử dụng

- **Antigravity / Claude Code / Codex:** Copy thư mục `skills/*` vào thư mục skills cấu hình của bạn (ví dụ `~/.gemini/config/skills/` hoặc `~/.claude/skills/`) hoặc trỏ trực tiếp tới các file `SKILL.md` trong repo khi bắt đầu từng Phase.
- Xem cách phối hợp 4 skills này cùng **Google Stitch**, **GitHub CLI (`gh`)**, **Vitest**, **Playwright** và **Vercel** tại [`README.md`](../README.md).
