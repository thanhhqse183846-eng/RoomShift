import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-utils";
import { requireAuth } from "@/lib/auth";
import {
  CreateUserSchema,
  ToggleUserActiveSchema,
  UpdateUserRoleSchema,
} from "@/lib/admin-schemas";
import { getDb } from "@/lib/db";
import {
  createUser,
  listUsers,
  toggleUserActive,
  updateUserRole,
} from "@/lib/services/admin";
import { DomainError } from "@/lib/services/roomshift";

export async function GET() {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.error) return auth.error;
  try {
    const users = listUsers(getDb());
    return NextResponse.json({ users });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.error) return auth.error;
  try {
    const body = (await req.json()) as Record<string, unknown> | null;
    const action = typeof body?.action === "string" ? body.action : "create";
    const payload =
      body?.data && typeof body.data === "object" && !Array.isArray(body.data)
        ? body.data
        : body;

    const db = getDb();

    switch (action) {
      case "create": {
        const input = CreateUserSchema.parse(payload);
        const user = createUser(db, auth.user.id, input);
        return NextResponse.json({ user }, { status: 201 });
      }
      case "role": {
        const input = UpdateUserRoleSchema.parse(payload);
        const user = updateUserRole(db, auth.user.id, input.userId, input.role);
        return NextResponse.json({ user });
      }
      case "toggleActive": {
        const input = ToggleUserActiveSchema.parse(payload);
        const user = toggleUserActive(db, auth.user.id, input.userId, input.isActive);
        return NextResponse.json({ user });
      }
      default:
        throw new DomainError(400, "Hành động quản lý người dùng không hợp lệ", "INVALID_ACTION");
    }
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: Request) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.error) return auth.error;
  try {
    const body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new DomainError(400, "Payload JSON không hợp lệ", "INVALID_PAYLOAD");
    }
    const bodyObj = body as Record<string, unknown>;
    const action = typeof bodyObj.action === "string" ? bodyObj.action : "";
    const payload =
      bodyObj.data && typeof bodyObj.data === "object" && !Array.isArray(bodyObj.data)
        ? (bodyObj.data as Record<string, unknown>)
        : bodyObj;

    const db = getDb();

    if (action === "role" || (!action && "role" in payload && !("isActive" in payload))) {
      const input = UpdateUserRoleSchema.parse(payload);
      const user = updateUserRole(db, auth.user.id, input.userId, input.role);
      return NextResponse.json({ user });
    }

    if (action === "toggleActive" || (!action && "isActive" in payload)) {
      const input = ToggleUserActiveSchema.parse(payload);
      const user = toggleUserActive(db, auth.user.id, input.userId, input.isActive);
      return NextResponse.json({ user });
    }

    throw new DomainError(400, "Hành động cập nhật người dùng không hợp lệ", "INVALID_ACTION");
  } catch (err) {
    return handleApiError(err);
  }
}
