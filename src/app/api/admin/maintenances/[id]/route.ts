import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { cancelRoomMaintenance } from "@/lib/services/roomshift";
import { handleApiError } from "@/lib/api-utils";

export async function DELETE(_req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.error) return auth.error;
  try {
    const { id } = await context.params;
    const maintenance = cancelRoomMaintenance(getDb(), id);
    return NextResponse.json({ maintenance });
  } catch (err) {
    return handleApiError(err);
  }
}

