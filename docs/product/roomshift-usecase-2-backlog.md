# RoomShift — Backlog truy vết usecase_2

**Trạng thái:** AC dưới đây là nguyên văn nguồn; kết quả nghiệm thu từng story lấy từ hồ sơ thực thi đã kiểm chứng khi có.

**Nguồn:** [usecase_2](sources/usecase_2.md); SHA-256 `20ecb36aa4d6ce75cfcb2862e16e3287d70658df330963560a5c969c3701b554`.

**Phân tích:** [SRS bổ sung](roomshift-usecase-2-analysis.md). ID US trong tài liệu này thuộc namespace usecase_2.

**Phân biệt:** MoSCoW/sprint/SP/phụ trách là dữ liệu nguồn; actor/FR/phụ thuộc/lát cắt P0/ghi chú là phân tích đề xuất.

## Ma trận truy vết

| Story | Actor | FR | MoSCoW | Sprint | SP | Trạng thái lập kế hoạch |
|---|---|---|---|---|---|---|
| US-01 | LECTURER, COORDINATOR, STUDENT, ADMIN | FR-01 | Must | 1 | 5 | draft |
| US-02 | Nhóm phát triển/QA (không phải actor nghiệp vụ) | FR-01, FR-02 | Must | 1 | 5 | draft |
| US-03 | LECTURER | FR-03 | Must | 1 | 5 | draft |
| US-04 | STUDENT | FR-05 | Must | 3 | 3 | draft |
| US-05 | LECTURER | FR-03 | Must | 1 | 8 | implemented |
| US-06 | LECTURER | FR-03 | Must | 1 | 5 | implemented |
| US-07 | LECTURER | FR-03 | Must | 3 | 3 | implemented |
| US-08 | LECTURER | FR-03 | Must | 3 | 5 | implemented |
| US-09 | COORDINATOR | FR-04 | Must | 2 | 5 | implemented |
| US-10 | COORDINATOR | FR-04 | Should | 2 | 3 | implemented |
| US-11 | COORDINATOR | FR-04 | Must | 2 | 8 | draft |
| US-12 | COORDINATOR | FR-04 | Must | 2 | 5 | draft |
| US-13 | COORDINATOR | FR-04 | Must | 2 | 13 | draft |
| US-14 | COORDINATOR | FR-04 | Must | 3 | 3 | draft |
| US-15 | COORDINATOR | FR-04 | Should | 3 | 3 | draft |
| US-16 | Hệ thống tự động | FR-04 | Should | 3 | 3 | draft |
| US-17 | COORDINATOR | FR-04 | Could | 5 | 8 | draft |
| US-18 | STUDENT | FR-06 | Must | 3 | 5 | draft |
| US-19 | LECTURER, COORDINATOR | FR-06 | Should | 3 | 3 | draft |
| US-20 | STUDENT | FR-05 | Must | 3 | 3 | draft |
| US-21 | STUDENT | FR-05 | Could | 5 | 5 | draft |
| US-22 | ADMIN | FR-02, FR-07 | Must | 4 | 8 | draft |
| US-23 | ADMIN | FR-02, FR-07 | Should | 4 | 5 | draft |
| US-24 | ADMIN | FR-02, FR-07 | Must | 4 | 8 | draft |
| US-25 | ADMIN | FR-07 | Must | 4 | 8 | draft |
| US-26 | ADMIN | FR-01, FR-07 | Must | 4 | 5 | draft |
| US-27 | ADMIN | FR-07 | Should | 4 | 3 | draft |
| US-28 | ADMIN, COORDINATOR | FR-08 | Could | 5 | 8 | draft |
| US-29 | ADMIN | FR-06, FR-07 | Could | 5 | 5 | draft |

## US-01 — Đăng nhập, đăng xuất theo vai trò

**Actor:** LECTURER, COORDINATOR, STUDENT, ADMIN. **FR:** FR-01.

**Nguồn:** Epic 1: Xác thực và dữ liệu nền (Sprint 1); Sprint 1; Must; 5 SP; FE + BE1.

