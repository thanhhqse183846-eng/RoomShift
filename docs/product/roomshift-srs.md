# SRS / PRD: RoomShift – Điều phối đổi phòng học và thông báo cho lớp

**Date:** 2026-12-01  
**Status:** draft  
**Owner:** Stakeholder / PM / BA (`thanhhqse183846-eng`)  
**Source:** `RoomShift_User_Story.md` (Requirement số 2; `RoomShift_SRS.docx` v0.1)

---

## 1. Problem

Giảng viên khi gặp tình huống phòng học hiện tại không phù hợp với sĩ số hoặc nhu cầu thiết bị giảng dạy cần một quy trình rõ ràng để gửi yêu cầu đổi phòng. Điều phối viên cần tra cứu phòng trống đáp ứng đủ điều kiện, kiểm tra trùng lịch tại thời điểm xác nhận (tránh race condition khi duyệt đồng thời) và phản hồi khi thiếu thông tin. Sinh viên cần nhận thông báo đúng lớp và xem lịch học hiện hành cùng sơ đồ chỉ đường tới phòng mới, đặc biệt khi phòng bị đổi sát giờ học.

Hiện tại chưa có hệ thống web tập trung cho 3 vai trò (`LECTURER`, `COORDINATOR`, `STUDENT`) quản lý dữ liệu động qua Backend API và database.

## 2. Target Users & Roles

### Business Actors (Vai trò nghiệp vụ)
- **Giảng viên (`LECTURER`):** Xem lịch giảng được phân công, gửi yêu cầu đổi phòng, theo dõi trạng thái và bổ sung thông tin khi được yêu cầu.
- **Điều phối viên (`COORDINATOR`):** Xem danh sách/chi tiết yêu cầu, tra cứu phòng trống phù hợp, duyệt đổi phòng (chống trùng lịch) hoặc yêu cầu bổ sung.
- **Sinh viên (`STUDENT`):** Xem lịch học hiện hành của lớp mình, nhận thông báo đổi phòng và xem sơ đồ chỉ đường đến phòng mới.

*(Lưu ý: PM, BA, FE, BE là vai trò team phát triển dự án, không phải actor nghiệp vụ.)*

## 3. Success Metrics

| Metric | Baseline | Target |
|---|---|---|
| Tỉ lệ hoàn thành luồng đổi phòng end-to-end (Gửi → Duyệt → Thông báo → Xem lịch/sơ đồ) | unknown — instrument first | 100% happy path hoạt động qua Backend API |
| Lỗi trùng lịch khi duyệt đồng thời (Concurrent Approval) | unknown — instrument first | 0 double-booking (tối đa 1 thao tác thành công) |
| Độ chính xác gửi thông báo đúng lớp | unknown — instrument first | 100% sinh viên thuộc lớp nhận thông báo; 0% lớp khác nhận nhầm |

---

## 4. MVP Scope — The Core Journey (Phase 1: Make the flow work)

**Core Journey:**  
`Giảng viên chọn buổi học & gửi yêu cầu (PENDING)` → `Điều phối viên xem & tra cứu phòng (hoặc yêu cầu bổ sung NEEDS_REVISION)` → `Kiểm tra lại điều kiện & duyệt đồng thời an toàn (APPROVED)` → `Cập nhật lịch buổi học & tạo Outbox thông báo` → `Sinh viên nhận thông báo đúng lớp, xem lịch mới & sơ đồ chỉ đường`.

