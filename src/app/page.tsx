"use client";

import { useEffect, useState } from "react";
import { Building2, LogOut } from "lucide-react";
import { LoginView, type AuthUser } from "@/components/LoginView";
import { LecturerDashboard } from "@/components/LecturerDashboard";
import { CoordinatorDashboard } from "@/components/CoordinatorDashboard";
import { StudentDashboard } from "@/components/StudentDashboard";
import { AdminDashboard } from "@/components/AdminDashboard";

const ROLE_LABELS: Record<AuthUser["role"], string> = {
  LECTURER: "Giảng viên",
  COORDINATOR: "Điều phối viên",
  STUDENT: "Sinh viên",
  ADMIN: "Quản trị viên",
};

export default function HomePage() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    fetch("/api/auth/me")
      .then(async (res) => {
        if (res.ok) {
          const data = await res.json();
          setUser(data.user);
        }
      })
      .finally(() => setChecking(false));
  }, []);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
  }

  if (checking) {
    return (
      <div role="status" className="flex min-h-screen items-center justify-center text-sm text-slate-600">
        Đang kiểm tra phiên đăng nhập...
      </div>
    );
  }

  if (!user) {
    return <LoginView onSuccess={setUser} />;
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white">
              <Building2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900">RoomShift</h1>
              <p className="text-xs text-slate-500">
                {user.name} • <span className="font-semibold text-blue-700">{ROLE_LABELS[user.role]}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Đăng xuất
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6">
        {user.role === "LECTURER" && <LecturerDashboard />}
        {user.role === "COORDINATOR" && <CoordinatorDashboard />}
        {user.role === "STUDENT" && <StudentDashboard />}
        {user.role === "ADMIN" && <AdminDashboard />}
      </main>
    </div>
  );
}
