RoomShift 3.0 – Product Backlog (User Story)
Backlog theo lát cắt chức năng của từng sprint, kèm acceptance criteria (AC), mức ưu tiên (MoSCoW) và ước lượng sơ bộ (SP = story point). Nhóm 5 người: FE, BE1, BE2, T1 (Tester kiêm BA/PO), T2 (Tester).
Epic 1: Xác thực và dữ liệu nền (Sprint 1)
US-01. Đăng nhập, đăng xuất theo vai trò — Must · 5 SP · FE + BE1
Là người dùng, tôi muốn đăng nhập để vào đúng giao diện của vai trò mình.
• Đăng nhập đúng được chuyển tới trang của vai trò; sai thông tin thì báo lỗi rõ ràng.
• Truy cập route hoặc API của vai trò khác trả về 403 và không hiện dữ liệu.
• Đăng xuất xóa phiên; hết phiên thì quay lại trang đăng nhập.
US-02. Dữ liệu nền: tài khoản, lớp, ánh xạ GV/SV–lớp — Must · 5 SP · BE2 + T2
Là nhóm phát triển, chúng ta cần dữ liệu mẫu để các luồng chạy được.
• Seed có đủ 3 vai trò, ít nhất 2 cơ sở, nhiều phòng với sức chứa và thiết bị khác nhau, vài lớp và lịch học.
• GV chỉ gắn với lớp của mình; SV gắn với các lớp đã đăng ký.
• Chạy seed lại không tạo bản ghi trùng.
Epic 2: Lịch học
US-03. GV xem lịch giảng và chi tiết buổi học — Must · 5 SP · FE + BE2 · Sprint 1
• Chỉ hiện buổi được phân công cho GV đó.
• Chi tiết gồm lớp, môn, ngày giờ, phòng hiện tại, sĩ số, cơ sở.
• Có lọc theo tuần hoặc ngày.
US-04. SV xem lịch học và chi tiết buổi học — Must · 3 SP · FE + BE2 · Sprint 3
• Chỉ hiện buổi của các lớp mình tham gia.
• Buổi đã đổi phòng hiển thị phòng mới.
Epic 3: Yêu cầu đổi phòng, phía giảng viên
US-05. Tạo yêu cầu đổi phòng — Must · 8 SP · FE + BE1 · Sprint 1
• Chỉ chọn được buổi học của mình, chưa diễn ra và còn đủ hạn tối thiểu.
• Bắt buộc nhập lý do, sĩ số (số nguyên dương), có thể chọn nhu cầu thiết bị.
• Một buổi chỉ có một yêu cầu đang xử lý; tạo trùng thì báo lỗi.
• Tạo xong có trạng thái PENDING và ghi vào lịch sử.
US-06. Xem danh sách, chi tiết, trạng thái, lịch sử yêu cầu của mình — Must · 5 SP · FE + BE1 · Sprint 1
• Chỉ thấy yêu cầu của mình, lọc theo trạng thái.
• Lịch sử hiện từng bước (ai, lúc nào, trạng thái, lý do).
US-07. Rút yêu cầu — Must · 3 SP · FE + BE1 · Sprint 3
• Chỉ rút được khi PENDING hoặc NEED_INFO; đã duyệt thì chặn.
• Rút xong chuyển sang CANCELLED, thông báo cho điều phối viên đang nhận xử lý (nếu có).
US-08. Đọc phản hồi, bổ sung và gửi lại — Must · 5 SP · FE + BE1 · Sprint 3
• Khi NEED_INFO, GV thấy lý do điều phối viên yêu cầu bổ sung.
• Gửi lại thì trở về PENDING (ghi lịch sử) và điều phối viên được báo.
• Yêu cầu đã duyệt không sửa được.
Epic 4: Điều phối viên
US-09. Xem danh sách, chi tiết, lọc yêu cầu — Must · 5 SP · FE + BE1 · Sprint 2
• Lọc theo ngày, cơ sở, trạng thái; mặc định xếp theo độ khẩn (buổi sắp diễn ra lên trước).
• Chi tiết gồm lý do, sĩ số, thiết bị, buổi học hiện tại, lịch sử.
US-10. Nhận xử lý yêu cầu (claim) — Should · 3 SP · FE + BE1 · Sprint 2
• Khi một người đang xử lý thì người khác thấy "đang xử lý bởi ..." và không duyệt chồng.
• Có thể trả lại để người khác nhận.
US-11. Tra cứu phòng trống — Must · 8 SP · FE + BE2 · Sprint 2
• Lọc theo sức chứa, thiết bị, cơ sở, khung giờ của buổi.
• Không hiện phòng đang bảo trì hoặc đã có buổi học trùng khung giờ.
• Kết quả trả nhanh, có thông báo khi không có phòng phù hợp.
US-12. Danh sách phòng được xếp hạng — Must · 5 SP · FE + BE2 · Sprint 2
• Xếp hạng theo tiêu chí đã chốt (sức chứa vừa đủ, đủ thiết bị, cùng cơ sở).
• Mỗi phòng hiển thị lý do điểm (ví dụ: dư 5 chỗ, đủ máy chiếu).
US-13. Chọn phòng và duyệt đổi phòng — Must · 13 SP · FE + BE1 (+ BE2) · Sprint 2
• Khi duyệt, kiểm tra lại sức chứa, thiết bị, bảo trì, trùng lịch trong một transaction.
• Nếu phòng vừa bị người khác lấy thì báo lỗi dễ hiểu và không thay đổi dữ liệu.
• Duyệt xong: cập nhật lịch của đúng buổi đó (giữ nguyên lớp, giảng viên, ngày, giờ), trạng thái APPROVED, ghi phòng cũ và phòng mới, ai duyệt, lúc nào.
• Phát sinh thông báo cho lớp, GV (xem Epic 5).
US-14. Yêu cầu giảng viên bổ sung thông tin — Must · 3 SP · FE + BE1 · Sprint 3
• Bắt buộc nhập lý do; chuyển sang NEED_INFO và báo GV.
US-15. Từ chối yêu cầu — Should · 3 SP · FE + BE1 · Sprint 3
• Chỉ khả dụng khi cấu hình cho phép; bắt buộc lý do; GV luôn thấy lý do.
• Nếu cấu hình tắt thì nút ẩn và API trả 403.
US-16. Tự động hết hạn yêu cầu (EXPIRED) — Should · 3 SP · BE1 + T2 · Sprint 3
• Buổi học đã qua mà yêu cầu chưa xử lý thì chuyển EXPIRED, có ghi lịch sử và báo GV.
US-17. Thu hồi hoặc đổi lại sau khi duyệt — Could · 8 SP · FE + BE1 · Sprint 5 hoặc sau
• Điều phối viên đổi sang phòng khác cho buổi đã duyệt, kiểm tra như duyệt lần đầu, thông báo lại cho lớp.
Epic 5: Thông báo
US-18. Thông báo đổi phòng cho đúng lớp, đánh dấu đã đọc — Must · 5 SP · FE + BE2 · Sprint 3
• Chỉ SV thuộc lớp của buổi đó nhận thông báo.
• Có đếm chưa đọc, đánh dấu đã đọc từng cái hoặc tất cả.
• Mở thông báo dẫn tới chi tiết buổi học.
US-19. Thông báo cho giảng viên và điều phối viên — Should · 3 SP · FE + BE2 · Sprint 3
• GV nhận khi duyệt, từ chối, cần bổ sung; điều phối viên nhận khi có yêu cầu mới hoặc yêu cầu gửi lại.
Epic 6: Sinh viên
US-20. Xem phòng hiện hành và thay đổi phòng cũ → mới — Must · 3 SP · FE + BE2 · Sprint 3
• Chi tiết buổi hiển thị rõ phòng cũ, phòng mới, thời điểm thay đổi.
US-21. Sơ đồ và hướng dẫn đến phòng — Could · 5 SP · FE + BE2 · Sprint 5
• Có sơ đồ/hướng dẫn nếu đã có dữ liệu; nếu chưa, hiển thị cơ sở, tòa, tầng.
Epic 7: Quản trị (Admin)
US-22. Quản lý cơ sở, tòa, tầng, phòng, thiết bị — Must · 8 SP · FE + BE2 · Sprint 4
• Thêm, sửa, xem; xóa là xóa mềm (vô hiệu hóa).
• Chặn vô hiệu hóa phòng đang có buổi học tương lai hoặc đổi phòng đã duyệt, kèm lý do rõ.
US-23. Lịch bảo trì phòng — Should · 5 SP · FE + BE2 · Sprint 4
• Khi tạo lịch bảo trì trùng buổi học đã xếp phòng thì cảnh báo, liệt kê buổi bị ảnh hưởng.
• Phòng bảo trì không xuất hiện trong tra cứu phòng trống.
US-24. Quản lý dữ liệu học vụ — Must · 8 SP · FE + BE2 · Sprint 4
• CRUD học kỳ, môn học, lớp, lịch học; có kiểm tra ràng buộc (không trùng giờ phòng/giảng viên).
• Sửa lịch có đổi phòng đã duyệt thì cảnh báo và yêu cầu xác nhận.
US-25. Nhập dữ liệu CSV/Excel — Must · 8 SP · FE + BE2 · Sprint 4
• Quy trình: tải lên → xem trước → kiểm tra hợp lệ (báo lỗi theo dòng) → xác nhận nhập.
• Chạy lại cùng tệp không sinh trùng; dòng lỗi không làm hỏng dòng đúng.
US-26. Quản lý người dùng và gán vai trò — Must · 5 SP · FE + BE1 · Sprint 4
• Tạo, khóa/mở khóa tài khoản, gán vai trò (gồm cấp COORDINATOR cho người thay thế).
• Quản trị viên không mặc nhiên có quyền duyệt yêu cầu.
US-27. Cấu hình hệ thống — Should · 3 SP · FE + BE1 · Sprint 4
• Công tắc cho phép từ chối, hạn tối thiểu để tạo yêu cầu, tham số xếp hạng (nếu có).
US-28. Thống kê và xuất báo cáo — Could · 8 SP · FE + BE2 · Sprint 5
• Thống kê số yêu cầu theo trạng thái, thời gian xử lý trung bình, phòng được chọn nhiều.
• Xuất CSV/Excel theo quyền (điều phối viên, Admin).
US-29. Nhật ký thao tác và giám sát thông báo lỗi — Could · 5 SP · BE1 + BE2 · Sprint 5
• Ghi lại thao tác quan trọng (ai, làm gì, lúc nào); Admin xem và thử gửi lại thông báo lỗi.
Tổng quan theo sprint
Sprint
Story
Tổng SP (gần đúng)
1
US-01, 02, 03, 05, 06
28
2
US-09, 10, 11, 12, 13
34
3
US-04, 07, 08, 14, 15, 16, 18, 19, 20
33
4
US-22, 23, 24, 25, 26, 27
37
5
US-17, 21, 28, 29 + sửa lỗi và hồi quy
Linh hoạt
Sprint 2 và 4 nặng nhất; có thể dời US-10 (claim), US-23 (bảo trì), US-27 (cấu hình) sang sau nếu thiếu thời gian vì đều là Should.
Lưu ý khi dùng backlog
• Con số SP chỉ là ước lượng ban đầu: cả nhóm nên ước lượng lại ở planning bằng planning poker.
• Thứ tự phụ thuộc: US-13 (duyệt) phụ thuộc US-11 và US-12 (tra cứu, xếp hạng); US-18 phụ thuộc US-13.
• Việc cần chốt trước khi vào sprint: máy trạng thái, tiêu chí xếp hạng, hạn tối thiểu tạo yêu cầu (T1/BA chốt từ Sprint 0).
• T2 viết test case song song: mỗi story nên có ít nhất một test đường đi chính, một test biên (ví dụ trùng phòng, vượt sức chứa), một test phân quyền.