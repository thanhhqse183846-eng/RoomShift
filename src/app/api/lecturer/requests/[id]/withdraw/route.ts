import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { withdrawChangeRequest } from "@/lib/services/roomshift";
import { handleApiError } from "@/lib/api-utils";

export async function POST(_req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(["LECTURER"]);
  if (auth.error) return auth.error;
  try {
    const { id } = await context.params;
    return NextResponse.json({ request: withdrawChangeRequest(getDb(), auth.user.id, id) });
  } catch (err) {
    return handleApiError(err);
  }
}
