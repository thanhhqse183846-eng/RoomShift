import { z } from "zod";

export const RoleSchema = z.enum(["LECTURER", "COORDINATOR", "STUDENT", "ADMIN"]);
export type Role = z.infer<typeof RoleSchema>;

export const RequestStatusSchema = z.enum(["PENDING", "NEEDS_REVISION", "APPROVED"]);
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
