# SRS bổ sung: Phân tích usecase_2 — RoomShift 3.0

**Ngày:** 2026-12-02
**Trạng thái:** draft — phân tích backlog, chưa phải phê duyệt thay đổi chính sách.

**Cập nhật 2026-12-03:** Theo yêu cầu thực hiện dòng 7–12 của Project, triển khai US-05–US-10 với hạn tạo mới 12 tiếng và quyền rút theo US-07. Xem [hồ sơ nghiệm thu](../qa/usecase-05-10-acceptance.md); các ghi nhận draft ban đầu được đối chiếu với quyết định triển khai bên dưới.
**Owner:** T1 (BA/PO), phối hợp FE, BE1, BE2, T2.
**Nguồn:** [Bản nguồn được lưu cùng repository](sources/usecase_2.md).
**Baseline:** [SRS 3.0](roomshift-srs-3.0.md), đặc biệt mục 5 về chính sách đã xác nhận.
**Workflow:** `open-sdlc-skills/product/define.md`, `_shared/labels.md`, `_shared/estimates.md`, `_shared/tracker.md`.

## 1. Vấn đề, bằng chứng và mục tiêu

Giảng viên cần đổi phòng cho một buổi học khi phòng hiện tại không phù hợp. Điều phối viên cần chọn phòng hợp lệ và duyệt an toàn khi nhiều người thao tác. Sinh viên cần thấy phòng hiện hành và nhận thông báo của đúng lớp. Admin quản lý dữ liệu nền, học vụ và vận hành.

Đầu vào là backlog do người dùng cung cấp, gồm 7 epic, 29 user story, phân bổ 5 sprint và nhóm 5 người. Đây là bằng chứng về yêu cầu, không phải bằng chứng đã triển khai. Chưa có dữ liệu về tần suất sự cố, thời gian xử lý hiện tại hoặc năng lực thực tế của nhóm. Không suy ra trạng thái hoàn thành từ các báo cáo kiểm thử cũ.

| Chỉ số đề xuất | Baseline | Mục tiêu nghiệm thu |
|---|---|---|
| Hoàn thành luồng gửi → duyệt → thông báo → xem phòng mới | Chưa đo | 100% kịch bản happy path trong bộ UAT đã thống nhất |
| Trùng phòng khi duyệt đồng thời | Chưa đo | 0 lần double booking; tối đa 1 giao dịch thành công khi 2 yêu cầu tranh cùng phòng, cùng giờ |
| Thông báo đến sai lớp / thông báo trùng | Chưa đo | 0 người nhận ngoài lớp và 0 bản ghi trùng trong các ca thử lại đã xác định |

## 2. Actor và quyền hạn

| Actor | Chức năng trong nguồn | Giới hạn |
|---|---|---|
| Giảng viên (`LECTURER`) | US-03, 05–08: lịch giảng, gửi, xem lịch sử, rút, bổ sung yêu cầu | Chỉ buổi học/yêu cầu của mình; rút khi PENDING/NEEDS_REVISION theo cập nhật US-07 |
| Điều phối viên (`COORDINATOR`) | US-09–15, 17: lọc yêu cầu, claim/trả claim, tra/xếp hạng phòng, duyệt, yêu cầu bổ sung, từ chối tùy cấu hình, đổi lại sau duyệt | Phụ trách toàn trường theo baseline; quyền claim không thay thế kiểm tra trùng lịch trong transaction |
| Sinh viên (`STUDENT`) | US-04, 18, 20–21: lịch học, thông báo/đã đọc, phòng cũ–mới, sơ đồ | Chỉ lớp đã đăng ký; đích chỉ đường luôn là phòng hiện hành |
| Admin (`ADMIN`) | US-22–29: danh mục, bảo trì, học vụ, nhập dữ liệu, tài khoản/vai trò, cấu hình, thống kê, audit/retry | Không mặc nhiên có quyền duyệt; không cấp quyền điều phối qua việc gọi API quản trị |

US-01 dùng chung cho các actor. US-02 là công việc hỗ trợ phát triển/QA, không tạo thêm actor nghiệp vụ. US-16 là hành vi tự động của hệ thống; US-19 phục vụ giảng viên/điều phối viên. US-28 cho phép điều phối viên xuất báo cáo theo quyền; US-29 do Admin sử dụng.

## 3. Phạm vi và thứ tự ưu tiên