### Business Rules cốt lõi
1. Mỗi yêu cầu gắn với một buổi học (`Session`) cụ thể; **chỉ đổi phòng**, không đổi lớp, giảng viên, ngày hoặc giờ học.
2. Phòng mới phải: **khác phòng hiện tại**, **cùng cơ sở (`Campus`)**, **đang hoạt động**, **đủ sức chứa** (`room.capacity >= request.student_count`), và **đáp ứng nhu cầu bắt buộc**.
3. Quy tắc trùng giờ: hai buổi trùng phòng khi `existing.start < target.end AND existing.end > target.start` (hai buổi nối tiếp đúng giờ không trùng).
4. Trạng thái yêu cầu: `PENDING` → `NEEDS_REVISION` → `PENDING`, hoặc `PENDING` → `APPROVED`. Yêu cầu `APPROVED` không được sửa trực tiếp; lịch sử xử lý lưu ở `RequestEvent`.
5. MVP đề xuất: tối đa 1 yêu cầu đang mở (`PENDING` / `NEEDS_REVISION`) cho mỗi buổi học; bấm xác nhận nhiều lần (idempotency) không tạo nhiều lần đổi phòng (`RoomChange`).

### Data Model (13 Entities)
`User`, `Campus`, `Room`, `RoomFeature`, `Class`, `Enrollment`, `Session`, `ChangeRequest`, `RequestEvent`, `RoomChange`, `Notification`, `Outbox`, `MapAsset`.

---

## 5. Prioritized Backlog & User Stories (open-sdlc-skills)

### Epic / Umbrella
- **[Epic] RoomShift MVP – Điều phối đổi phòng học và thông báo cho lớp** (`epic`, `product`, `sprint`)

### Phase 1 — Make the flow work (P0)

#### [US-01] [P0] [Foundation] Mô hình dữ liệu, Đăng nhập & Phân quyền 3 vai trò
- **Labels:** `feature-request`, `product`, `phase-1-flow`, `size:L`, `needs-verification`
- **Story:** Là một người dùng (`LECTURER`, `COORDINATOR`, `STUDENT`), tôi muốn đăng nhập và được phân quyền đúng vai trò trên giao diện và Backend API để bảo mật dữ liệu từng lớp/buổi học.
- **Acceptance Criteria:**
  - [ ] Thiết kế và khởi tạo 13 entities trong database (`User`, `Campus`, `Room`, `RoomFeature`, `Class`, `Enrollment`, `Session`, `ChangeRequest`, `RequestEvent`, `RoomChange`, `Notification`, `Outbox`, `MapAsset`) kèm dữ liệu qua Backend API (không hardcode trên FE).
  - [ ] Người dùng đã xác thực được chuyển đến giao diện phù hợp vai trò (`LECTURER`, `COORDINATOR`, `STUDENT`).
  - [ ] Giảng viên chỉ thao tác trên buổi học được phân công; sinh viên chỉ xem lịch và thông báo của lớp mình (`Enrollment`).
  - [ ] Backend từ chối (401/403) mọi truy cập trái quyền khi gọi API trực tiếp.
- **Blocked by:** none
- **Estimate:** build 4h · CI+review 4h · deploy+verify wait 1d

#### [US-02] [P0] [Lecturer] Xem lịch giảng dạy & Gửi yêu cầu đổi phòng học
- **Labels:** `feature-request`, `product`, `phase-1-flow`, `size:M`, `needs-verification`
- **Story:** Là một giảng viên, tôi muốn xem lịch giảng và gửi yêu cầu đổi phòng cho một buổi học cụ thể để có phòng phù hợp sĩ số và nhu cầu giảng dạy.
- **Acceptance Criteria:**
  - [ ] Hiển thị lịch giảng gồm lớp, ngày, giờ và phòng hiện hành từ Backend API.
  - [ ] Form tạo yêu cầu hiển thị buổi học đã chọn, cho nhập lý do, sĩ số (số nguyên dương) và nhu cầu phòng.
  - [ ] Gửi hợp lệ tạo `ChangeRequest` trạng thái `PENDING`; lịch buổi học (`Session`) chưa thay đổi.
  - [ ] Từ chối tạo yêu cầu trùng nếu buổi học đã có yêu cầu đang mở hoặc dữ liệu không hợp lệ, hiển thị thông báo lỗi rõ ràng.
