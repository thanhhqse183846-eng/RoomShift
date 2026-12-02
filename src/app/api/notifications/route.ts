import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getUserNotifications } from "@/lib/services/roomshift";
import { handleApiError } from "@/lib/api-utils";

export async function GET() {
  const auth = await requireAuth(["LECTURER", "COORDINATOR"]);
  if (auth.error) return auth.error;
  try {
    const notifications = getUserNotifications(getDb(), auth.user.id);
    return NextResponse.json({ notifications });
  } catch (err) {
    return handleApiError(err);
  }
}