Giữ nguyên MoSCoW, sprint và SP của từng story trong nguồn. Không đổi toàn bộ Must thành P0: Must là mức cần thiết trong phiên bản/sprint tương ứng; P0 dưới đây là đề xuất luồng nghiệm thu đầu tiên. Đây chưa phải lịch giao hàng được cam kết.

Đề xuất 7 lát cắt P0 để có luồng xuyên suốt:

| Lát cắt | Story nguồn | Kết quả có thể nghiệm thu |
|---|---|---|
| P0-01: Truy cập và dữ liệu thử | US-01, 02 | Đăng nhập đúng vai trò, seed lặp không trùng, từ chối truy cập trái quyền |
| P0-02: Lịch giảng và gửi yêu cầu | US-03, 05 | Giảng viên tạo một yêu cầu hợp lệ cho buổi của mình; lịch chưa đổi |
| P0-03: Theo dõi và bổ sung | US-06, 08, 14 | Giảng viên thấy phản hồi, gửi lại; có lịch sử người và thời điểm |
| P0-04: Tiếp nhận và tìm phòng | US-09, 11, 12 | Điều phối viên tra được phòng đúng điều kiện, hiểu lý do xếp hạng |
| P0-05: Duyệt an toàn | US-13 | Cập nhật một buổi học; chống duyệt chồng và ghi sự kiện thông báo |
| P0-06: Gửi và đọc thông báo | US-18 | Đúng lớp nhận thông báo; đọc từng cái/tất cả; mở đúng buổi học |
| P0-07: Kiểm tra phòng hiện hành | US-04, 20 | Sinh viên thấy phòng mới và thông tin lần đổi áp dụng cho buổi đó |

US-22, 24–26 vẫn là Must ở Sprint 4 theo nguồn, thuộc giai đoạn quản trị sau luồng cốt lõi. US-07 giữ Must của nguồn và được đưa vào đợt triển khai theo cập nhật POLICY-01. US-10, 15–16, 19, 23, 27 là Should; US-17, 21, 28–29 là Could. Không loại bỏ sơ đồ/analytics khỏi phạm vi 3.0 đã mô tả trong baseline; chỉ ghi nhận nguồn mới dự kiến triển khai muộn hơn.

Ngoài phạm vi: tự xếp thời khóa biểu toàn trường, đổi cơ sở, đổi giảng viên/ngày/giờ bằng thao tác đổi phòng, định vị trong nhà realtime, thanh toán và tích hợp ERP chưa có chuẩn API.

## 4. Quy tắc nghiệp vụ và các khác biệt cần kiểm soát

| Mã | Vấn đề | Cách xử lý trong bản draft |
|---|---|---|
| POLICY-01 | US-07 cho giảng viên rút yêu cầu, khác baseline ban đầu | Người dùng yêu cầu triển khai US-07 trong phạm vi dòng 7–12: cho chủ yêu cầu rút khi PENDING/NEEDS_REVISION, chuyển CANCELLED, chặn APPROVED. Đây là quyết định triển khai đã ghi nhận, không phải sign-off mới của trường |
| POLICY-02 | Nguồn dùng `NEED_INFO`; baseline dùng `NEEDS_REVISION` | Dùng `NEEDS_REVISION` trong bản phân tích như tên nghiệp vụ chuẩn; ghi `NEED_INFO` là thuật ngữ nguồn. Không tự thêm enum/API alias hoặc migration |
| POLICY-03 | US-16 thêm `EXPIRED`, US-15 có `REJECTED` | `REJECTED` chỉ dùng khi cấu hình bật theo baseline. `EXPIRED` là đề xuất mới, cần chốt thời điểm chạy và chuyển trạng thái; chưa coi là đã triển khai |
| POLICY-04 | US-02 chỉ yêu cầu seed 3 vai trò, nhưng US-26 và Epic 7 cần Admin | Đề xuất bộ seed nghiệm thu bổ sung tài khoản Admin riêng; không cấp quyền duyệt cho Admin |
| POLICY-05 | Hạn tối thiểu trước khi tạo yêu cầu | Người dùng trả lời “12 tiếng”; dùng thời gian server, chấp nhận đúng ngưỡng, trả lỗi nếu còn dưới 12 tiếng. Tham số mặc định 12 giờ |
| POLICY-06 | Nguồn nêu vừa sức chứa, đủ thiết bị, cùng cơ sở như tiêu chí xếp hạng | Cùng cơ sở/đủ thiết bị là điều kiện bắt buộc. Giữ baseline: best-fit sức chứa trước, cùng tòa sau; thêm khóa phân xử ổn định khi bằng điểm là đề xuất kỹ thuật |
| POLICY-07 | Claim và các thao tác xử lý đồng thời | Phạm vi US-10 dùng nhận/trả thủ công, chủ claim kiểm soát duyệt/bổ sung/release. Khóa dòng yêu cầu bảo vệ claim/rút/duyệt; các chính sách tự hết hạn thuộc US-16 |
| POLICY-08 | US-23 cảnh báo bảo trì trùng lịch nhưng chưa nêu cho lưu hay chặn | Đề xuất chưa cho tạo xung đột mới khi chưa giải quyết buổi bị ảnh hưởng; đây là giả định chờ xác nhận, không phải quyết định |
| POLICY-09 | US-25 chưa xác định atomic cả file hay cho phép nhập dòng hợp lệ | Cần chốt chính sách commit; không nhập im lặng dữ liệu lỗi. Preview phải liệt kê lỗi theo dòng và commit kiểm tra lại ràng buộc |
| POLICY-10 | US-17 tên “thu hồi” nhưng AC chỉ mô tả đổi sang phòng khác | Giới hạn draft theo AC: một lần đổi mới có kiểm tra và thông báo mới; chưa suy ra quyền hoàn tác tùy ý hoặc sửa lịch sử cũ |

