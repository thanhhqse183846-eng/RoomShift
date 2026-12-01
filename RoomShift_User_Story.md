# User Story: RoomShift – Điều phối đổi phòng học và thông báo cho lớp

**Vai trò đề xuất:** Stakeholder  
**Mục tiêu sản phẩm:** Xây dựng website hỗ trợ giảng viên gửi yêu cầu đổi phòng học, điều phối viên tìm và duyệt phòng phù hợp, sinh viên nhận thông báo và xem lịch học cập nhật cùng sơ đồ chỉ đường đến phòng mới.

---

## 1. User Story (MVP)

### US01 – Giảng viên (Lecturer)
**Là một** giảng viên,  
**Tôi muốn** chọn buổi học, gửi yêu cầu đổi phòng và theo dõi quá trình xử lý,  
**Để** có phòng học phù hợp với sĩ số và nhu cầu giảng dạy.

### US02 – Điều phối viên (Coordinator)
**Là một** điều phối viên,  
**Tôi muốn** tra cứu phòng trống, kiểm tra điều kiện, duyệt đổi phòng hoặc yêu cầu giảng viên bổ sung thông tin,  
**Để** bố trí phòng phù hợp, tránh trùng lịch và đảm bảo thông tin đến đúng lớp.

### US03 – Sinh viên (Student)
**Là một** sinh viên,  
**Tôi muốn** xem lịch học hiện hành, nhận thông báo đổi phòng và xem sơ đồ chỉ đường,  
**Để** đến đúng phòng và đúng giờ, kể cả khi phòng được đổi sát giờ học.

---

## 2. Bối cảnh & Yêu cầu nghiệp vụ

- Website hỗ trợ ba vai trò: `LECTURER`, `COORDINATOR`, `STUDENT`.
- Mỗi yêu cầu gắn với một buổi học cụ thể; chỉ thay đổi phòng, không thay đổi lớp, giảng viên, ngày hoặc giờ học.
- Phòng mới phải khác phòng hiện tại, cùng cơ sở, còn hoạt động, đủ sức chứa và đáp ứng nhu cầu bắt buộc của lớp.
- Hệ thống phải kiểm tra trùng lịch ngay khi điều phối viên xác nhận, không chỉ lúc tìm kiếm phòng.
- Trạng thái yêu cầu gồm `PENDING` (Đang chờ), `NEEDS_REVISION` (Cần bổ sung), `APPROVED` (Đã duyệt).
- Khi duyệt thành công, lịch của đúng buổi học được cập nhật và thông báo được gửi đến đúng lớp, bao gồm phòng cũ, phòng mới, ngày và giờ áp dụng.
- Dữ liệu được quản lý qua Backend API và database, không hardcode trên giao diện.
- MVP hỗ trợ thông báo trong ứng dụng và đổi phòng sát giờ trước khi buổi học bắt đầu. Chính sách đổi khi đang học cần xác nhận thêm.
- Sơ đồ chỉ đường sử dụng dữ liệu sơ đồ cơ sở/tòa nhà/tầng; nếu chưa có dữ liệu, hiển thị thông tin vị trí thay thế.
- Ngoài phạm vi MVP: đổi giờ học, đổi cơ sở, xếp lịch toàn trường và định vị trong nhà theo thời gian thực.

### 2.1. Luồng nghiệp vụ và màn hình (Screen Flow)

| Actor | Luồng màn hình chính |
| :--- | :--- |
| Giảng viên | Đăng nhập → Lịch giảng → Tạo yêu cầu → Danh sách yêu cầu → Chi tiết → Bổ sung (nếu cần) |
| Điều phối viên | Đăng nhập → Danh sách yêu cầu → Chi tiết → Tra phòng → Xác nhận duyệt; hoặc Yêu cầu bổ sung |
| Sinh viên | Đăng nhập → Lịch lớp → Chi tiết buổi học → Sơ đồ chỉ đường; hoặc Thông báo → Chi tiết buổi học |