- **Blocked by:** US-01
- **Estimate:** build 3h · CI+review 2h · deploy+verify wait 1d

#### [US-03] [P0] [Lecturer] Theo dõi yêu cầu & Bổ sung thông tin (`NEEDS_REVISION`)
- **Labels:** `feature-request`, `product`, `phase-1-flow`, `size:M`, `needs-verification`
- **Story:** Là một giảng viên, tôi muốn theo dõi danh sách/chi tiết yêu cầu, xem phản hồi bổ sung từ điều phối viên và gửi lại yêu cầu để hoàn tất quá trình đổi phòng.
- **Acceptance Criteria:**
  - [ ] Giảng viên xem được danh sách, chi tiết, lịch sử xử lý (`RequestEvent`) và trạng thái có nhãn chữ (`PENDING`, `NEEDS_REVISION`, `APPROVED`).
  - [ ] Khi trạng thái là `NEEDS_REVISION`, hiển thị lý do phản hồi cụ thể từ điều phối viên.
  - [ ] Giảng viên chỉnh sửa và gửi lại làm trạng thái chuyển từ `NEEDS_REVISION` về `PENDING`.
  - [ ] Yêu cầu đã `APPROVED` không cho phép sửa trực tiếp.
- **Blocked by:** US-02
- **Estimate:** build 2h · CI+review 2h · deploy+verify wait 1d

#### [US-04] [P0] [Coordinator] Xem danh sách yêu cầu & Tra cứu phòng trống phù hợp
- **Labels:** `feature-request`, `product`, `phase-1-flow`, `size:M`, `needs-verification`
- **Story:** Là một điều phối viên, tôi muốn xem, lọc danh sách yêu cầu và tra cứu các phòng trống đáp ứng đủ điều kiện để chọn phòng thay thế phù hợp.
- **Acceptance Criteria:**
  - [ ] Danh sách yêu cầu hiển thị lớp, cơ sở, khung giờ, sĩ số, trạng thái; hỗ trợ lọc theo ngày, cơ sở, trạng thái.
  - [ ] Chi tiết yêu cầu hiển thị lý do, nhu cầu, phòng hiện hành.
  - [ ] Danh sách phòng phù hợp chỉ trả về phòng: cùng cơ sở, khác phòng cũ, đang hoạt động, đủ sức chứa (`capacity >= sĩ số`, vd 40 SV -> 39 chỗ không hợp lệ, 40 chỗ hợp lệ), đáp ứng nhu cầu bắt buộc, không trùng khung giờ.
  - [ ] Khi không có phòng phù hợp, hiển thị empty state và cho phép tra cứu lại; yêu cầu vẫn giữ trạng thái `PENDING`.
- **Blocked by:** US-02
- **Estimate:** build 3h · CI+review 2h · deploy+verify wait 1d

#### [US-05] [P0] [Coordinator] Duyệt đổi phòng (chống trùng lịch đồng thời) & Yêu cầu bổ sung
- **Labels:** `feature-request`, `product`, `phase-1-flow`, `size:L`, `needs-verification`
- **Story:** Là một điều phối viên, tôi muốn duyệt đổi phòng an toàn khi có thao tác đồng thời hoặc gửi yêu cầu bổ sung thông tin để đảm bảo không trùng lịch và dữ liệu chính xác.
- **Acceptance Criteria:**
  - [ ] Trước khi xác nhận duyệt, hiển thị rõ phòng cũ, phòng mới, lớp, sĩ số, ngày và giờ áp dụng.
  - [ ] Chỉ cho phép duyệt yêu cầu `PENDING`; Backend kiểm tra lại toàn bộ điều kiện và trùng lịch (`existing.start < target.end AND existing.end > target.start`) tại thời điểm xác nhận.
  - [ ] Khi 2 điều phối viên duyệt đồng thời 2 buổi giao nhau vào cùng 1 phòng, tối đa 1 thao tác thành công; thao tác còn lại nhận lỗi xung đột (409) và cho phép chọn phòng khác.
  - [ ] Khi thành công: cập nhật `Session`, tạo `RoomChange`, chuyển `ChangeRequest` sang `APPROVED` và ghi sự kiện thông báo trong cùng 1 transaction; bấm xác nhận nhiều lần không tạo trùng `RoomChange`.
  - [ ] Khi thất bại: rollback toàn bộ, không đổi lịch, không chuyển `APPROVED`, không tạo thông báo.
  - [ ] Nút **Yêu cầu bổ sung** bắt buộc nhập lý do, chuyển trạng thái sang `NEEDS_REVISION` và giữ nguyên lịch học.
