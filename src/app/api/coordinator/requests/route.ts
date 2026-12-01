import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { CoordinatorFilterSchema } from "@/lib/schemas";
import { listCoordinatorRequests } from "@/lib/services/roomshift";
import { handleApiError } from "@/lib/api-utils";

export async function GET(req: Request) {
  const auth = await requireAuth(["COORDINATOR"]);
  if (auth.error) return auth.error;
  try {
    const { searchParams } = new URL(req.url);
    const filters = CoordinatorFilterSchema.parse({
      date: searchParams.get("date") || undefined,
      campusId: searchParams.get("campusId") || undefined,
      status: searchParams.get("status") || undefined,
    });
    const requests = listCoordinatorRequests(getDb(), filters);
    return NextResponse.json({ requests });
  } catch (err) {
    return handleApiError(err);
  }
}
