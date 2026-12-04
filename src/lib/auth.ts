import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { Role } from "./schemas";
import { RoleSchema } from "./schemas";
import { z } from "zod";
import { getDb } from "./db";

export const SESSION_COOKIE_NAME = "roomshift_session";

const SessionPayloadSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  role: RoleSchema,
  exp: z.number(),
});

export type SessionUser = Omit<z.infer<typeof SessionPayloadSchema>, "exp">;

function getSecret(): string {
  return process.env.ROOMSHIFT_SESSION_SECRET ?? "roomshift-dev-secret-change-in-prod";
}

export function signSessionToken(user: SessionUser): string {
  const payload = {
    ...user,
    exp: Date.now() + 1000 * 60 * 60 * 12,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", getSecret()).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | undefined): SessionUser | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expected = crypto.createHmac("sha256", getSecret()).update(encoded).digest("base64url");
  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const raw = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    const parsed = SessionPayloadSchema.safeParse(raw);
    if (!parsed.success) return null;
    if (parsed.data.exp < Date.now()) return null;
    return {
      id: parsed.data.id,
      name: parsed.data.name,
      email: parsed.data.email,
      role: parsed.data.role,
    };
  } catch {
    return null;
  }
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const session = verifySessionToken(token);
  if (!session) return null;
  const row = getDb().prepare("SELECT id, name, email, role, is_active FROM users WHERE id = ?").get(session.id);
  const current = SessionPayloadSchema.omit({ exp: true }).safeParse(row);
  return row?.is_active === 1 && current.success ? current.data : null;
}

export async function requireAuth(
  allowedRoles?: Role[]
): Promise<{ user: SessionUser; error?: never } | { user?: never; error: NextResponse }> {
  const user = await getSessionUser();
  if (!user) {
    return {
      error: NextResponse.json({ error: "Chưa đăng nhập hoặc phiên đã hết hạn" }, { status: 401 }),
    };
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return {
      error: NextResponse.json({ error: "Không có quyền truy cập chức năng này" }, { status: 403 }),
    };
  }
  return { user };
}
