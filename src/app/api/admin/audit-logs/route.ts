import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-utils";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { listAuditLogs } from "@/lib/services/admin";

export async function GET(req: Request) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.error) return auth.error;
  try {
    const { searchParams } = new URL(req.url);
    const rawLimit = searchParams.get("limit");
    const parsedLimit = rawLimit !== null ? Number(rawLimit) : undefined;
    const limit =
      parsedLimit !== undefined && Number.isFinite(parsedLimit) && parsedLimit > 0
        ? parsedLimit
        : undefined;

    const auditLogs = listAuditLogs(getDb(), limit);
    return NextResponse.json({ auditLogs });
  } catch (err) {
    return handleApiError(err);
  }
}
