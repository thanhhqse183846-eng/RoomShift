import { z } from "zod";
import { RoleSchema } from "./schemas";

export const RoomFeatureInputSchema = z.union([
  z.string().trim().min(1, "Mã thiết bị không được để trống"),
  z.object({
    featureCode: z.string().trim().min(1, "Mã thiết bị không được để trống"),
    featureLabel: z.string().trim().min(1, "Tên thiết bị không được để trống"),
  }),
  z.object({
    code: z.string().trim().min(1, "Mã thiết bị không được để trống"),
    label: z.string().trim().min(1).optional(),
  }),
]);

export type RoomFeatureInput = z.infer<typeof RoomFeatureInputSchema>;

export const UpsertCampusSchema = z.object({
  id: z.string().trim().min(1).optional(),
  name: z.string().trim().min(2, "Tên cơ sở tối thiểu 2 ký tự").max(200),
  address: z.string().trim().min(2, "Địa chỉ tối thiểu 2 ký tự").max(500),
});

export const UpsertBuildingSchema = z.object({
  id: z.string().trim().min(1).optional(),
  campusId: z.string().trim().min(1, "Vui lòng chọn cơ sở"),
  code: z.string().trim().min(1, "Mã tòa nhà không được để trống").max(50),
  name: z.string().trim().min(1, "Tên tòa nhà không được để trống").max(200),
});

export const UpsertFloorSchema = z.object({
  id: z.string().trim().min(1).optional(),
  buildingId: z.string().trim().min(1, "Vui lòng chọn tòa nhà"),
  name: z.string().trim().min(1, "Tên tầng không được để trống").max(100),
  floorNumber: z.number().int("Số tầng phải là số nguyên").min(-10).max(200),
});

export const UpsertRoomSchema = z.object({
  id: z.string().trim().min(1).optional(),
  code: z.string().trim().min(1, "Mã phòng không được để trống").max(50),
  campusId: z.string().trim().min(1, "Vui lòng chọn cơ sở"),
  building: z.string().trim().min(1, "Vui lòng nhập tòa nhà").max(100),
  floor: z.string().trim().min(1, "Vui lòng nhập tầng").max(100),
  capacity: z.number().int("Sức chứa phải là số nguyên").positive("Sức chứa phải lớn hơn 0").max(2000),
  isActive: z.boolean().optional(),
  features: z.array(RoomFeatureInputSchema).default([]),
});

export const ToggleRoomActiveSchema = z.object({
  roomId: z.string().trim().min(1, "Vui lòng chọn phòng"),
  isActive: z.boolean(),
});

export const ISO_DATETIME_WITH_OFFSET_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

const IsoDateTimeWithOffsetSchema = z
  .string()
  .trim()
  .regex(
    ISO_DATETIME_WITH_OFFSET_REGEX,
    "Thời gian phải theo định dạng ISO-8601 kèm múi giờ (ví dụ: 2026-12-02T08:00:00+07:00 hoặc ...Z)"
  )
  .refine((v) => !Number.isNaN(Date.parse(v)), "Thời gian không hợp lệ");

export const CreateMaintenanceSchema = z
  .object({
    roomId: z.string().trim().min(1, "Vui lòng chọn phòng"),
    startTime: IsoDateTimeWithOffsetSchema,
    endTime: IsoDateTimeWithOffsetSchema,
    reason: z.string().trim().min(3, "Lý do bảo trì tối thiểu 3 ký tự").max(500),
  })
  .refine(
    (data) => Date.parse(data.endTime) > Date.parse(data.startTime),
    { message: "Thời gian kết thúc phải sau thời gian bắt đầu", path: ["endTime"] }
  );

const IsoDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày phải theo định dạng YYYY-MM-DD")
  .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), "Ngày không hợp lệ");

