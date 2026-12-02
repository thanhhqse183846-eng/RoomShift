import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { RoomInputSchema } from "@/lib/schemas";
import { createRoom, listAdminRooms } from "@/lib/services/roomshift";
import { handleApiError } from "@/lib/api-utils";

export async function GET(req: Request) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.error) return auth.error;
  try {
    const url = new URL(req.url);
    const campusId = url.searchParams.get("campusId") ?? undefined;
    const rooms = listAdminRooms(getDb(), { campusId, includeInactive: true });
    return NextResponse.json({ rooms });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.error) return auth.error;
  try {
    const body = await req.json();
    const input = RoomInputSchema.parse(body);
    const room = createRoom(getDb(), input);
    return NextResponse.json({ room }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