Các quy tắc kế thừa: phòng mới khác phòng hiện tại, cùng cơ sở, hoạt động, đủ sức chứa và thiết bị, không bảo trì/trùng lịch. Hai buổi giao nhau khi `existing.start < target.end AND existing.end > target.start`; hai buổi nối tiếp đúng giờ được phép. Mỗi buổi tối đa một yêu cầu đang mở. Duyệt phải kiểm tra lại ngay trong giao dịch; thất bại không đổi lịch, trạng thái hoặc tạo thông báo thành công. Thử lại thông báo không hoàn tác lịch đã duyệt và không gửi trùng.

## 5. Máy trạng thái

Luồng baseline đang có hiệu lực:

```mermaid
stateDiagram-v2
    [*] --> PENDING: Giảng viên gửi hợp lệ
    PENDING --> NEEDS_REVISION: Điều phối viên yêu cầu bổ sung và nêu lý do
    NEEDS_REVISION --> PENDING: Giảng viên bổ sung và gửi lại
    PENDING --> CANCELLED: Chủ yêu cầu rút
    NEEDS_REVISION --> CANCELLED: Chủ yêu cầu rút
    PENDING --> APPROVED: Điều phối viên duyệt phòng hợp lệ
    PENDING --> REJECTED: Chỉ khi cấu hình trường bật, có lý do
    APPROVED --> [*]
    CANCELLED --> [*]
    REJECTED --> [*]
```

`CANCELLED` được bổ sung trong US-07; sau khi rút có thể tạo lại nếu còn đủ hạn 12 tiếng và chưa có yêu cầu mở khác. `EXPIRED` (US-16) vẫn là nhánh đề xuất; US-16 cần xác định “đã qua” là `startAt` hay `endAt`. API duyệt kiểm tra buổi học chưa bắt đầu.

US-17 không sửa trực tiếp yêu cầu `APPROVED`: cần đặc tả giao dịch đổi phòng tiếp theo, giữ nguyên lịch sử và liên kết với lần đổi trước nếu được đưa vào triển khai.

## 6. Rà soát phụ thuộc và khối lượng

| Sprint nguồn | Story | Tổng SP tính lại |
|---|---|---|
| 1 | US-01, 02, 03, 05, 06 | 28 |
| 2 | US-09, 10, 11, 12, 13 | 34 |
| 3 | US-04, 07, 08, 14, 15, 16, 18, 19, 20 | **31** |
| 4 | US-22, 23, 24, 25, 26, 27 | 37 |
| 5 hoặc sau | US-17, 21, 28, 29 | 26, chưa gồm sửa lỗi/hồi quy |
| Tổng | 29 story | **156** |

Nguồn ghi Sprint 3 là 33 SP; tổng các story thực tế là 31 SP. SP chỉ là ước lượng ban đầu, không quy đổi tự động sang ngày, giờ hoặc `size:*`. Chưa có thời lượng sprint, ngày bắt đầu và throughput để đưa ra P50/P80 có căn cứ; trạng thái forecast là chưa lập, cần planning poker và dữ liệu năng lực nhóm.

