import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { markNotificationRead } from "@/lib/services/roomshift";
import { handleApiError } from "@/lib/api-utils";

export async function PATCH(_req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(["STUDENT"]);
  if (auth.error) return auth.error;
  try {
    const { id } = await context.params;
    const notification = markNotificationRead(getDb(), auth.user.id, id);
    return NextResponse.json({ notification });
  } catch (err) {
    return handleApiError(err);
  }
}