**Phụ thuộc đề xuất:** Không có phụ thuộc story.

**Lát cắt P0 đề xuất:** P0-01.

**Mô tả nguyên văn:** Là người dùng, tôi muốn đăng nhập để vào đúng giao diện của vai trò mình.

**Acceptance criteria nguyên văn:**

- [ ] Đăng nhập đúng được chuyển tới trang của vai trò; sai thông tin thì báo lỗi rõ ràng.
- [ ] Truy cập route hoặc API của vai trò khác trả về 403 và không hiện dữ liệu.
- [ ] Đăng xuất xóa phiên; hết phiên thì quay lại trang đăng nhập.

**Phân tích:** Phân biệt chưa xác thực với sai vai trò; kiểm tra cả API trực tiếp. Tài khoản Admin có UI riêng nhưng không có quyền duyệt mặc nhiên.

**Kết quả nghiệm thu:** Not run.

## US-02 — Dữ liệu nền: tài khoản, lớp, ánh xạ GV/SV–lớp

**Actor:** Nhóm phát triển/QA (không phải actor nghiệp vụ). **FR:** FR-01, FR-02.

**Nguồn:** Epic 1: Xác thực và dữ liệu nền (Sprint 1); Sprint 1; Must; 5 SP; BE2 + T2.

**Phụ thuộc đề xuất:** Không có phụ thuộc story.

**Lát cắt P0 đề xuất:** P0-01.

**Mô tả nguyên văn:** Là nhóm phát triển, chúng ta cần dữ liệu mẫu để các luồng chạy được.

**Acceptance criteria nguyên văn:**

- [ ] Seed có đủ 3 vai trò, ít nhất 2 cơ sở, nhiều phòng với sức chứa và thiết bị khác nhau, vài lớp và lịch học.
- [ ] GV chỉ gắn với lớp của mình; SV gắn với các lớp đã đăng ký.
- [ ] Chạy seed lại không tạo bản ghi trùng.

**Phân tích:** POLICY-04: AC nguồn seed 3 vai trò; đề xuất thêm Admin để kiểm thử Epic 7. Chuẩn bị dữ liệu bảo trì từ sớm cho US-11/13.

**Kết quả nghiệm thu:** Not run.

## US-03 — GV xem lịch giảng và chi tiết buổi học

**Actor:** LECTURER. **FR:** FR-03.

**Nguồn:** Epic 2: Lịch học; Sprint 1; Must; 5 SP; FE + BE2.

**Phụ thuộc đề xuất:** US-01, US-02.

**Lát cắt P0 đề xuất:** P0-02.

**Acceptance criteria nguyên văn:**

- [ ] Chỉ hiện buổi được phân công cho GV đó.
- [ ] Chi tiết gồm lớp, môn, ngày giờ, phòng hiện tại, sĩ số, cơ sở.
- [ ] Có lọc theo tuần hoặc ngày.

**Phân tích:** Kiểm tra ownership ở backend; thử lọc tại biên ngày/tuần và hiển thị phòng hiện hành.

**Kết quả nghiệm thu:** Not run.

## US-04 — SV xem lịch học và chi tiết buổi học

**Actor:** STUDENT. **FR:** FR-05.

**Nguồn:** Epic 2: Lịch học; Sprint 3; Must; 3 SP; FE + BE2.

**Phụ thuộc đề xuất:** US-01, US-02.

**Lát cắt P0 đề xuất:** P0-07.

**Acceptance criteria nguyên văn:**

- [ ] Chỉ hiện buổi của các lớp mình tham gia.
- [ ] Buổi đã đổi phòng hiển thị phòng mới.

**Phân tích:** Chỉ dữ liệu lớp đã đăng ký; mở thông báo cũ hoặc tải lại vẫn trả phòng hiện hành.

**Kết quả nghiệm thu:** Not run.

## US-05 — Tạo yêu cầu đổi phòng

**Actor:** LECTURER. **FR:** FR-03.

