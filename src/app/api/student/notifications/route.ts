import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getStudentNotifications, processOutbox } from "@/lib/services/roomshift";
import { handleApiError } from "@/lib/api-utils";

export async function GET() {
  const auth = await requireAuth(["STUDENT"]);
  if (auth.error) return auth.error;
  try {
    const db = getDb();
    // Recover committed schedule events whose inbox delivery failed transiently.
    processOutbox(db);
    const notifications = getStudentNotifications(db, auth.user.id) as Array<{
      read_at: string | null;
    }>;
    const unreadCount = notifications.filter((n) => !n.read_at).length;
    return NextResponse.json({ notifications, unreadCount });
  } catch (err) {
    return handleApiError(err);
  }
}
