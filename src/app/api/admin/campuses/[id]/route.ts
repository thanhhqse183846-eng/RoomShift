import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { CampusInputSchema } from "@/lib/schemas";
import { setCampusActive, updateCampus } from "@/lib/services/roomshift";
import { handleApiError } from "@/lib/api-utils";

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.error) return auth.error;
  try {
    const { id } = await context.params;
    const body = await req.json();
    if (typeof body.isActive === "boolean" && body.name === undefined) {
      const campus = setCampusActive(getDb(), id, body.isActive);
      return NextResponse.json({ campus });
    }
    const input = CampusInputSchema.parse(body);
    const campus = updateCampus(getDb(), id, input);
    return NextResponse.json({ campus });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(_req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.error) return auth.error;
  try {
    const { id } = await context.params;
    const campus = setCampusActive(getDb(), id, false);
    return NextResponse.json({ campus });
  } catch (err) {
    return handleApiError(err);
  }
}