Phụ thuộc quan trọng:

- US-13 phụ thuộc US-05, 09, 11, 12; US-18 phụ thuộc US-13; US-20 phụ thuộc US-04 và US-13.
- US-08/14 tạo vòng bổ sung; kiểm thử end-to-end của lát cắt này cần cả hai phía.
- US-11/13 cần dữ liệu bảo trì; UI quản lý bảo trì ở Sprint 4 không được làm bộ lọc bảo trì Sprint 2 trở thành giả lập. Có thể seed dữ liệu bảo trì từ sớm.
- US-15 phụ thuộc công tắc US-27 dự kiến Sprint 4. Nếu triển khai Sprint 3, cần cấu hình backend tối thiểu trước; mặc định baseline không mở quyền ngoài cấu hình.
- US-05 dùng hạn 12 tiếng đã chốt; cấu hình backend có trước UI cấu hình Sprint 4.
- Thông báo cho GV/điều phối viên ở US-08/14/16 và thông báo cho GV ở US-13 phụ thuộc một phần US-19 (Should). Cần nâng phần thông báo bắt buộc vào các story tương ứng hoặc chốt lại mức ưu tiên; không bỏ AC Must vì US-19 là Should.
- US-07 và US-10 được thực hiện cùng đợt; khi rút, báo người đang nhận xử lý nếu có. Khi gửi lại, báo chủ claim hoặc các điều phối viên nếu chưa có claim.
- US-13 có 13 SP và rủi ro đồng thời cao: đề xuất tách hạng mục kỹ thuật kiểm tra điều kiện/giao dịch, cập nhật lịch/audit, kiểm thử tranh chấp; giữ nguyên một ID nghiệp vụ và SP nguồn cho đến planning.

## 7. Acceptance criteria bổ sung để kiểm chứng

AC gốc được giữ nguyên trong [backlog chi tiết](roomshift-usecase-2-backlog.md). Bảng dưới là đề xuất làm rõ cho QA, không khẳng định các hành vi đã có trong mã nguồn.

| Phạm vi | Ca kiểm chứng bổ sung |
|---|---|
| US-01/26 | Người chưa đăng nhập bị chặn; sai vai trò bị 403. Khóa tài khoản phải chặn đăng nhập và cần xác định cách vô hiệu phiên đang tồn tại. Admin gọi API duyệt bị 403 |
| US-03–06 | GV A đọc/sửa buổi hoặc yêu cầu của GV B bị chặn kể cả gọi API trực tiếp. Sĩ số 0, âm, số thập phân bị từ chối. Hai lần tạo đồng thời chỉ tạo một yêu cầu mở |
| US-05 | Thử trước, đúng và sau ngưỡng thời gian cấu hình sau khi T1/PO chốt; dùng thời gian server |
| US-08/14 | Lý do trống bị từ chối. Chỉ gửi lại khi `NEEDS_REVISION`; lưu một event cho mỗi lần chuyển hợp lệ |
| US-09 | Cùng thời gian bắt đầu phải có thứ tự ổn định; không dùng mức khẩn làm quyền bỏ qua kiểm tra nghiệp vụ |
| US-10 | Hai điều phối viên claim đồng thời chỉ một người nhận thành công. Người khác không duyệt yêu cầu đang được claim; release có kiểm tra quyền |
| US-11/12 | Lớp 40 người: phòng 39 chỗ bị loại, 40 chỗ hợp lệ. Loại phòng cũ/khác cơ sở/thiếu thiết bị/bảo trì/trùng giờ; lý do xếp hạng khớp dữ liệu |
| US-11 | “Trả nhanh” chưa đo được: cần chốt số phòng/buổi học, concurrency và p95 trước kiểm thử hiệu năng; không tự cam kết SLA |
| US-13 | Hai yêu cầu tranh cùng phòng cùng giờ: tối đa một thành công. Kiểm tra trên PostgreSQL thật; H2 không đủ để kết luận khóa PostgreSQL đúng. Thử duyệt lặp và dữ liệu vừa thay đổi |
| US-15 | Cấu hình tắt: ẩn nút và API trả 403; bật: bắt buộc lý do và kiểm tra trạng thái cho phép |
| US-16 | Sau khi chốt chính sách, chạy job lặp không nhân đôi lịch sử/thông báo; cạnh tranh approve/expire không tạo trạng thái kết thúc mâu thuẫn |
| US-18–20 | SV lớp khác không nhận và không đọc được thông báo của lớp này. Đánh dấu tất cả chỉ tác động thông báo của người gọi. Retry không tạo trùng; mở thông báo cũ vẫn thấy phòng hiện hành |
| US-21 | Thiếu bản đồ vẫn hiện cơ sở/tòa/tầng; không tạo tuyến giả; đích là phòng mới nhất |
| US-22–24 | Chặn xung đột phòng/giảng viên khi tạo hoặc sửa lịch. Kiểm tra ảnh hưởng tương lai và chính sách bảo trì trước khi commit |
| US-25 | File lặp không tạo trùng; lỗi định dạng/thiếu trường/trùng khóa báo đúng dòng. Dữ liệu đổi sau preview phải được kiểm tra lại khi commit |
| US-28/29 | Báo cáo theo quyền; audit ghi actor, hành động, thời điểm. Retry thông báo bị giới hạn cho Admin và không tạo lần đổi phòng mới |

