import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-utils";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { ChangePasswordInputSchema } from "@/lib/schemas";
import { changeUserPassword } from "@/lib/services/roomshift";

export async function POST(req: Request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const input = ChangePasswordInputSchema.parse(body);
    changeUserPassword(getDb(), auth.user.id, input.currentPassword, input.newPassword);
    return NextResponse.json({ ok: true, message: "Đổi mật khẩu thành công" });
  } catch (err) {
    return handleApiError(err);
  }
}
