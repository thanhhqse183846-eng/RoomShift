import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-utils";
import { requireAuth } from "@/lib/auth";
import { CsvImportRequestSchema } from "@/lib/admin-schemas";
import { getDb } from "@/lib/db";
import { commitCsvImport, previewCsvImport } from "@/lib/services/admin";

export async function POST(req: Request) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.error) return auth.error;
  try {
    const body = await req.json();
    const input = CsvImportRequestSchema.parse(body);
    const mode = input.mode ?? input.action ?? "preview";
    const db = getDb();

    if (mode === "commit") {
      const result = commitCsvImport(db, auth.user.id, input.entityType, input.csvText);
      return NextResponse.json(result);
    }

    const preview = previewCsvImport(db, input.entityType, input.csvText);
    return NextResponse.json(preview);
  } catch (err) {
    return handleApiError(err);
  }
}
