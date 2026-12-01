import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { LoginInputSchema } from "@/lib/schemas";
import { authenticateUser } from "@/lib/services/roomshift";
import { SESSION_COOKIE_NAME, signSessionToken } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const input = LoginInputSchema.parse(body);
    const db = getDb();
    const user = authenticateUser(db, input.email, input.password);
    if (!user) {
      return NextResponse.json({ error: "Email hoặc mật khẩu không đúng" }, { status: 401 });
    }

    const token = signSessionToken(user);
    const res = NextResponse.json({ user });
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 12,
    });
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