- **Blocked by:** US-04
- **Estimate:** build 4h · CI+review 4h · deploy+verify wait 1d

#### [US-06] [P0] [Notification] Gửi thông báo đổi phòng đúng lớp qua Outbox & Retry
- **Labels:** `feature-request`, `product`, `phase-1-flow`, `size:M`, `needs-verification`
- **Story:** Là hệ thống/điều phối viên, tôi muốn thông báo đổi phòng được gửi chính xác đến sinh viên thuộc lớp đó với cơ chế thử lại an toàn để sinh viên không bỏ lỡ thông tin.
- **Acceptance Criteria:**
  - [ ] Sau khi duyệt thành công, sinh viên thuộc đúng lớp (`Enrollment`) nhận được `Notification` trong ứng dụng.
  - [ ] Nội dung thông báo tối thiểu gồm: mã lớp, phòng cũ, phòng mới, ngày và khung giờ áp dụng.
  - [ ] Sinh viên lớp khác không nhận thông báo của buổi học này.
  - [ ] Nếu gửi thông báo lỗi sau khi lịch đã lưu, `Outbox` tự động thử lại (retry), không hoàn tác lịch đã duyệt và không tạo thông báo trùng.
- **Blocked by:** US-05
- **Estimate:** build 3h · CI+review 2h · deploy+verify wait 1d

#### [US-07] [P0] [Student] Xem lịch học hiện hành, Chi tiết thay đổi & Sơ đồ chỉ đường
- **Labels:** `feature-request`, `product`, `phase-1-flow`, `size:M`, `needs-verification`
- **Story:** Là một sinh viên, tôi muốn xem lịch học hiện hành, chi tiết đổi phòng từ thông báo và sơ đồ chỉ đường tới phòng mới để đến đúng phòng và đúng giờ.
- **Acceptance Criteria:**
  - [ ] Hiển thị lịch học gồm lớp, ngày, giờ và phòng hiện hành; buổi đã đổi phòng có dấu hiệu nhận biết và chi tiết phòng cũ/mới, ngày giờ áp dụng.
  - [ ] Khi tải lại trang hoặc mở từ thông báo, luôn hiển thị phòng hiện hành (kể cả khi đổi nhiều lần hoặc đổi sát giờ); không ảnh hưởng các buổi khác.
  - [ ] Từ chi tiết buổi học, mở sơ đồ chỉ đường (`MapAsset`) hiển thị cơ sở, tòa nhà, tầng, mã phòng và sơ đồ/hướng dẫn tới phòng hiện hành (không phải phòng cũ).
  - [ ] Nếu thiếu dữ liệu sơ đồ, hiển thị địa chỉ nội bộ của phòng và thông báo chưa có bản đồ (không tự tạo đường đi sai).
- **Blocked by:** US-05, US-06
- **Estimate:** build 3h · CI+review 2h · deploy+verify wait 1d

---

### Phase 2 — Optimize / Fast Follow (P1)