**Nguồn:** Epic 3: Yêu cầu đổi phòng, phía giảng viên; Sprint 1; Must; 8 SP; FE + BE1.

**Phụ thuộc đề xuất:** US-01, US-02, US-03.

**Lát cắt P0 đề xuất:** P0-02.

**Acceptance criteria nguyên văn:**

- [x] Chỉ chọn được buổi học của mình, chưa diễn ra và còn đủ hạn tối thiểu.
- [x] Bắt buộc nhập lý do, sĩ số (số nguyên dương), có thể chọn nhu cầu thiết bị.
- [x] Một buổi chỉ có một yêu cầu đang xử lý; tạo trùng thì báo lỗi.
- [x] Tạo xong có trạng thái PENDING và ghi vào lịch sử.

**Phân tích:** POLICY-05: người dùng chốt 12 tiếng, đúng ngưỡng được nhận; server kiểm tra REQUEST_MINIMUM_LEAD_HOURS (mặc định 12). Khóa dòng buổi học bảo vệ một yêu cầu mở khi tạo đồng thời.

**Kết quả nghiệm thu:** CI verified — see usecase-05-10-implementation.json.

## US-06 — Xem danh sách, chi tiết, trạng thái, lịch sử yêu cầu của mình

**Actor:** LECTURER. **FR:** FR-03.

**Nguồn:** Epic 3: Yêu cầu đổi phòng, phía giảng viên; Sprint 1; Must; 5 SP; FE + BE1.

**Phụ thuộc đề xuất:** US-05.

**Lát cắt P0 đề xuất:** P0-03.

**Acceptance criteria nguyên văn:**

- [x] Chỉ thấy yêu cầu của mình, lọc theo trạng thái.
- [x] Lịch sử hiện từng bước (ai, lúc nào, trạng thái, lý do).

**Phân tích:** Nhật ký cần actor, thời điểm, chuyển trạng thái và lý do; ID US-06 trong nguồn mới không đồng nhất US-06 của SRS MVP cũ.

**Kết quả nghiệm thu:** CI verified — see usecase-05-10-implementation.json.

## US-07 — Rút yêu cầu

**Actor:** LECTURER. **FR:** FR-03.

**Nguồn:** Epic 3: Yêu cầu đổi phòng, phía giảng viên; Sprint 3; Must; 3 SP; FE + BE1.

**Phụ thuộc đề xuất:** US-05, US-06.

**Lát cắt P0 đề xuất:** Giai đoạn sau / chờ chính sách.

**Acceptance criteria nguyên văn:**

- [x] Chỉ rút được khi PENDING hoặc NEED_INFO; đã duyệt thì chặn.
- [x] Rút xong chuyển sang CANCELLED, thông báo cho điều phối viên đang nhận xử lý (nếu có).

**Phân tích:** POLICY-01 cập nhật theo yêu cầu triển khai dòng 7–12: chủ yêu cầu được rút khi PENDING/NEEDS_REVISION, chuyển CANCELLED, giữ lịch và báo chủ claim nếu có. Chặn APPROVED; cập nhật này là quyết định triển khai, không phải sign-off mới của trường.

**Kết quả nghiệm thu:** CI verified — see usecase-05-10-implementation.json.

## US-08 — Đọc phản hồi, bổ sung và gửi lại

**Actor:** LECTURER. **FR:** FR-03.

**Nguồn:** Epic 3: Yêu cầu đổi phòng, phía giảng viên; Sprint 3; Must; 5 SP; FE + BE1.

**Phụ thuộc đề xuất:** US-06, US-14.

**Lát cắt P0 đề xuất:** P0-03.

**Acceptance criteria nguyên văn:**

- [x] Khi NEED_INFO, GV thấy lý do điều phối viên yêu cầu bổ sung.
- [x] Gửi lại thì trở về PENDING (ghi lịch sử) và điều phối viên được báo.
- [x] Yêu cầu đã duyệt không sửa được.

