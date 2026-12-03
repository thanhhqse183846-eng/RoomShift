import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-utils";
import { requireAuth } from "@/lib/auth";
import { UpdateSystemSettingsSchema } from "@/lib/admin-schemas";
import { getDb } from "@/lib/db";
import { getSystemSettings, updateSystemSettings } from "@/lib/services/admin";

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

async function handleUpdateSettings(req: Request) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.error) return auth.error;
  try {
    const body = await req.json();
    const input = UpdateSystemSettingsSchema.parse(body);
    const settings = updateSystemSettings(getDb(), auth.user.id, input);
    return NextResponse.json({ settings });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: Request) {
  return handleUpdateSettings(req);
}

export async function PUT(req: Request) {
  return handleUpdateSettings(req);
}

export async function POST(req: Request) {
  return handleUpdateSettings(req);
}
