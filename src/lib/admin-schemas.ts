import { z } from "zod";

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

export const CreateMaintenanceSchema = z
  .object({
    roomId: z.string().trim().min(1, "Vui lòng chọn phòng"),
    startTime: z.string().trim().min(1, "Vui lòng chọn thời gian bắt đầu"),
    endTime: z.string().trim().min(1, "Vui lòng chọn thời gian kết thúc"),
    reason: z.string().trim().min(3, "Lý do bảo trì tối thiểu 3 ký tự").max(500),
  })
  .refine(
    (data) => {
      const start = Date.parse(data.startTime);
      const end = Date.parse(data.endTime);
      return !Number.isNaN(start) && !Number.isNaN(end) && end > start;
    },
    { message: "Thời gian kết thúc phải sau thời gian bắt đầu", path: ["endTime"] }
  );