**Phân tích:** POLICY-02: NEED_INFO trong nguồn được đối chiếu NEEDS_REVISION, chưa đổi enum/API. Phần thông báo điều phối là AC bắt buộc dù US-19 chỉ Should.

**Kết quả nghiệm thu:** CI verified — see usecase-05-10-implementation.json.

## US-09 — Xem danh sách, chi tiết, lọc yêu cầu

**Actor:** COORDINATOR. **FR:** FR-04.

**Nguồn:** Epic 4: Điều phối viên; Sprint 2; Must; 5 SP; FE + BE1.

**Phụ thuộc đề xuất:** US-01, US-05.

**Lát cắt P0 đề xuất:** P0-04.

**Acceptance criteria nguyên văn:**

- [x] Lọc theo ngày, cơ sở, trạng thái; mặc định xếp theo độ khẩn (buổi sắp diễn ra lên trước).
- [x] Chi tiết gồm lý do, sĩ số, thiết bị, buổi học hiện tại, lịch sử.

**Phân tích:** Thứ tự khẩn dựa thời gian bắt đầu; cần phân xử ổn định khi cùng giờ. Phạm vi toàn trường theo baseline.

**Kết quả nghiệm thu:** CI verified — see usecase-05-10-implementation.json.

## US-10 — Nhận xử lý yêu cầu (claim)

**Actor:** COORDINATOR. **FR:** FR-04.

**Nguồn:** Epic 4: Điều phối viên; Sprint 2; Should; 3 SP; FE + BE1.

**Phụ thuộc đề xuất:** US-09.

**Lát cắt P0 đề xuất:** Giai đoạn sau / chờ chính sách.

**Acceptance criteria nguyên văn:**

- [x] Khi một người đang xử lý thì người khác thấy "đang xử lý bởi ..." và không duyệt chồng.
- [x] Có thể trả lại để người khác nhận.

**Phân tích:** POLICY-07: nhận/trả thủ công; khóa dòng yêu cầu bảo đảm một chủ claim. Chỉ chủ claim được duyệt, phản hồi hoặc release; người khác nhận 409. Claim không thay thế khóa phòng khi duyệt.

**Kết quả nghiệm thu:** CI verified — see usecase-05-10-implementation.json.

## US-11 — Tra cứu phòng trống

**Actor:** COORDINATOR. **FR:** FR-04.

**Nguồn:** Epic 4: Điều phối viên; Sprint 2; Must; 8 SP; FE + BE2.

**Phụ thuộc đề xuất:** US-02, US-09.

**Lát cắt P0 đề xuất:** P0-04.

**Acceptance criteria nguyên văn:**

- [ ] Lọc theo sức chứa, thiết bị, cơ sở, khung giờ của buổi.
- [ ] Không hiện phòng đang bảo trì hoặc đã có buổi học trùng khung giờ.
- [ ] Kết quả trả nhanh, có thông báo khi không có phòng phù hợp.

**Phân tích:** SLA 'trả nhanh' chưa đo được: chờ chốt p95 và tập dữ liệu tải. Loại phòng cũ/khác cơ sở/không hoạt động/thiếu thiết bị/bảo trì/trùng lịch.

**Kết quả nghiệm thu:** Not run.

## US-12 — Danh sách phòng được xếp hạng

**Actor:** COORDINATOR. **FR:** FR-04.

**Nguồn:** Epic 4: Điều phối viên; Sprint 2; Must; 5 SP; FE + BE2.

**Phụ thuộc đề xuất:** US-11.

**Lát cắt P0 đề xuất:** P0-04.

**Acceptance criteria nguyên văn:**

- [ ] Xếp hạng theo tiêu chí đã chốt (sức chứa vừa đủ, đủ thiết bị, cùng cơ sở).
- [ ] Mỗi phòng hiển thị lý do điểm (ví dụ: dư 5 chỗ, đủ máy chiếu).

**Phân tích:** POLICY-06: điều kiện bắt buộc trước; best-fit sức chứa rồi cùng tòa theo baseline. Cần thứ tự ổn định khi bằng điểm; lý do xếp hạng phải khớp dữ liệu.

