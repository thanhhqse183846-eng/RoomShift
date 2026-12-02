"use client";

import { useState } from "react";
import {
  ArrowRight,
  Bell,
  Eye,
  EyeOff,
  GraduationCap,
  Lock,
  Mail,
  SearchCheck,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
} from "lucide-react";
import { BrandMark } from "./BrandMark";
import { ThemeToggle } from "./ThemeToggle";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: "LECTURER" | "COORDINATOR" | "STUDENT";
}

const DEMO_ACCOUNTS = [
  {
    label: "TS. Nguyễn Văn An",
    sub: "Giảng viên • SE1801",
    email: "lecturer1@roomshift.edu.vn",
    role: "LECTURER" as const,
    roleText: "Giảng viên",
    Icon: GraduationCap,
  },
  {
    label: "Lê Minh Điều Phối",
    sub: "Điều phối toàn trường",
    email: "coordinator1@roomshift.edu.vn",
    role: "COORDINATOR" as const,
    roleText: "Điều phối",
    Icon: SlidersHorizontal,
  },
  {
    label: "Hoàng Sinh Viên",
    sub: "Sinh viên • Lớp SE1801",
    email: "student1@roomshift.edu.vn",
    role: "STUDENT" as const,
    roleText: "Sinh viên",
    Icon: UserCheck,
  },
  {
    label: "Đặng Sinh Viên",
    sub: "Sinh viên • Lớp SE1802",
    email: "student3@roomshift.edu.vn",
    role: "STUDENT" as const,
    roleText: "Sinh viên",
    Icon: UserCheck,
  },
];

const FEATURE_HIGHLIGHTS = [
  {
    title: "Tra phòng Best-fit",
    desc: "Tự động lọc cơ sở, sức chứa, thiết bị & xếp hạng tối ưu.",
    Icon: SearchCheck,
    color: "var(--rs-primary)",
    bg: "var(--rs-primary-soft)",
  },
  {
    title: "Duyệt chống trùng lịch",
    desc: "Kiểm tra nguyên tử ngay thời điểm xác nhận, không double-booking.",
    Icon: ShieldCheck,
    color: "var(--rs-emerald)",
    bg: "var(--rs-emerald-soft)",
  },
  {
    title: "Thông báo & Sơ đồ",
    desc: "Gửi đúng lớp tức thời kèm sơ đồ tầng chỉ đường đến phòng mới.",
    Icon: Bell,
    color: "var(--rs-cyan)",
    bg: "var(--rs-cyan-soft)",
  },
];

