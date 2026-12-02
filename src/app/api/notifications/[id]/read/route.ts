import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { markUserNotificationRead } from "@/lib/services/roomshift";
import { handleApiError } from "@/lib/api-utils";

export async function PATCH(_req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(["LECTURER", "COORDINATOR"]);
  if (auth.error) return auth.error;
  try {
    const { id } = await context.params;
    const result = markUserNotificationRead(getDb(), auth.user.id, id);
    return NextResponse.json({ notification: result });
  } catch (err) {
    return handleApiError(err);
  }
}

