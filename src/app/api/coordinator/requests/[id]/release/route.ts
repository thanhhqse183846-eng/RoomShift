import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { releaseChangeRequest } from "@/lib/services/roomshift";
import { handleApiError } from "@/lib/api-utils";

export async function POST(_req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(["COORDINATOR"]);
  if (auth.error) return auth.error;
  try {
    const { id } = await context.params;
    const updated = releaseChangeRequest(getDb(), auth.user.id, id);
    return NextResponse.json({ request: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