```mermaid
flowchart TD
    A[Giảng viên chọn buổi học] --> B[Gửi yêu cầu đổi phòng]
    B --> C[PENDING]
    C --> D[Điều phối viên xem yêu cầu]
    D --> E{Thông tin đầy đủ?}
    E -- Không --> F[NEEDS_REVISION]
    F --> G[Giảng viên bổ sung và gửi lại]
    G --> C
    E -- Có --> H[Tra cứu và chọn phòng]
    H --> I[Kiểm tra lại khi xác nhận]
    I --> J{Phòng còn hợp lệ?}
    J -- Không --> H
    J -- Có --> K[Cập nhật lịch và APPROVED]
    K --> L[Gửi thông báo đúng lớp]
    L --> M[Sinh viên xem lịch mới và sơ đồ]
```

### 2.2. Dữ liệu chính (Data)

| Entity | Dữ liệu chính |
| :--- | :--- |
| `User` | ID, họ tên, email, vai trò |
| `Campus` | ID, tên cơ sở |
| `Room` | ID, mã phòng, cơ sở, tòa nhà, tầng, sức chứa, trạng thái hoạt động |
| `RoomFeature` | Phòng, thiết bị hoặc tiện ích |
| `Class` | ID, mã lớp |
| `Enrollment` | Lớp, sinh viên |
| `Session` | Lớp, giảng viên, phòng hiện hành, thời gian bắt đầu/kết thúc, phiên bản |
| `ChangeRequest` | Buổi học, người tạo, lý do, sĩ số, nhu cầu, trạng thái, thời điểm, phiên bản |
| `RequestEvent` | Yêu cầu, người xử lý, hành động, phản hồi, thời điểm |
| `RoomChange` | Yêu cầu, buổi học, phòng cũ/mới, người duyệt, thời điểm áp dụng, khung giờ |
| `Notification` | Lần đổi phòng, người nhận, thời điểm tạo/đọc |
| `Outbox` | Lần đổi phòng, trạng thái gửi, số lần thử, thời điểm thử lại |
| `MapAsset` | Cơ sở, tòa nhà, tầng, dữ liệu sơ đồ, hướng dẫn |

---

## 3. Acceptance Criteria (Tiêu chí chấp nhận)

### AC1: Đăng nhập và phân quyền
- Người dùng đã xác thực được chuyển đến giao diện phù hợp với vai trò.
- Giảng viên chỉ thao tác trên buổi học được phân công; sinh viên chỉ xem lịch và thông báo của lớp mình.
- Backend từ chối truy cập trái quyền, kể cả khi người dùng gọi API trực tiếp.

### AC2: Giảng viên gửi yêu cầu đổi phòng
- Hiển thị lịch giảng gồm lớp, ngày, giờ và phòng hiện hành.
- Form yêu cầu hiển thị buổi học đã chọn và cho nhập lý do, sĩ số dương, nhu cầu phòng.
- Khi gửi hợp lệ, tạo yêu cầu `PENDING`; lịch học chưa thay đổi.
- Nếu dữ liệu không hợp lệ hoặc đã có yêu cầu đang mở cho buổi đó, hiển thị thông báo và không tạo yêu cầu trùng (quy tắc một yêu cầu mở là đề xuất MVP).

### AC3: Theo dõi và bổ sung yêu cầu
- Giảng viên xem danh sách, chi tiết và trạng thái yêu cầu.
- Khi điều phối viên yêu cầu bổ sung, hiển thị lý do cụ thể.
- Giảng viên sửa nội dung và gửi lại; trạng thái chuyển từ `NEEDS_REVISION` về `PENDING`.
- Yêu cầu đã duyệt không được sửa trực tiếp; lịch sử xử lý được lưu lại.

### AC4: Điều phối viên xem và tra cứu phòng
- Hiển thị danh sách yêu cầu với lớp, cơ sở, khung giờ, sĩ số và trạng thái; hỗ trợ lọc theo ngày, cơ sở, trạng thái.
- Khi mở chi tiết, hiển thị lý do, nhu cầu và phòng hiện hành.
- Danh sách phòng phù hợp chỉ gồm phòng cùng cơ sở, khác phòng cũ, đang hoạt động, đủ sức chứa, đáp ứng nhu cầu bắt buộc và không trùng giờ.
- Nếu lớp có 40 sinh viên, phòng 39 chỗ không hợp lệ; phòng 40 chỗ đủ điều kiện về sức chứa.
- Nếu không có phòng phù hợp, hiển thị trạng thái trống và cho phép tra cứu lại; yêu cầu vẫn `PENDING`.

