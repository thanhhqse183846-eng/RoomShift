import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { CampusInputSchema } from "@/lib/schemas";
import { createCampus, listAdminCampuses } from "@/lib/services/roomshift";
import { handleApiError } from "@/lib/api-utils";

export async function GET() {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.error) return auth.error;
  try {
    const campuses = listAdminCampuses(getDb());
    return NextResponse.json({ campuses });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.error) return auth.error;
  try {
    const body = await req.json();
    const input = CampusInputSchema.parse(body);
    const campus = createCampus(getDb(), input);
    return NextResponse.json({ campus }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

