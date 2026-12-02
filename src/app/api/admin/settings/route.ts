import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { UpdateSystemSettingsSchema } from "@/lib/schemas";
import { getSystemSettings, updateSystemSettings } from "@/lib/services/roomshift";
import { handleApiError } from "@/lib/api-utils";

export async function GET() {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.error) return auth.error;
  try {
    const settings = getSystemSettings(getDb());
    return NextResponse.json({ settings });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: Request) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.error) return auth.error;
  try {
    const body = await req.json();
    const input = UpdateSystemSettingsSchema.parse(body);
    const settings = updateSystemSettings(getDb(), input);
    return NextResponse.json({ settings });
  } catch (err) {
    return handleApiError(err);
  }
}
