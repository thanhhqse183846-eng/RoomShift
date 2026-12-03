import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { RoomInputSchema } from "@/lib/schemas";
import { setRoomActive, updateRoom } from "@/lib/services/roomshift";
import { handleApiError } from "@/lib/api-utils";

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.error) return auth.error;
  try {
    const { id } = await context.params;
    const body = await req.json();
    if (typeof body.isActive === "boolean" && body.code === undefined) {
      const room = setRoomActive(getDb(), id, body.isActive);
      return NextResponse.json({ room });
    }
    const input = RoomInputSchema.parse(body);
    const room = updateRoom(getDb(), id, input);
    return NextResponse.json({ room });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(_req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.error) return auth.error;
  try {
    const { id } = await context.params;
    const room = setRoomActive(getDb(), id, false);
    return NextResponse.json({ room });
  } catch (err) {
    return handleApiError(err);
  }
}