**Kết quả nghiệm thu:** Not run.

## US-13 — Chọn phòng và duyệt đổi phòng

**Actor:** COORDINATOR. **FR:** FR-04.

**Nguồn:** Epic 4: Điều phối viên; Sprint 2; Must; 13 SP; FE + BE1 (+ BE2).

**Phụ thuộc đề xuất:** US-05, US-09, US-11, US-12.

**Lát cắt P0 đề xuất:** P0-05.

**Acceptance criteria nguyên văn:**

- [ ] Khi duyệt, kiểm tra lại sức chứa, thiết bị, bảo trì, trùng lịch trong một transaction.
- [ ] Nếu phòng vừa bị người khác lấy thì báo lỗi dễ hiểu và không thay đổi dữ liệu.
- [ ] Duyệt xong: cập nhật lịch của đúng buổi đó (giữ nguyên lớp, giảng viên, ngày, giờ), trạng thái APPROVED, ghi phòng cũ và phòng mới, ai duyệt, lúc nào.
- [ ] Phát sinh thông báo cho lớp, GV (xem Epic 5).

**Phân tích:** Kiểm tra đồng thời trên PostgreSQL thật; duyệt lặp không tạo lần đổi/thông báo trùng. Không đổi ngày, giờ, lớp, giảng viên. Phần báo GV cần phối hợp US-19. Đề xuất chia hạng mục kỹ thuật vì 13 SP; chưa đổi ước lượng nguồn.

**Kết quả nghiệm thu:** Not run.

## US-14 — Yêu cầu giảng viên bổ sung thông tin

**Actor:** COORDINATOR. **FR:** FR-04.

**Nguồn:** Epic 4: Điều phối viên; Sprint 3; Must; 3 SP; FE + BE1.

**Phụ thuộc đề xuất:** US-09.

**Lát cắt P0 đề xuất:** P0-03.

**Acceptance criteria nguyên văn:**

- [ ] Bắt buộc nhập lý do; chuyển sang NEED_INFO và báo GV.

**Phân tích:** POLICY-02: NEED_INFO là thuật ngữ nguồn, chuẩn baseline NEEDS_REVISION. Bắt buộc lý do và thông báo GV; phối hợp phần liên quan của US-19.

**Kết quả nghiệm thu:** Not run.

## US-15 — Từ chối yêu cầu

**Actor:** COORDINATOR. **FR:** FR-04.

**Nguồn:** Epic 4: Điều phối viên; Sprint 3; Should; 3 SP; FE + BE1.

**Phụ thuộc đề xuất:** US-09.

**Lát cắt P0 đề xuất:** Giai đoạn sau / chờ chính sách.

**Acceptance criteria nguyên văn:**

- [ ] Chỉ khả dụng khi cấu hình cho phép; bắt buộc lý do; GV luôn thấy lý do.
- [ ] Nếu cấu hình tắt thì nút ẩn và API trả 403.

**Phân tích:** US-27 ở Sprint 4: cần công tắc backend trước Sprint 3. Cấu hình tắt trả 403; cấu hình bật vẫn kiểm tra trạng thái và lý do.

**Kết quả nghiệm thu:** Not run.

## US-16 — Tự động hết hạn yêu cầu (EXPIRED)

**Actor:** Hệ thống tự động. **FR:** FR-04.

**Nguồn:** Epic 4: Điều phối viên; Sprint 3; Should; 3 SP; BE1 + T2.

**Phụ thuộc đề xuất:** US-05.

**Lát cắt P0 đề xuất:** Giai đoạn sau / chờ chính sách.

**Acceptance criteria nguyên văn:**

- [ ] Buổi học đã qua mà yêu cầu chưa xử lý thì chuyển EXPIRED, có ghi lịch sử và báo GV.

**Phân tích:** POLICY-03/07: EXPIRED chưa thuộc 3 trạng thái baseline. Cần chốt đã qua theo startAt/endAt, lịch job và xử lý cạnh tranh approve/expire. Thông báo GV là AC bắt buộc.

