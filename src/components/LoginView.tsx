"use client";

import React, { useState } from "react";
import { Building2, LogIn } from "lucide-react";
import type { Role } from "@/lib/schemas";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export const DEMO_ACCOUNTS = [
  { label: "Giảng viên 1 (TS. An)", email: "lecturer1@roomshift.edu.vn", role: "LECTURER" },
  { label: "Điều phối viên 1 (Lê Minh)", email: "coordinator1@roomshift.edu.vn", role: "COORDINATOR" },
  { label: "Sinh viên 1 (Lớp SE1801)", email: "student1@roomshift.edu.vn", role: "STUDENT" },
  { label: "Sinh viên 3 (Lớp SE1802)", email: "student3@roomshift.edu.vn", role: "STUDENT" },
  { label: "Quản trị viên Hệ thống", email: "admin1@roomshift.edu.vn", role: "ADMIN" },
];

export function LoginView({ onSuccess }: { onSuccess: (user: AuthUser) => void }) {
  const [email, setEmail] = useState("lecturer1@roomshift.edu.vn");
  const [password, setPassword] = useState("RoomShift@2026");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Đăng nhập thất bại");
        return;
      }
      onSuccess(data.user);
    } catch {
      setError("Không thể kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 py-10">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-white">
            <Building2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">RoomShift</h1>
            <p className="text-sm text-slate-600">Điều phối đổi phòng học & thông báo</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="login-email" className="mb-1 block text-sm font-medium text-slate-700">
              Email trường <span aria-hidden="true" className="text-rose-600">*</span>
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              required
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-base text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="login-password" className="mb-1 block text-sm font-medium text-slate-700">
              Mật khẩu <span aria-hidden="true" className="text-rose-600">*</span>
            </label>
            <input
              id="login-password"
              name="password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-base text-slate-900"
            />
          </div>

          {error && (
            <div role="alert" aria-live="polite" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            <LogIn className="h-4 w-4" aria-hidden="true" />
            <span>{loading ? "Đang xác thực..." : "Đăng nhập"}</span>
          </button>
        </form>

        <div className="mt-6 border-t border-slate-200 pt-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Tài khoản mẫu (Mật khẩu: RoomShift@2026)
          </p>
          <div className="grid grid-cols-1 gap-2">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => {
                  setEmail(acc.email);
                  setPassword("RoomShift@2026");
                  setError(null);
                }}
                className="flex min-h-10 items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <span>{acc.label}</span>
                <span className="rounded bg-white px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">
                  {acc.role}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
