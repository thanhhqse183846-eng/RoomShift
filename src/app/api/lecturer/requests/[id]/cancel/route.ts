import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { CancelRequestSchema } from "@/lib/schemas";
import { cancelChangeRequest } from "@/lib/services/roomshift";
import { handleApiError } from "@/lib/api-utils";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(["LECTURER"]);
  if (auth.error) return auth.error;
  try {
    const { id } = await context.params;
    const rawBody = await req.text();
    let body: unknown = {};
    if (rawBody.trim()) {
      try {
        body = JSON.parse(rawBody);
      } catch (err) {
        if (err instanceof SyntaxError) {
          return NextResponse.json({ error: "Dữ liệu JSON không hợp lệ" }, { status: 400 });
        }
        throw err;
      }
    }
    const input = CancelRequestSchema.parse(body);
    const updated = cancelChangeRequest(getDb(), id, auth.user.id, input.reason);
    return NextResponse.json({ request: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