**Kết quả nghiệm thu:** Not run.

## US-17 — Thu hồi hoặc đổi lại sau khi duyệt

**Actor:** COORDINATOR. **FR:** FR-04.

**Nguồn:** Epic 4: Điều phối viên; Sprint 5 hoặc sau; Could; 8 SP; FE + BE1.

**Phụ thuộc đề xuất:** US-11, US-12, US-13, US-18.

**Lát cắt P0 đề xuất:** Giai đoạn sau / chờ chính sách.

**Acceptance criteria nguyên văn:**

- [ ] Điều phối viên đổi sang phòng khác cho buổi đã duyệt, kiểm tra như duyệt lần đầu, thông báo lại cho lớp.

**Phân tích:** POLICY-10: AC mô tả đổi tiếp, chưa định nghĩa hoàn tác. Giữ lịch sử cũ và tạo lần đổi/thông báo mới; không sửa trực tiếp yêu cầu APPROVED.

**Kết quả nghiệm thu:** Not run.

## US-18 — Thông báo đổi phòng cho đúng lớp, đánh dấu đã đọc

**Actor:** STUDENT. **FR:** FR-06.

**Nguồn:** Epic 5: Thông báo; Sprint 3; Must; 5 SP; FE + BE2.

**Phụ thuộc đề xuất:** US-13.

**Lát cắt P0 đề xuất:** P0-06.

**Acceptance criteria nguyên văn:**

- [ ] Chỉ SV thuộc lớp của buổi đó nhận thông báo.
- [ ] Có đếm chưa đọc, đánh dấu đã đọc từng cái hoặc tất cả.
- [ ] Mở thông báo dẫn tới chi tiết buổi học.

**Phân tích:** Đọc tất cả chỉ tác động người gọi; kiểm tra truy cập notificationId của SV khác. Outbox retry không sinh trùng; mở thông báo lấy phòng hiện hành.

**Kết quả nghiệm thu:** Not run.

## US-19 — Thông báo cho giảng viên và điều phối viên

**Actor:** LECTURER, COORDINATOR. **FR:** FR-06.

**Nguồn:** Epic 5: Thông báo; Sprint 3; Should; 3 SP; FE + BE2.

**Phụ thuộc đề xuất:** US-05.

**Lát cắt P0 đề xuất:** Giai đoạn sau / chờ chính sách.

**Acceptance criteria nguyên văn:**

- [ ] GV nhận khi duyệt, từ chối, cần bổ sung; điều phối viên nhận khi có yêu cầu mới hoặc yêu cầu gửi lại.

**Phân tích:** Không để mức Should làm thiếu thông báo bắt buộc của US-08/13/14/16. Cần tách phần bắt buộc hoặc điều chỉnh kế hoạch với PO.

**Kết quả nghiệm thu:** Not run.

## US-20 — Xem phòng hiện hành và thay đổi phòng cũ → mới

**Actor:** STUDENT. **FR:** FR-05.

**Nguồn:** Epic 6: Sinh viên; Sprint 3; Must; 3 SP; FE + BE2.

**Phụ thuộc đề xuất:** US-04, US-13.

**Lát cắt P0 đề xuất:** P0-07.

**Acceptance criteria nguyên văn:**

- [ ] Chi tiết buổi hiển thị rõ phòng cũ, phòng mới, thời điểm thay đổi.

**Phân tích:** Nếu đổi nhiều lần, chi tiết vẫn cho thấy phòng hiện hành; cần phân biệt thời điểm phê duyệt với ngày/giờ áp dụng buổi học.

**Kết quả nghiệm thu:** Not run.

## US-21 — Sơ đồ và hướng dẫn đến phòng

**Actor:** STUDENT. **FR:** FR-05.

**Nguồn:** Epic 6: Sinh viên; Sprint 5; Could; 5 SP; FE + BE2.

**Phụ thuộc đề xuất:** US-20.

**Lát cắt P0 đề xuất:** Giai đoạn sau / chờ chính sách.