T2 chuẩn bị tối thiểu happy path, biên và phân quyền cho từng story; T1/BA/PO duyệt nghiệp vụ. Bằng chứng thực thi của US-05–US-10 được ghi riêng trong [hồ sơ nghiệm thu](../qa/usecase-05-10-acceptance.md); các story khác giữ trạng thái theo bằng chứng tương ứng.

## 8. Truy vết và gói đồng bộ GitHub

- Giữ nguyên ID nguồn `US-01`–`US-29`; ID trong SRS MVP cũ là namespace khác, không tự ghép theo số thứ tự.
- [Backlog chi tiết](roomshift-usecase-2-backlog.md) chứa 29 story với AC nguyên văn, actor, liên kết FR, sprint, MoSCoW, SP, phụ thuộc và ghi chú phân tích.
- [Manifest](github/usecase-2-backlog.json) chứa nội dung issue và khóa đánh dấu `roomshift:usecase-2:US-xx` để đối chiếu trước khi tạo/cập nhật. Nguồn được lưu kèm SHA-256 để xác minh bản phân tích.
- Một issue tổng hợp tài liệu SRS (`docs` + `product`) và các issue story (`feature-request` + `product`; US-02 dùng `chore`) là gói đề xuất. Mỗi issue chỉ có một type label; ưu tiên dùng type label tương đương đã có trong repo.
- Đối chiếu issue/Project hiện có và toàn bộ thread trước khi ghi để tránh tạo trùng hoặc ghi đè cập nhật của người khác. Không chuyển trạng thái hoàn thành theo SP hoặc theo báo cáo cũ.
- Đã xác minh board liên kết: [RoomShift Project #6](https://github.com/users/thanhhqse183846-eng/projects/6), ID `PVT_kwHOEIlAx84BuE2l`. Các issue #1–9 là backlog MVP cũ và #11–17 là nâng cấp/kiểm toán, không phải 29 story của usecase_2. Giữ nguyên trạng thái và nội dung cũ; theo dõi yêu cầu mới bằng namespace usecase_2 và liên kết ngược nơi có phạm vi liên quan.
- Xác thực GitHub qua keyring đã được kiểm tra ngoài sandbox ngày 2026-12-02. Manifest là dữ liệu chuẩn bị; kết quả ghi thực tế và URL issue/Project được lưu riêng tại `github/usecase-2-sync.json`. Không suy ra đã đồng bộ chỉ từ manifest.

## 9. Các quyết định giữ nguyên và giả định mở

Giữ các chính sách từ chối theo cấu hình, best-fit trước cùng tòa, điều phối toàn trường. Quyền rút và hạn tạo mới được cập nhật theo yêu cầu triển khai US-07 và câu trả lời 12 tiếng của người dùng; xem mục 5 SRS.

Các đề xuất chưa triển khai ở POLICY-03–04, 08–10 vẫn cần xử lý trong phạm vi các story tương ứng. Quyết định đợt này dựa trên yêu cầu thực hiện 6 dòng đã chọn và câu trả lời 12 tiếng, không suy ra từ việc chỉ gửi file hoặc yêu cầu đồng bộ SRS. Backlog tổng thể vẫn là draft cho các phần chưa được quyết định/nghiệm thu.