### AC5: Duyệt đổi phòng và chống trùng lịch
- Trước khi xác nhận, hiển thị phòng cũ, phòng mới, lớp, sĩ số, ngày và giờ áp dụng.
- Chỉ cho phép duyệt yêu cầu `PENDING`.
- Backend kiểm tra lại trạng thái yêu cầu, lịch hiện hành, cơ sở, sức chứa, nhu cầu và lịch phòng đích tại thời điểm xác nhận.
- Hai buổi trùng phòng khi thời gian giao nhau: `existing.start < target.end AND existing.end > target.start`. Hai buổi nối tiếp đúng giờ không bị coi là trùng.
- Nếu hai điều phối viên đồng thời duyệt hai buổi giao nhau vào cùng phòng, tối đa một thao tác thành công; thao tác còn lại nhận lỗi xung đột và có thể chọn phòng khác.
- Nếu xác nhận thất bại, không đổi lịch, không chuyển trạng thái `APPROVED`, không tạo thông báo đổi phòng.
- Nếu thành công, cập nhật đúng buổi học, lưu lịch sử phòng cũ/mới và chuyển yêu cầu sang `APPROVED` trong cùng giao dịch với sự kiện thông báo.
- Bấm xác nhận nhiều lần không tạo nhiều lần đổi phòng cho cùng yêu cầu.

### AC6: Điều phối viên yêu cầu bổ sung
- Có nút **Yêu cầu bổ sung** trên chi tiết yêu cầu đang chờ.
- Bắt buộc nhập lý do trước khi gửi phản hồi.
- Sau khi gửi thành công, yêu cầu chuyển sang `NEEDS_REVISION`; lịch học giữ nguyên.
- Giảng viên có thể đọc phản hồi và gửi lại yêu cầu đã chỉnh sửa.

### AC7: Gửi thông báo đúng lớp
- Sau khi duyệt thành công, sinh viên thuộc đúng lớp nhận được thông báo trong ứng dụng.
- Nội dung tối thiểu: mã lớp, phòng cũ, phòng mới, ngày và khung giờ áp dụng.
- Sinh viên lớp khác không nhận thông báo của buổi học này.
- Nếu gửi thông báo thất bại sau khi lịch đã được lưu, hệ thống thử gửi lại, không hoàn tác lịch đã duyệt và không tạo thông báo trùng.
- Đề xuất cho phép đánh dấu thông báo đã đọc.

### AC8: Sinh viên xem lịch hiện hành
- Hiển thị lịch học gồm lớp, ngày, giờ và phòng hiện hành của từng buổi.
- Buổi đã đổi phòng có dấu hiệu nhận biết và chi tiết thay đổi gồm phòng cũ/mới, ngày giờ áp dụng.
- Khi tải lại hoặc mở chi tiết từ thông báo, phòng hiển thị phải là phòng hiện hành, kể cả khi đổi sát giờ hoặc đã đổi nhiều lần.
- Việc đổi phòng một buổi không làm thay đổi lịch các buổi khác.

### AC9: Hiển thị sơ đồ chỉ đường
- Từ chi tiết buổi học, sinh viên có thể mở sơ đồ tới phòng mới.
- Hiển thị cơ sở, tòa nhà, tầng, mã phòng và sơ đồ/hướng dẫn nếu dữ liệu có sẵn.
- Đích chỉ đường phải là phòng hiện hành, không phải phòng cũ.
- Nếu thiếu sơ đồ, vẫn hiển thị địa chỉ nội bộ của phòng và thông báo chưa có bản đồ; không tự tạo đường đi sai thực tế.