**Acceptance criteria nguyên văn:**

- [ ] Có sơ đồ/hướng dẫn nếu đã có dữ liệu; nếu chưa, hiển thị cơ sở, tòa, tầng.

**Phân tích:** Giữ fallback vị trí; không tạo sơ đồ giả. Could/Sprint 5 là ưu tiên nguồn, không tự bỏ yêu cầu sơ đồ trong baseline 3.0.

**Kết quả nghiệm thu:** Not run.

## US-22 — Quản lý cơ sở, tòa, tầng, phòng, thiết bị

**Actor:** ADMIN. **FR:** FR-02, FR-07.

**Nguồn:** Epic 7: Quản trị (Admin); Sprint 4; Must; 8 SP; FE + BE2.

**Phụ thuộc đề xuất:** US-01, US-02.

**Lát cắt P0 đề xuất:** Giai đoạn sau / chờ chính sách.

**Acceptance criteria nguyên văn:**

- [ ] Thêm, sửa, xem; xóa là xóa mềm (vô hiệu hóa).
- [ ] Chặn vô hiệu hóa phòng đang có buổi học tương lai hoặc đổi phòng đã duyệt, kèm lý do rõ.

**Phân tích:** Cần làm rõ trường hợp đổi phòng đã duyệt trong quá khứ; không vô hiệu hóa phòng gây hỏng lịch tương lai. Soft delete phải được bộ lọc phòng kiểm tra.

**Kết quả nghiệm thu:** Not run.

## US-23 — Lịch bảo trì phòng

**Actor:** ADMIN. **FR:** FR-02, FR-07.

**Nguồn:** Epic 7: Quản trị (Admin); Sprint 4; Should; 5 SP; FE + BE2.

**Phụ thuộc đề xuất:** US-22.

**Lát cắt P0 đề xuất:** Giai đoạn sau / chờ chính sách.

**Acceptance criteria nguyên văn:**

- [ ] Khi tạo lịch bảo trì trùng buổi học đã xếp phòng thì cảnh báo, liệt kê buổi bị ảnh hưởng.
- [ ] Phòng bảo trì không xuất hiện trong tra cứu phòng trống.

**Phân tích:** POLICY-08: nguồn chưa chốt cho lưu sau cảnh báo hay bắt buộc giải quyết xung đột. Lịch bảo trì đã tồn tại phải bị loại ngay ở US-11/13.

**Kết quả nghiệm thu:** Not run.

## US-24 — Quản lý dữ liệu học vụ

**Actor:** ADMIN. **FR:** FR-02, FR-07.

**Nguồn:** Epic 7: Quản trị (Admin); Sprint 4; Must; 8 SP; FE + BE2.

**Phụ thuộc đề xuất:** US-01, US-02, US-22.

**Lát cắt P0 đề xuất:** Giai đoạn sau / chờ chính sách.

**Acceptance criteria nguyên văn:**

- [ ] CRUD học kỳ, môn học, lớp, lịch học; có kiểm tra ràng buộc (không trùng giờ phòng/giảng viên).
- [ ] Sửa lịch có đổi phòng đã duyệt thì cảnh báo và yêu cầu xác nhận.

**Phân tích:** Sửa lịch phải kiểm tra trùng phòng/giảng viên trong giao dịch; cần quy trình xử lý phòng đã đổi, cập nhật lịch sử và thông báo nếu ảnh hưởng lớp.

**Kết quả nghiệm thu:** Not run.

## US-25 — Nhập dữ liệu CSV/Excel

**Actor:** ADMIN. **FR:** FR-07.

**Nguồn:** Epic 7: Quản trị (Admin); Sprint 4; Must; 8 SP; FE + BE2.

**Phụ thuộc đề xuất:** US-22, US-24.

**Lát cắt P0 đề xuất:** Giai đoạn sau / chờ chính sách.

**Acceptance criteria nguyên văn:**

- [ ] Quy trình: tải lên → xem trước → kiểm tra hợp lệ (báo lỗi theo dòng) → xác nhận nhập.
- [ ] Chạy lại cùng tệp không sinh trùng; dòng lỗi không làm hỏng dòng đúng.