export function LoginView({ onSuccess }: { onSuccess: (user: AuthUser) => void }) {
  const [email, setEmail] = useState("lecturer1@roomshift.edu.vn");
  const [password, setPassword] = useState("RoomShift@2026");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submitCredentials(targetEmail: string, targetPassword: string) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: targetEmail, password: targetPassword }),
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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await submitCredentials(email, password);
  }

  return (
    <div className="rs-grid-bg relative flex min-h-screen flex-col overflow-hidden">
      {/* Ambient Radial Aura */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -top-40 left-1/4 h-[520px] w-[520px] rounded-full opacity-25 blur-3xl"
        style={{
          background:
            "radial-gradient(circle, var(--rs-primary) 0%, var(--rs-cyan) 45%, transparent 72%)",
        }}
      />

      {/* Minimal Top Bar */}
      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <BrandMark size="md" />
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-bold tracking-tight" style={{ color: "var(--rs-text)" }}>
                RoomShift
              </span>
              <span
                className="rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold"
                style={{ backgroundColor: "var(--rs-primary-soft)", color: "var(--rs-primary)" }}
              >
                3.0
              </span>
            </div>
            <p className="text-[11px] font-medium" style={{ color: "var(--rs-text-muted)" }}>
              Smart Campus Room Coordination
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div
            className="hidden items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold sm:inline-flex"
            style={{
              backgroundColor: "var(--rs-surface)",
              borderColor: "var(--rs-border)",
              color: "var(--rs-text-secondary)",
            }}
          >
            <span className="rs-live-dot" aria-hidden="true" />
            <span>Hệ thống trực tuyến</span>
          </div>
          <ThemeToggle />
        </div>
      </header>

      {/* Main 2-Column Hero & Login Card */}
      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 items-center px-4 py-6 sm:px-6 lg:px-8">
        <div className="grid w-full grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Left Hero Story */}
          <div className="animate-rs-fade-up space-y-6 lg:col-span-7">
            <div
              className="inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold"
              style={{
                backgroundColor: "var(--rs-surface)",
                borderColor: "var(--rs-border)",
                color: "var(--rs-text-secondary)",
              }}
            >
              <span className="rs-live-dot" aria-hidden="true" />
              <span>Điều phối phòng học thời gian thực • Phân quyền 3 vai trò</span>
            </div>

            <div className="space-y-3">
              <h1
                className="text-3xl font-extrabold leading-tight tracking-tight sm:text-5xl"
                style={{ color: "var(--rs-text)" }}
              >
                Điều phối phòng học tức thì,{" "}
                <span
                  className="bg-clip-text text-transparent"
                  style={{
                    backgroundImage: "linear-gradient(90deg, var(--rs-primary), var(--rs-cyan))",
                  }}
                >
                  không trùng lịch.
                </span>
              </h1>
              <p
                className="max-w-xl text-sm leading-relaxed sm:text-base"
                style={{ color: "var(--rs-text-secondary)" }}
              >
                Nền tảng hợp nhất cho Giảng viên gửi yêu cầu đổi phòng, Điều phối viên tra phòng phù hợp và duyệt nguyên tử, cùng Sinh viên theo dõi phòng học hiện hành kèm sơ đồ chỉ đường.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {FEATURE_HIGHLIGHTS.map((feat) => {
                const Icon = feat.Icon;
                return (
                  <div key={feat.title} className="rs-card rounded-2xl p-4">
                    <div
                      className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-xl"
                      style={{ backgroundColor: feat.bg, color: feat.color }}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <h2 className="text-sm font-bold" style={{ color: "var(--rs-text)" }}>
                      {feat.title}
                    </h2>
                    <p
                      className="mt-1 text-xs leading-relaxed"
                      style={{ color: "var(--rs-text-secondary)" }}
                    >
                      {feat.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Auth Card */}
          <div className="animate-rs-scale lg:col-span-5">
            <div className="rs-card rounded-3xl p-6 sm:p-8">
              <div className="mb-6 space-y-1">
                <h2 className="text-xl font-bold" style={{ color: "var(--rs-text)" }}>
                  Đăng nhập hệ thống
                </h2>
                <p className="text-xs sm:text-sm" style={{ color: "var(--rs-text-secondary)" }}>
                  Sử dụng tài khoản email trường để truy cập không gian vai trò của bạn.
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="login-email"
                    className="mb-1.5 block text-xs font-semibold uppercase tracking-wide"
                    style={{ color: "var(--rs-text-secondary)" }}
                  >
                    Email trường <span style={{ color: "var(--rs-rose)" }}>*</span>
                  </label>
                  <div className="relative">
                    <Mail
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2"
                      style={{ color: "var(--rs-text-muted)" }}
                      aria-hidden="true"
                    />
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
                      className="rs-input min-h-11 w-full rounded-xl py-2.5 pl-10 pr-3 font-mono text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="mb-1.5 block text-xs font-semibold uppercase tracking-wide"
                    style={{ color: "var(--rs-text-secondary)" }}
                  >
                    Mật khẩu <span style={{ color: "var(--rs-rose)" }}>*</span>
                  </label>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2"
                      style={{ color: "var(--rs-text-muted)" }}
                      aria-hidden="true"
                    />
                    <input
                      id="login-password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="rs-input min-h-11 w-full rounded-xl py-2.5 pl-10 pr-11 font-mono text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                      className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg transition-opacity hover:opacity-80"
                      style={{ color: "var(--rs-text-muted)" }}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {error && (
                  <div
                    role="alert"
                    aria-live="polite"
                    className="rounded-xl border px-3.5 py-2.5 text-xs font-medium sm:text-sm"
                    style={{
                      backgroundColor: "var(--rs-rose-soft)",
                      borderColor: "var(--rs-rose-border)",
                      color: "var(--rs-rose)",
                    }}
                  >
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="group flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition-all duration-200 hover:brightness-110 active:scale-[0.99] disabled:opacity-60"
                  style={{
                    backgroundColor: "var(--rs-primary)",
                    boxShadow: "var(--rs-primary-glow)",
                  }}
                >
                  <span>{loading ? "Đang xác thực..." : "Đăng nhập hệ thống"}</span>
                  <ArrowRight
                    className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1"
                    aria-hidden="true"
                  />
                </button>
              </form>

              {/* Demo Role Quick Selector */}
              <div className="mt-6 border-t pt-5" style={{ borderColor: "var(--rs-border)" }}>
                <div className="mb-3 flex items-center justify-between">
                  <span
                    className="text-[11px] font-bold uppercase tracking-wider"
                    style={{ color: "var(--rs-text-muted)" }}
                  >
                    Truy cập nhanh theo vai trò (Demo)
                  </span>
                  <span
                    className="font-mono text-[10px]"
                    style={{ color: "var(--rs-text-muted)" }}
                  >
                    RoomShift@2026
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {DEMO_ACCOUNTS.map((acc) => {
                    const Icon = acc.Icon;
                    const selected = email === acc.email;
                    return (
                      <button
                        key={acc.email}
                        type="button"
                        onClick={() => {
                          setEmail(acc.email);
                          setPassword("RoomShift@2026");
                          setError(null);
                        }}
                        onDoubleClick={() => void submitCredentials(acc.email, "RoomShift@2026")}
                        className="flex min-h-12 items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-all duration-150 hover:scale-[1.01]"
                        style={{
                          backgroundColor: selected
                            ? "var(--rs-primary-soft)"
                            : "var(--rs-surface-2)",
                          borderColor: selected ? "var(--rs-primary-border)" : "var(--rs-border)",
                        }}
                      >
                        <div
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                          style={{
                            backgroundColor: selected ? "var(--rs-primary)" : "var(--rs-surface)",
                            color: selected ? "#ffffff" : "var(--rs-text-secondary)",
                          }}
                        >
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p
                            className="truncate text-xs font-bold"
                            style={{ color: "var(--rs-text)" }}
                          >
                            {acc.label}
                          </p>
                          <p
                            className="truncate text-[11px]"
                            style={{ color: "var(--rs-text-muted)" }}
                          >
                            {acc.sub}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
