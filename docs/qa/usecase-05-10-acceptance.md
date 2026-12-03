# Nghiệm thu dòng 7–12 của Project RoomShift

**Ngày:** 2026-12-03
**Phạm vi:** 6 dòng trong ảnh của [Project view 1](https://github.com/users/thanhhqse183846-eng/projects/6/views/1): US-05–US-10, issue #24–#29.
**Trạng thái:** Đạt kiểm thử và đã hợp nhất FE/BE vào main. CI cuối cùng xác nhận các ca nghiệm thu trong phạm vi 6 dòng đã chọn.

## Quyết định triển khai

- Người dùng trả lời **12 tiếng** cho hạn tối thiểu của US-05. Server chấp nhận đúng mốc 12 tiếng và từ chối khi còn ít hơn; FE hiển thị hạn do server trả về.
- Người dùng yêu cầu thực hiện cả US-07: chủ yêu cầu được rút khi PENDING/NEEDS_REVISION, chuyển CANCELLED, chặn sau APPROVED. Quyết định này được ghi vào SRS, thay thế ghi nhận không tự hủy trước đó cho phạm vi triển khai đã chọn.
- US-10 dùng nhận/trả thủ công, một chủ claim. Người khác không được duyệt, yêu cầu bổ sung hoặc trả lại. Rút và duyệt cạnh tranh chỉ có một thao tác thắng.

## Truy vết tiêu chí

| Dòng | Story / issue | Hành vi đã triển khai | Bằng chứng kiểm thử |
|---|---|---|---|
| 7 | US-05 / [#24](https://github.com/thanhhqse183846-eng/RoomShift/issues/24) | Đúng buổi được phân công; hạn 12 tiếng; lý do/sĩ số nguyên dương/thiết bị; một yêu cầu mở; PENDING và lịch sử | Deadline đúng ngưỡng và thiếu 1 giây; API 400 với 0/âm/thập phân; ownership; 2 lần tạo đồng thời chỉ một thành công; Chromium tạo yêu cầu |
| 8 | US-06 / [#25](https://github.com/thanhhqse183846-eng/RoomShift/issues/25) | Danh sách/chi tiết riêng, lọc trạng thái; lịch sử actor, thời điểm, trạng thái và lý do | HTTP lọc own requests, chặn đọc của GV khác; thứ tự lịch sử khi cùng timestamp; Chromium lọc và xem chi tiết |
| 9 | US-07 / [#26](https://github.com/thanhhqse183846-eng/RoomShift/issues/26) | Rút PENDING/NEEDS_REVISION; CANCELLED; không đổi lịch; báo chủ claim; cho tạo lại khi còn hạn | Chặn người khác và yêu cầu đã duyệt; inbox tăng đúng người nhận; race rút/duyệt giữ đúng lịch/RoomChange; Chromium rút và mở lại khả năng gửi |
| 10 | US-08 / [#27](https://github.com/thanhhqse183846-eng/RoomShift/issues/27) | Xem phản hồi; sửa lý do/sĩ số/thiết bị; gửi lại PENDING; lịch sử và thông báo điều phối | HTTP chặn GV khác; cập nhật count/features và event sequence; inbox chủ claim; Chromium đọc phản hồi, bổ sung và gửi lại |
| 11 | US-09 / [#28](https://github.com/thanhhqse183846-eng/RoomShift/issues/28) | Lọc ngày/cơ sở/trạng thái; ưu tiên buổi sắp diễn ra; chi tiết đủ thông tin và lịch sử | Backend lọc và thứ tự thời gian; Chromium gửi đủ query, xem chi tiết, retry lỗi tải |
| 12 | US-10 / [#29](https://github.com/thanhhqse183846-eng/RoomShift/issues/29) | Nhận/trả, hiển thị chủ claim; chặn xử lý chồng ở API và UI | 2 điều phối viên claim chỉ một thắng; chặn approve/revision/release của người khác; release rồi người khác nhận; Chromium owner và other-owner controls |

## Mã nguồn và CI

- Backend: [PR #6](https://github.com/thanhhqse183846-eng/RoomShift-BE/pull/6). Flyway V3, khóa session/request, quyền API, thông báo và lịch sử. CI H2/build cùng job PostgreSQL 16 chạy các kiểm thử HTTP thật.
- Frontend: [PR #4](https://github.com/thanhhqse183846-eng/RoomShift-FE/pull/4). UI, contract tests, Chromium desktop/mobile. Kiểm thử trình duyệt dùng API mock; kiểm tra transaction/RBAC thật nằm ở backend.
- CI PostgreSQL đã phát hiện việc metadata gồm cả NOT NULL; migration được sửa để chỉ thay ràng buộc enum trạng thái. Regression test kiểm tra vẫn chặn NULL và trạng thái lạ.
- Kiểm thử vai trò phát hiện 401 thay vì 403 do error dispatch; access-denied handler trả JSON 403 trực tiếp. Không thay kỳ vọng kiểm thử để bỏ qua lỗi.
- Bản build frontend tách dashboard theo vai trò, giảm bundle đầu từ 568 kB xuống 396 kB. Vitest/Zod được cập nhật theo kết quả npm audit; sau cập nhật audit báo 0 vulnerability.

## Kết quả đã đọc lại từ GitHub

Bổ sung ngày 2026-12-04 cho ứng dụng Next.js trong repo RoomShift: đồng bộ mặc định 12 giờ, endpoint/UI rút yêu cầu, kiểm tra lại quyền và trạng thái trong transaction, giữ lịch học, ghi lịch sử/audit và báo cho chủ claim. HTTP dùng giờ server, không tin `referenceNowIso` gửi từ client. Migration SQLite giữ claim, bản ghi con và index; thứ tự các yêu cầu cùng timestamp dùng thứ tự ghi vào database. Dữ liệu demo mới có buổi học còn hạn gửi. 12 kiểm thử liên quan và typecheck đã đạt ở local; kết quả toàn bộ suite/build được lấy từ CI của [PR #49](https://github.com/thanhhqse183846-eng/RoomShift/pull/49).

| Lớp kiểm tra | Kết quả | Bằng chứng |
|---|---|---|
| Next.js toàn bộ suite, typecheck và build | 88 ca đạt; typecheck/build đạt | [CI RoomShift](https://github.com/thanhhqse183846-eng/RoomShift/actions/runs/47177692575), code head `2c59ccd` |
| Backend H2, HTTP và build | 14 ca đạt; 1 smoke test Testcontainers tùy chọn được skip theo cấu hình cũ | [CI backend](https://github.com/thanhhqse183846-eng/RoomShift-BE/actions/runs/47119533266), head `e08e08f` |
| PostgreSQL 16 thật | 12 ca workflow đạt, không skip | Cùng CI backend, job postgres-request-workflow |
| Frontend typecheck, build và unit | Đạt build/typecheck; 11 unit test đạt | [CI frontend](https://github.com/thanhhqse183846-eng/RoomShift-FE/actions/runs/47119806603), head `05369af` |
| Chromium UI/network contracts | 6 ca desktop + 6 ca mobile 375px đạt | Cùng CI frontend, 12 passed |
| Dependency audit frontend | 0 vulnerability | npm ci/audit trong CI frontend |
| Hợp nhất và conflict | BE PR #6, FE PR #4 đã merge, kiểm tra MERGEABLE trước khi merge với head SHA cố định | BE `8ce1507`, FE `f8b00c6` |

Chi tiết được lưu trong [bản ghi thực thi](../product/github/usecase-05-10-implementation.json). Kết quả là kiểm chứng mã nguồn/HTTP/database/UI theo các môi trường nêu trên, không phải xác nhận đã triển khai production hay sign-off mới của trường. Các story ngoài US-05–US-10 giữ trạng thái theo bằng chứng riêng.