export const UpsertSemesterSchema = z
  .object({
    id: z.string().trim().min(1).optional(),
    code: z.string().trim().min(1, "Mã học kỳ không được để trống").max(50),
    name: z.string().trim().min(2, "Tên học kỳ tối thiểu 2 ký tự").max(200),
    startDate: IsoDateSchema,
    endDate: IsoDateSchema,
    isActive: z.boolean().optional(),
  })
  .refine(
    (data) => Date.parse(`${data.endDate}T00:00:00Z`) > Date.parse(`${data.startDate}T00:00:00Z`),
    { message: "Ngày kết thúc phải sau ngày bắt đầu", path: ["endDate"] }
  );

export const UpsertSubjectSchema = z.object({
  id: z.string().trim().min(1).optional(),
  code: z.string().trim().min(1, "Mã môn học không được để trống").max(50),
  name: z.string().trim().min(2, "Tên môn học tối thiểu 2 ký tự").max(200),
  credits: z.number().int("Số tín chỉ phải là số nguyên").min(1, "Số tín chỉ tối thiểu là 1").max(20).default(3),
});

export const UpsertClassSchema = z.object({
  id: z.string().trim().min(1).optional(),
  code: z.string().trim().min(1, "Mã lớp học không được để trống").max(50),
  name: z.string().trim().min(2, "Tên lớp học tối thiểu 2 ký tự").max(200),
});

export const UpsertEnrollmentSchema = z.object({
  id: z.string().trim().min(1).optional(),
  classId: z.string().trim().min(1, "Vui lòng chọn lớp học"),
  studentId: z.string().trim().min(1, "Vui lòng chọn sinh viên"),
});

export const UpsertSessionSchema = z
  .object({
    id: z.string().trim().min(1).optional(),
    classId: z.string().trim().min(1, "Vui lòng chọn lớp học"),
    lecturerId: z.string().trim().min(1, "Vui lòng chọn giảng viên"),
    roomId: z.string().trim().min(1, "Vui lòng chọn phòng học"),
    startTime: IsoDateTimeWithOffsetSchema,
    endTime: IsoDateTimeWithOffsetSchema,
    confirmApprovedOverride: z.boolean().optional(),
  })
  .refine(
    (data) => Date.parse(data.endTime) > Date.parse(data.startTime),
    { message: "Thời gian kết thúc phải sau thời gian bắt đầu", path: ["endTime"] }
  );

export const CsvEntityTypeSchema = z.enum(["rooms", "sessions"]);
export type CsvEntityType = z.infer<typeof CsvEntityTypeSchema>;

export const CsvImportRequestSchema = z.object({
  entityType: CsvEntityTypeSchema,
  csvText: z.string().min(1, "Nội dung CSV không được để trống"),
  mode: z.enum(["preview", "commit"]).optional(),
  action: z.enum(["preview", "commit"]).optional(),
});

export const CreateUserSchema = z.object({
  name: z.string().trim().min(2, "Họ tên tối thiểu 2 ký tự").max(200),
  email: z.string().trim().email("Email không hợp lệ").max(200),
  password: z.string().min(6, "Mật khẩu tối thiểu 6 ký tự").max(200),
  role: RoleSchema,
});

export const UpdateUserRoleSchema = z.object({
  userId: z.string().trim().min(1, "Vui lòng chọn người dùng"),
  role: RoleSchema,
});

export const ToggleUserActiveSchema = z.object({
  userId: z.string().trim().min(1, "Vui lòng chọn người dùng"),
  isActive: z.boolean(),
});

export const RankingWeightsSchema = z.object({
  capacityFit: z.number().finite().min(0, "Trọng số không được âm").max(100, "Trọng số tối đa 100"),
  sameBuilding: z.number().finite().min(0, "Trọng số không được âm").max(100, "Trọng số tối đa 100"),
  featureMatch: z.number().finite().min(0, "Trọng số không được âm").max(100, "Trọng số tối đa 100"),
});

export const UpdateSystemSettingsSchema = z.object({
  allowReject: z.boolean().optional(),
  minLeadHours: z
    .number()
    .int("Số giờ báo trước tối thiểu phải là số nguyên")
    .min(0, "Số giờ báo trước tối thiểu không được âm")
    .max(720, "Số giờ báo trước tối đa là 720")
    .optional(),
  rankingWeights: RankingWeightsSchema.partial().optional(),
});
