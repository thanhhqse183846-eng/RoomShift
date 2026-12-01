import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { findEligibleRooms } from "@/lib/services/roomshift";
import { handleApiError } from "@/lib/api-utils";

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(["COORDINATOR"]);
  if (auth.error) return auth.error;
  try {
    const { id } = await context.params;
    const rooms = findEligibleRooms(getDb(), id);
    return NextResponse.json({ rooms });
  } catch (err) {
    return handleApiError(err);
  }
}
