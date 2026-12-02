import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { CreateMaintenanceSchema } from "@/lib/schemas";
import { createRoomMaintenance, listRoomMaintenances } from "@/lib/services/roomshift";
import { handleApiError } from "@/lib/api-utils";

export async function GET(req: Request) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.error) return auth.error;
  try {
    const url = new URL(req.url);
    const roomId = url.searchParams.get("roomId") ?? undefined;
    const maintenances = listRoomMaintenances(getDb(), roomId);
    return NextResponse.json({ maintenances });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.error) return auth.error;
  try {
    const body = await req.json();
    const input = CreateMaintenanceSchema.parse(body);
    const result = createRoomMaintenance(getDb(), auth.user.id, input);
    return NextResponse.json(result, { status: result.created ? 201 : 200 });
  } catch (err) {
    return handleApiError(err);
  }
}

