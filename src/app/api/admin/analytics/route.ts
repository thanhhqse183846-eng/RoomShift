import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-utils";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { exportAnalyticsCsv, getAnalyticsSummary } from "@/lib/services/admin";

export async function GET(req: Request) {
  const auth = await requireAuth(["ADMIN", "COORDINATOR"]);
  if (auth.error) return auth.error;
  try {
    const { searchParams } = new URL(req.url);
    const format = searchParams.get("format")?.toLowerCase();
    const db = getDb();

    if (format === "csv") {
      const csv = exportAnalyticsCsv(db);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="roomshift-analytics.csv"',
        },
      });
    }

    const summary = getAnalyticsSummary(db);
    return NextResponse.json({ summary });
  } catch (err) {
    return handleApiError(err);
  }
}