**Phân tích:** POLICY-09: cần chốt nhập dòng hợp lệ hay atomic cả tệp. Giữ preview và commit tách biệt, lỗi theo dòng, kiểm tra lại dữ liệu khi commit, chống trùng cả dữ liệu và file lặp.

**Kết quả nghiệm thu:** Not run.

## US-26 — Quản lý người dùng và gán vai trò

**Actor:** ADMIN. **FR:** FR-01, FR-07.

**Nguồn:** Epic 7: Quản trị (Admin); Sprint 4; Must; 5 SP; FE + BE1.

**Phụ thuộc đề xuất:** US-01.

**Lát cắt P0 đề xuất:** Giai đoạn sau / chờ chính sách.

**Acceptance criteria nguyên văn:**

- [ ] Tạo, khóa/mở khóa tài khoản, gán vai trò (gồm cấp COORDINATOR cho người thay thế).
- [ ] Quản trị viên không mặc nhiên có quyền duyệt yêu cầu.

**Phân tích:** Khóa tài khoản cần chốt tác động đến phiên đang tồn tại. Chỉ cấp quyền COORDINATOR theo cơ chế phân quyền đã định; ADMIN đơn thuần gọi API duyệt phải bị chặn.

**Kết quả nghiệm thu:** Not run.

## US-27 — Cấu hình hệ thống

**Actor:** ADMIN. **FR:** FR-07.

**Nguồn:** Epic 7: Quản trị (Admin); Sprint 4; Should; 3 SP; FE + BE1.

**Phụ thuộc đề xuất:** US-01.

**Lát cắt P0 đề xuất:** Giai đoạn sau / chờ chính sách.

**Acceptance criteria nguyên văn:**

- [ ] Công tắc cho phép từ chối, hạn tối thiểu để tạo yêu cầu, tham số xếp hạng (nếu có).

**Phân tích:** POLICY-05/06: hạn tạo mới mặc định 12 tiếng đã được người dùng chốt; UI cấu hình và các công tắc khác thuộc US-27. Không tự chốt trọng số xếp hạng mới.

**Kết quả nghiệm thu:** Not run.

## US-28 — Thống kê và xuất báo cáo

**Actor:** ADMIN, COORDINATOR. **FR:** FR-08.

**Nguồn:** Epic 7: Quản trị (Admin); Sprint 5; Could; 8 SP; FE + BE2.

**Phụ thuộc đề xuất:** US-13.

**Lát cắt P0 đề xuất:** Giai đoạn sau / chờ chính sách.

**Acceptance criteria nguyên văn:**

- [ ] Thống kê số yêu cầu theo trạng thái, thời gian xử lý trung bình, phòng được chọn nhiều.
- [ ] Xuất CSV/Excel theo quyền (điều phối viên, Admin).

**Phân tích:** Định nghĩa mẫu số/thời gian xử lý và phạm vi báo cáo theo quyền; CSV/Excel là yêu cầu nguồn, chưa xác nhận hỗ trợ cả hai định dạng trong code.

**Kết quả nghiệm thu:** Not run.

## US-29 — Nhật ký thao tác và giám sát thông báo lỗi

**Actor:** ADMIN. **FR:** FR-06, FR-07.

**Nguồn:** Epic 7: Quản trị (Admin); Sprint 5; Could; 5 SP; BE1 + BE2.

**Phụ thuộc đề xuất:** US-13.

**Lát cắt P0 đề xuất:** Giai đoạn sau / chờ chính sách.

**Acceptance criteria nguyên văn:**

- [ ] Ghi lại thao tác quan trọng (ai, làm gì, lúc nào); Admin xem và thử gửi lại thông báo lỗi.

**Phân tích:** Audit không ghi bí mật xác thực; chỉ Admin retry. Retry thông báo không tạo lần đổi phòng mới và không gửi trùng.

**Kết quả nghiệm thu:** Not run.
