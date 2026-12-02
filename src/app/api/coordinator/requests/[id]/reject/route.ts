import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { RejectRequestSchema } from "@/lib/schemas";
import { rejectChangeRequest } from "@/lib/services/roomshift";
import { handleApiError } from "@/lib/api-utils";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(["COORDINATOR"]);
  if (auth.error) return auth.error;
  try {
    const { id } = await context.params;
    const body = await req.json();
    const input = RejectRequestSchema.parse(body);
    const updated = rejectChangeRequest(getDb(), auth.user.id, id, input.reason);
    return NextResponse.json({ request: updated });
  } catch (err) {
    return handleApiError(err);
  }
}

