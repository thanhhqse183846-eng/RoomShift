import { z } from "zod";

export const RoleSchema = z.enum(["LECTURER", "COORDINATOR", "STUDENT", "ADMIN"]);
export type Role = z.infer<typeof RoleSchema>;

export const RequestStatusSchema = z.enum(["PENDING", "NEEDS_REVISION", "APPROVED", "REJECTED", "EXPIRED"]);
export type RequestStatus = z.infer<typeof RequestStatusSchema>;

export const LoginInputSchema = z.object({
  email: z.string().trim().email("Email không hợp lệ"),
  password: z.string().min(1, "Vui lòng nhập mật khẩu"),
});

export const CreateChangeRequestSchema = z.object({
  sessionId: z.string().min(1, "Vui lòng chọn buổi học"),
  reason: z.string().trim().min(5, "Lý do đổi phòng cần tối thiểu 5 ký tự").max(500),
  studentCount: z.number().int("Sĩ số phải là số nguyên").positive("Sĩ số phải lớn hơn 0").max(1000),
  requiredFeatures: z.array(z.string().min(1)).default([]),
  referenceNowIso: z.string().optional(),
});

export const ResubmitChangeRequestSchema = z.object({
  reason: z.string().trim().min(5, "Lý do đổi phòng cần tối thiểu 5 ký tự").max(500),
  studentCount: z.number().int("Sĩ số phải là số nguyên").positive("Sĩ số phải lớn hơn 0").max(1000),
  requiredFeatures: z.array(z.string().min(1)).default([]),
});

export const ApproveRequestSchema = z.object({
  targetRoomId: z.string().min(1, "Vui lòng chọn phòng mới"),
});

export const RequestRevisionSchema = z.object({
  comment: z.string().trim().min(3, "Vui lòng nhập lý do yêu cầu bổ sung").max(500),
});

export const CoordinatorFilterSchema = z.object({
  date: z.string().optional(),
  campusId: z.string().optional(),
  status: RequestStatusSchema.optional(),
});

export const RejectRequestSchema = z.object({
  reason: z.string().trim().min(3, "Vui lòng nhập lý do từ chối").max(500),
});

export const CampusInputSchema = z.object({
  name: z.string().trim().min(2, "Tên cơ sở cần tối thiểu 2 ký tự").max(120),
  address: z.string().trim().min(3, "Địa chỉ cần tối thiểu 3 ký tự").max(250),
});

export const RoomInputSchema = z.object({
  code: z.string().trim().min(2, "Mã phòng cần tối thiểu 2 ký tự").max(40),
  campusId: z.string().min(1, "Vui lòng chọn cơ sở"),
  building: z.string().trim().min(1, "Vui lòng nhập tòa nhà").max(60),
  floor: z.string().trim().min(1, "Vui lòng nhập tầng").max(40),
  capacity: z.number().int("Sức chứa phải là số nguyên").positive("Sức chứa phải lớn hơn 0").max(2000),
  features: z.array(z.string().min(1)).default([]),
});

export const CreateMaintenanceSchema = z.object({
  roomId: z.string().min(1, "Vui lòng chọn phòng"),
  startTime: z.string().min(10, "Thời gian bắt đầu không hợp lệ"),
  endTime: z.string().min(10, "Thời gian kết thúc không hợp lệ"),
  reason: z.string().trim().min(3, "Vui lòng nhập lý do bảo trì").max(500),
  confirmOverlap: z.boolean().optional().default(false),
});

export const ReassignRequestSchema = z.object({
  targetRoomId: z.string().min(1, "Vui lòng chọn phòng mới thay thế"),
  reason: z.string().trim().max(500).optional().default(""),
});

export const UpdateSystemSettingsSchema = z.object({
  allowReject: z.boolean(),
});

export const ExpireRequestsSchema = z.object({
  referenceNowIso: z.string().optional(),
});
