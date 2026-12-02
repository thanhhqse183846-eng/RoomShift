"use client";

import { useEffect, useState } from "react";
import { BrandMark } from "@/components/BrandMark";
import { LoginView, type AuthUser } from "@/components/LoginView";
import { LecturerDashboard } from "@/components/LecturerDashboard";
import { CoordinatorDashboard } from "@/components/CoordinatorDashboard";
import { StudentDashboard } from "@/components/StudentDashboard";
import { AdminDashboard } from "@/components/AdminDashboard";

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
      <div
        role="status"
        className="flex min-h-screen flex-col items-center justify-center gap-4 px-4"
        style={{ backgroundColor: "var(--rs-bg)" }}
      >
        <BrandMark size="lg" />
        <div
          className="flex items-center gap-2 text-sm font-medium"
          style={{ color: "var(--rs-text-secondary)" }}
        >
          <span className="rs-live-dot" aria-hidden="true" />
          <span>Đang kiểm tra phiên đăng nhập...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginView onSuccess={setUser} />;
  }

  if (user.role === "LECTURER") {
    return <LecturerDashboard user={user} onLogout={() => void handleLogout()} />;
  }

  if (user.role === "COORDINATOR") {
    return <CoordinatorDashboard user={user} onLogout={() => void handleLogout()} />;
  }

  if (user.role === "ADMIN") {
    return <AdminDashboard user={user} onLogout={() => void handleLogout()} />;
  }

  return <StudentDashboard user={user} onLogout={() => void handleLogout()} />;
}
