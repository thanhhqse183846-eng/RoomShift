import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { CancelRequestSchema } from "@/lib/schemas";
import { cancelChangeRequest } from "@/lib/services/roomshift";
import { handleApiError } from "@/lib/api-utils";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(["LECTURER"]);
  if (auth.error) return auth.error;
  try {
    const { id } = await context.params;
    const rawBody = await req.text();
    const body = rawBody ? JSON.parse(rawBody) : {};
    const input = CancelRequestSchema.parse(body);
    const updated = cancelChangeRequest(getDb(), id, auth.user.id, input.reason);
    return NextResponse.json({ request: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
