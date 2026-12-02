import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getSystemSettings } from "@/lib/services/roomshift";
import { handleApiError } from "@/lib/api-utils";

export async function GET() {
  const auth = await requireAuth();
  if (auth.error) return auth.error;
  try {
    const settings = getSystemSettings(getDb());
    return NextResponse.json({ settings });
  } catch (err) {
    return handleApiError(err);
  }
}