#### [US-08] [P1] [UI/UX] Responsive Mobile (≥ 375px), Trạng thái API & Đánh dấu đã đọc thông báo
- **Labels:** `feature-request`, `product`, `phase-2-optimize`, `size:M`, `needs-verification`
- **Story:** Là người dùng trên cả Desktop và Mobile, tôi muốn giao diện hiển thị rõ ràng từ 375px, có đầy đủ trạng thái loading/empty/error và đánh dấu thông báo đã đọc để sử dụng thuận tiện khi di chuyển.
- **Acceptance Criteria:**
  - [ ] Giao diện hoạt động tốt trên Desktop và Mobile từ chiều rộng `375px`.
  - [ ] Mọi màn hình gọi API đều có trạng thái `loading`, `empty`, `error` kèm nút thử lại và thông báo rõ khi dữ liệu thay đổi; không hiển thị thành công giả khi BE chưa xác nhận.
  - [ ] Phòng hiện hành và thời gian áp dụng được trình bày nổi bật; trạng thái yêu cầu có nhãn chữ (không chỉ dùng màu).
  - [ ] Sinh viên có thể đánh dấu thông báo đã đọc (`Notification.read_at`).
- **Blocked by:** US-03, US-07
- **Estimate:** build 3h · CI+review 2h · deploy+verify wait 1d

---

## 6. Out of Scope (MVP)

- Đổi ngày học, giờ học hoặc đổi cơ sở (`Campus`).
- Xếp lịch học toàn trường.
- Định vị trong nhà theo thời gian thực (real-time indoor navigation).

---

## 7. Open Questions & Assumptions (Cần BA/PM/Stakeholder chốt)

Các điểm cần xác nhận trước khi triển khai unattended (kèm **Default** theo chuẩn `open-sdlc-skills` nếu chưa có phản hồi):

| # | Question | Default if unanswered | Decides | Status |
|---|---|---|---|---|
| Q1 | Dữ liệu tài khoản, lớp, lịch học và phòng được tích hợp từ hệ thống trường hay dùng dữ liệu mẫu (seed) trong MVP? | Dùng dữ liệu mẫu (seed database) trong MVP | PM / BA | ❓ open |
| Q2 | Sĩ số lấy tự động từ danh sách lớp (`Enrollment`) hay do giảng viên nhập và xác nhận? | Tự động prefill từ `Enrollment`, cho phép giảng viên chỉnh sửa & xác nhận | BA | ❓ open |
| Q3 | Nhu cầu phòng (`RoomFeature`) gồm những thiết bị nào, và tiêu chí nào là bắt buộc? | Danh mục chuẩn (máy chiếu, âm thanh, bảng, lab/máy tính); giảng viên chọn tiêu chí bắt buộc trên form | BA | ❓ open |
| Q4 | Điều phối viên được quản lý tất cả cơ sở hay chỉ cơ sở được phân quyền? | Quản lý tất cả cơ sở trong MVP | BA / PM | ❓ open |
| Q5 | Có cho phép đổi phòng khi buổi học đã bắt đầu không? Có cần chức năng hủy hoặc từ chối yêu cầu không? | Chỉ đổi trước khi buổi học bắt đầu; chưa có hủy/từ chối trong MVP (chỉ `PENDING` / `NEEDS_REVISION` / `APPROVED`) | PM / Stakeholder | ❓ open |
| Q6 | Thông báo chỉ trong website hay cần thêm email/push? Thời gian thông báo tối đa là bao lâu? | Chỉ trong website (in-app notification) qua Outbox | PM | ❓ open |
| Q7 | Sơ đồ các tòa nhà và tầng đã có sẵn chưa? Điểm bắt đầu chỉ đường là cổng, phòng cũ hay một vị trí cố định? | Chưa có bản đồ đầy đủ → hỗ trợ `MapAsset` (ảnh/SVG + hướng dẫn) và fallback địa chỉ nội bộ | BA / FE | ❓ open |
| Q8 | Có cần trang quản trị danh mục phòng, lịch và sơ đồ hay dùng dữ liệu cung cấp sẵn? | Dùng dữ liệu cung cấp sẵn (seed/migration) trong MVP; trang quản trị thuộc Phase 2+ | PM | ❓ open |
