import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-utils";
import { requireAuth } from "@/lib/auth";
import {
  UpsertClassSchema,
  UpsertEnrollmentSchema,
  UpsertSemesterSchema,
  UpsertSessionSchema,
  UpsertSubjectSchema,
} from "@/lib/admin-schemas";
import { getDb } from "@/lib/db";
import {
  listAcademics,
  upsertClass,
  upsertEnrollment,
  upsertSemester,
  upsertSession,
  upsertSubject,
} from "@/lib/services/admin";
import { DomainError } from "@/lib/services/roomshift";

export async function GET() {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.error) return auth.error;
  try {
    const data = listAcademics(getDb());
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.error) return auth.error;
  try {
    const body = (await req.json()) as Record<string, unknown> | null;
    const action = typeof body?.action === "string" ? body.action : "";
    const payload =
      body?.data && typeof body.data === "object" && !Array.isArray(body.data)
        ? body.data
        : body;

    const db = getDb();

    switch (action) {
      case "semester": {
        const input = UpsertSemesterSchema.parse(payload);
        const semester = upsertSemester(db, auth.user.id, input);
        return NextResponse.json({ semester }, { status: input.id ? 200 : 201 });
      }
      case "subject": {
        const input = UpsertSubjectSchema.parse(payload);
        const subject = upsertSubject(db, auth.user.id, input);
        return NextResponse.json({ subject }, { status: input.id ? 200 : 201 });
      }
      case "class": {
        const input = UpsertClassSchema.parse(payload);
        const cls = upsertClass(db, auth.user.id, input);
        return NextResponse.json({ class: cls }, { status: input.id ? 200 : 201 });
      }
      case "enrollment": {
        const input = UpsertEnrollmentSchema.parse(payload);
        const enrollment = upsertEnrollment(db, auth.user.id, input);
        return NextResponse.json({ enrollment }, { status: input.id ? 200 : 201 });
      }
      case "session": {
        const input = UpsertSessionSchema.parse(payload);
        const session = upsertSession(db, auth.user.id, input);
        return NextResponse.json({ session }, { status: input.id ? 200 : 201 });
      }
      default:
        throw new DomainError(400, "Hành động quản lý học vụ không hợp lệ", "INVALID_ACTION");
    }
  } catch (err) {
    return handleApiError(err);
  }
}
