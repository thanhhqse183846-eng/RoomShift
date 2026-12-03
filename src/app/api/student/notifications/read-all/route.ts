import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { markAllNotificationsRead } from "@/lib/services/roomshift";
import { handleApiError } from "@/lib/api-utils";

export async function PATCH() {
  const auth = await requireAuth(["STUDENT"]);
  if (auth.error) return auth.error;
  try {
    const result = markAllNotificationsRead(getDb(), auth.user.id);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
