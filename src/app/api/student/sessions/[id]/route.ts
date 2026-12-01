import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getStudentSessionDetail } from "@/lib/services/roomshift";
import { handleApiError } from "@/lib/api-utils";

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(["STUDENT"]);
  if (auth.error) return auth.error;
  try {
    const { id } = await context.params;
    const session = getStudentSessionDetail(getDb(), auth.user.id, id);
    return NextResponse.json({ session });
  } catch (err) {
    return handleApiError(err);
  }
}
