import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getRequestDetail } from "@/lib/services/roomshift";
import { handleApiError } from "@/lib/api-utils";

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(["COORDINATOR"]);
  if (auth.error) return auth.error;
  try {
    const { id } = await context.params;
    const detail = getRequestDetail(getDb(), id, { id: auth.user.id, role: auth.user.role });
    return NextResponse.json({ request: detail });
  } catch (err) {
    return handleApiError(err);
  }
}
