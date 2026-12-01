import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { DomainError } from "./services/roomshift";

export function handleApiError(err: unknown): NextResponse {
  if (err instanceof DomainError) {
    return NextResponse.json({ error: err.message, code: err.code }, { status: err.statusCode });
  }
  if (err instanceof ZodError) {
    const firstMsg = err.errors[0]?.message ?? "Dữ liệu đầu vào không hợp lệ";
    return NextResponse.json({ error: firstMsg, issues: err.errors }, { status: 400 });
  }
  console.error("Unexpected API error:", err);
  return NextResponse.json({ error: "Lỗi hệ thống, vui lòng thử lại sau" }, { status: 500 });
}
