import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { LoginInputSchema } from "@/lib/schemas";
import { authenticateUser } from "@/lib/services/roomshift";
import { SESSION_COOKIE_NAME, signSessionToken } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import {
  checkLoginRateLimit,
  clearLoginFailures,
  recordLoginFailure,
} from "@/lib/rate-limit";

function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const input = LoginInputSchema.parse(body);
    const rateLimitKey = `${getClientIp(req)}:${input.email.toLowerCase()}`;
    const rateLimit = checkLoginRateLimit(rateLimitKey);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "Quá nhiều lần đăng nhập thất bại. Vui lòng thử lại sau." },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        }
      );
    }

    const db = getDb();
    const user = authenticateUser(db, input.email, input.password);
    if (!user) {
      recordLoginFailure(rateLimitKey);
      return NextResponse.json({ error: "Email hoặc mật khẩu không đúng" }, { status: 401 });
    }

    clearLoginFailures(rateLimitKey);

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
