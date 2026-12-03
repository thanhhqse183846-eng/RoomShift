import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-utils";
import { requireAuth } from "@/lib/auth";
import { CreateMaintenanceSchema } from "@/lib/admin-schemas";
import { getDb } from "@/lib/db";
import { createMaintenanceWindow, listMaintenanceWindows } from "@/lib/services/admin";

export async function GET(req: Request) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.error) return auth.error;
  try {
    const { searchParams } = new URL(req.url);
    const roomId = searchParams.get("roomId") || undefined;
    const maintenance = listMaintenanceWindows(getDb(), roomId);
    return NextResponse.json({ maintenance });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.error) return auth.error;
  try {
    const body = await req.json();
    const input = CreateMaintenanceSchema.parse(body);
    const result = createMaintenanceWindow(getDb(), auth.user.id, input);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
