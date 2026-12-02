import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-utils";
import { requireAuth } from "@/lib/auth";
import {
  ToggleRoomActiveSchema,
  UpsertBuildingSchema,
  UpsertCampusSchema,
  UpsertFloorSchema,
  UpsertRoomSchema,
} from "@/lib/admin-schemas";
import { getDb } from "@/lib/db";
import {
  listInfrastructure,
  toggleRoomActive,
  upsertBuilding,
  upsertCampus,
  upsertFloor,
  upsertRoom,
} from "@/lib/services/admin";
import { DomainError } from "@/lib/services/roomshift";

export async function GET() {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.error) return auth.error;
  try {
    const data = listInfrastructure(getDb());
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.error) return auth.error;
  try {
    const body = (await req.json()) as Record<string, unknown> | null;
    const action = typeof body?.action === "string" ? body.action : "";
    const payload =
      body?.data && typeof body.data === "object" && !Array.isArray(body.data)
        ? body.data
        : body;

    const db = getDb();

    switch (action) {
      case "campus": {
        const input = UpsertCampusSchema.parse(payload);
        const campus = upsertCampus(db, auth.user.id, input);
        return NextResponse.json({ campus }, { status: input.id ? 200 : 201 });
      }
      case "building": {
        const input = UpsertBuildingSchema.parse(payload);
        const building = upsertBuilding(db, auth.user.id, input);
        return NextResponse.json({ building }, { status: input.id ? 200 : 201 });
      }
      case "floor": {
        const input = UpsertFloorSchema.parse(payload);
        const floor = upsertFloor(db, auth.user.id, input);
        return NextResponse.json({ floor }, { status: input.id ? 200 : 201 });
      }
      case "room": {
        const input = UpsertRoomSchema.parse(payload);
        const room = upsertRoom(db, auth.user.id, input);
        return NextResponse.json({ room }, { status: input.id ? 200 : 201 });
      }
      case "toggleRoom": {
        const input = ToggleRoomActiveSchema.parse(payload);
        const room = toggleRoomActive(db, auth.user.id, input.roomId, input.isActive);
        return NextResponse.json({ room });
      }
      default:
        throw new DomainError(400, "Hành động quản lý hạ tầng không hợp lệ", "INVALID_ACTION");
    }
  } catch (err) {
    return handleApiError(err);
  }
}
