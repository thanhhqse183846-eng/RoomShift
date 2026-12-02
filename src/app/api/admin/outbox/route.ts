import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-utils";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { listOutboxJobs } from "@/lib/services/admin";

export async function GET() {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.error) return auth.error;
  try {
    const jobs = listOutboxJobs(getDb());
    return NextResponse.json({ jobs });
  } catch (err) {
    return handleApiError(err);
  }
}
