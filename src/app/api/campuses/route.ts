import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function GET() {
  const auth = await requireAuth();
  if (auth.error) return auth.error;
  const db = getDb();
  const campuses = db.prepare("SELECT id, name, address FROM campuses WHERE is_active = 1 ORDER BY name ASC").all();
  return NextResponse.json({ campuses });
}
