import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-utils";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { retryFailedOutbox } from "@/lib/services/admin";

export async function POST() {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.error) return auth.error;
  try {
    const result = retryFailedOutbox(getDb(), auth.user.id);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
