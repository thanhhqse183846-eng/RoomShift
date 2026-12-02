import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { ExpireRequestsSchema } from "@/lib/schemas";
import { expireOverdueRequests } from "@/lib/services/roomshift";
import { handleApiError } from "@/lib/api-utils";

export async function POST(req: Request) {
  const auth = await requireAuth(["COORDINATOR", "ADMIN"]);
  if (auth.error) return auth.error;
  try {
    let referenceNowIso: string | undefined;
    const text = await req.text();
    if (text.trim()) {
      const parsed = ExpireRequestsSchema.parse(JSON.parse(text));
      referenceNowIso = parsed.referenceNowIso;
    }
    const result = expireOverdueRequests(getDb(), referenceNowIso);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
