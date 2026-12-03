import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { CreateChangeRequestSchema } from "@/lib/schemas";
import { createChangeRequest, getLecturerRequests } from "@/lib/services/roomshift";
import { handleApiError } from "@/lib/api-utils";

export async function GET() {
  const auth = await requireAuth(["LECTURER"]);
  if (auth.error) return auth.error;
  try {
    const requests = getLecturerRequests(getDb(), auth.user.id);
    return NextResponse.json({ requests });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  const auth = await requireAuth(["LECTURER"]);
  if (auth.error) return auth.error;
  try {
    const body = await req.json();
    const input = CreateChangeRequestSchema.parse(body);
    const created = createChangeRequest(getDb(), auth.user.id, input, {
      referenceNowIso: input.referenceNowIso ?? new Date().toISOString(),
    });
    return NextResponse.json({ request: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