### AC10: Dữ liệu động và xử lý trạng thái giao diện
- Lịch học, phòng, yêu cầu và thông báo được lấy từ Backend API.
- Giao diện có trạng thái loading, empty, error và khả năng thử lại phù hợp.
- Khi có lỗi xác nhận hoặc dữ liệu đã thay đổi, hiển thị thông báo rõ ràng và cho phép làm mới dữ liệu.
- Không hiển thị thành công khi Backend chưa xác nhận lưu thành công.

### AC11: Responsive và trải nghiệm sử dụng
- Giao diện hoạt động trên Desktop và Mobile; đề xuất kiểm tra từ chiều rộng 375px.
- Các thao tác gửi yêu cầu, duyệt và đọc thông báo dễ nhận biết.
- Trạng thái yêu cầu có nhãn chữ, không chỉ phân biệt bằng màu sắc.
- Phòng hiện hành và thời gian áp dụng được trình bày nổi bật để sinh viên dễ nhận biết khi đổi sát giờ.

---

## 4. Phân công & Kỳ vọng phối hợp

| Vai trò | Trách nhiệm chính |
| :--- | :--- |
| **PM** | Chốt phạm vi MVP, ưu tiên backlog, lập timeline, theo dõi tiến độ và phụ thuộc giữa các module. |
| **BA** | Làm rõ nghiệp vụ với Stakeholder, xây dựng SRS, Use Case, Screen Flow, Business Rules, Acceptance Criteria và kịch bản UAT. |
| **FE** | Thiết kế giao diện theo ba vai trò; xây dựng màn hình lịch học, yêu cầu, tra phòng, duyệt, thông báo và sơ đồ; tích hợp API và xử lý trạng thái giao diện. |
| **BE** | Thiết kế database, API, phân quyền, kiểm tra phòng trống, giao dịch chống trùng lịch, cập nhật lịch và cơ chế thông báo đúng lớp. |
| **Cả team** | Review tích hợp FE–BE, kiểm thử nghiệp vụ, phân quyền, duyệt đồng thời, thông báo và responsive trước demo. |

Thứ tự triển khai đề xuất: dữ liệu nền và phân quyền → chức năng giảng viên → điều phối viên và duyệt chống trùng → lịch, thông báo sinh viên → sơ đồ và kiểm thử tích hợp.

---

## 5. Câu hỏi mở cần BA/PM làm rõ

1. Dữ liệu tài khoản, lớp, lịch học và phòng được tích hợp từ hệ thống trường hay sử dụng dữ liệu mẫu trong MVP?
2. Sĩ số lấy tự động từ danh sách lớp hay do giảng viên nhập và xác nhận?
3. Nhu cầu phòng gồm những thiết bị nào, và tiêu chí nào là bắt buộc?
4. Điều phối viên được quản lý tất cả cơ sở hay chỉ cơ sở được phân quyền?
5. Có cho phép đổi phòng khi buổi học đã bắt đầu không? Có cần chức năng hủy hoặc từ chối yêu cầu không?
6. Thông báo chỉ trong website hay cần thêm email/push? Thời gian thông báo tối đa là bao lâu?
7. Sơ đồ các tòa nhà và tầng đã có sẵn chưa? Điểm bắt đầu chỉ đường là cổng, phòng cũ hay một vị trí cố định?
8. Có cần trang quản trị danh mục phòng, lịch và sơ đồ hay dùng dữ liệu được cung cấp sẵn?

---

**Nguồn:** Requirement số 2 – Điều phối đổi phòng học và thông báo cho lớp; tài liệu `RoomShift_SRS.docx` phiên bản 0.1.  
**Ghi chú:** RoomShift là tên đề xuất. Cơ chế đăng nhập, thông báo trong ứng dụng, giới hạn một yêu cầu đang mở, mô hình dữ liệu, retry và phân công là các đề xuất thiết kế MVP; chính sách chưa rõ được đưa vào mục 5 để xác nhận. PM/BA/FE/BE là vai trò phát triển dự án, không phải actor nghiệp vụ. Ba actor nghiệp vụ là giảng viên, điều phối viên và sinh viên.
