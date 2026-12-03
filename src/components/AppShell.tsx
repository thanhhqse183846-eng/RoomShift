"use client";

import { Eye, EyeOff, KeyRound, Lock, LogOut, Menu, RefreshCw, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { BrandMark } from "./BrandMark";
import { ThemeToggle } from "./ThemeToggle";
import type { AuthUser } from "./LoginView";

export interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

const ROLE_META: Record<AuthUser["role"], { label: string; accent: string; soft: string }> = {
  LECTURER: {
    label: "Giảng viên",
    accent: "var(--rs-primary)",
    soft: "var(--rs-primary-soft)",
  },
  COORDINATOR: {
    label: "Điều phối viên",
    accent: "var(--rs-cyan)",
    soft: "var(--rs-cyan-soft)",
  },
  STUDENT: {
    label: "Sinh viên",
    accent: "var(--rs-emerald)",
    soft: "var(--rs-emerald-soft)",
  },
  ADMIN: {
    label: "Quản trị viên",
    accent: "var(--rs-amber)",
    soft: "var(--rs-amber-soft)",
  },
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0] ?? "RS";
  const last = parts[parts.length - 1] ?? "";
  if (parts.length <= 1) return first.slice(0, 2).toUpperCase();
  return `${first[0] ?? ""}${last[0] ?? ""}`.toUpperCase();
}

interface AppShellProps {
  user: AuthUser;
  navItems: NavItem[];
  activeNav: string;
  onSelectNav: (id: string) => void;
  pageTitle: string;
  pageSubtitle?: string;
  onRefresh?: () => void;
  refreshing?: boolean;
  onLogout: () => void;
  children: React.ReactNode;
}

export function AppShell({
  user,
  navItems,
  activeNav,
  onSelectNav,
  pageTitle,
  pageSubtitle,
  onRefresh,
  refreshing = false,
  onLogout,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const roleMeta = ROLE_META[user.role];

  function handleNavClick(id: string) {
    onSelectNav(id);
    setMobileMenuOpen(false);
  }

  function openPasswordModal() {
    setMobileMenuOpen(false);
    setPasswordModalOpen(true);
  }

  return (
    <div className="flex min-h-screen w-full" style={{ backgroundColor: "var(--rs-bg)" }}>
      {/* Desktop Slim Sidebar */}
      <aside
        className="hidden w-64 shrink-0 flex-col border-r lg:flex"
        style={{
          backgroundColor: "var(--rs-bg-elevated)",
          borderColor: "var(--rs-border)",
        }}
      >
        <div
          className="flex h-16 items-center gap-3 border-b px-5"
          style={{ borderColor: "var(--rs-border)" }}
        >
          <BrandMark size="md" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold tracking-tight" style={{ color: "var(--rs-text)" }}>
                RoomShift
              </span>
              <span
                className="rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold"
                style={{
                  backgroundColor: "var(--rs-primary-soft)",
                  color: "var(--rs-primary)",
                }}
              >
                3.0
              </span>
            </div>
            <p
              className="truncate text-[11px] font-medium uppercase tracking-wider"
              style={{ color: "var(--rs-text-muted)" }}
            >
              {roleMeta.label}
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-1.5 px-3 py-4" aria-label="Điều hướng chính">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = item.id === activeNav;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className="group relative flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-all duration-200"
                style={{
                  backgroundColor: active ? "var(--rs-primary-soft)" : "transparent",
                  color: active ? "var(--rs-primary)" : "var(--rs-text-secondary)",
                }}
              >
                {active && (
                  <span
                    className="absolute left-0 top-2.5 bottom-2.5 w-1 rounded-r-full"
                    style={{ backgroundColor: "var(--rs-primary)" }}
                    aria-hidden="true"
                  />
                )}
                <span className="flex items-center gap-3 truncate">
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.badge === "number" && item.badge > 0 && (
                  <span
                    className="inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 font-mono text-[11px] font-bold"
                    style={{
                      backgroundColor: active ? "var(--rs-primary)" : "var(--rs-surface-3)",
                      color: active ? "#ffffff" : "var(--rs-text)",
                    }}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t p-3" style={{ borderColor: "var(--rs-border)" }}>
          <div
            className="flex items-center gap-3 rounded-xl border p-3"
            style={{
              backgroundColor: "var(--rs-surface)",
              borderColor: "var(--rs-border)",
            }}
          >
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-bold"
              style={{ backgroundColor: roleMeta.soft, color: roleMeta.accent }}
            >
              {getInitials(user.name)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-bold" style={{ color: "var(--rs-text)" }}>
                {user.name}
              </p>
              <p className="truncate text-[11px]" style={{ color: "var(--rs-text-muted)" }}>
                {user.email}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={openPasswordModal}
            className="mt-2 flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors hover:opacity-90"
            style={{
              backgroundColor: "var(--rs-surface-2)",
              borderColor: "var(--rs-border)",
              color: "var(--rs-text-secondary)",
            }}
          >
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Đổi mật khẩu</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="mt-2 flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors hover:opacity-90"
            style={{
              backgroundColor: "var(--rs-surface-2)",
              borderColor: "var(--rs-border)",
              color: "var(--rs-text-secondary)",
            }}
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </aside>

      {/* Mobile Slide-out Menu */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="animate-rs-fade-in fixed inset-0 backdrop-blur-sm"
            style={{ backgroundColor: "var(--rs-backdrop)" }}
            onClick={() => setMobileMenuOpen(false)}
          />
          <div
            className="relative z-10 flex h-full w-72 flex-col border-r p-4"
            style={{
              backgroundColor: "var(--rs-surface)",
              borderColor: "var(--rs-border)",
            }}
          >
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <BrandMark size="sm" />
                <span className="font-bold" style={{ color: "var(--rs-text)" }}>
                  RoomShift 3.0
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Đóng menu"
                className="flex h-9 w-9 items-center justify-center rounded-xl border"
                style={{
                  borderColor: "var(--rs-border)",
                  color: "var(--rs-text-secondary)",
                }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <nav className="flex-1 space-y-1.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = item.id === activeNav;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className="flex min-h-11 w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold"
                    style={{
                      backgroundColor: active ? "var(--rs-primary-soft)" : "transparent",
                      color: active ? "var(--rs-primary)" : "var(--rs-text-secondary)",
                    }}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="h-4 w-4" />
                      {item.label}
                    </span>
                    {typeof item.badge === "number" && item.badge > 0 && (
                      <span
                        className="rounded-full px-2 py-0.5 font-mono text-[11px] font-bold text-white"
                        style={{ backgroundColor: "var(--rs-primary)" }}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="border-t pt-3" style={{ borderColor: "var(--rs-border)" }}>
              <p className="truncate text-xs font-bold" style={{ color: "var(--rs-text)" }}>
                {user.name}
              </p>
              <p className="mb-3 truncate text-[11px]" style={{ color: "var(--rs-text-muted)" }}>
                {roleMeta.label} • {user.email}
              </p>
              <button
                type="button"
                onClick={openPasswordModal}
                className="mb-2 flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border text-xs font-semibold"
                style={{
                  backgroundColor: "var(--rs-surface-2)",
                  borderColor: "var(--rs-border)",
                  color: "var(--rs-text)",
                }}
              >
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                Đổi mật khẩu
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border text-xs font-semibold"
                style={{
                  backgroundColor: "var(--rs-surface-2)",
                  borderColor: "var(--rs-border)",
                  color: "var(--rs-text)",
                }}
              >
                <LogOut className="h-3.5 w-3.5" />
                Đăng xuất
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header
          className="rs-glass sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b px-4 sm:px-6 lg:px-8"
          style={{ borderColor: "var(--rs-border)" }}
        >
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Mở menu điều hướng"
              className="flex h-9 w-9 items-center justify-center rounded-xl border lg:hidden"
              style={{
                backgroundColor: "var(--rs-surface-2)",
                borderColor: "var(--rs-border)",
                color: "var(--rs-text)",
              }}
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold sm:text-base" style={{ color: "var(--rs-text)" }}>
                {pageTitle}
              </h1>
              {pageSubtitle && (
                <p className="hidden truncate text-xs sm:block" style={{ color: "var(--rs-text-muted)" }}>
                  {pageSubtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            <div
              className="hidden items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-semibold md:inline-flex"
              style={{
                backgroundColor: "var(--rs-surface-2)",
                borderColor: "var(--rs-border)",
                color: "var(--rs-text-secondary)",
              }}
            >
              <span className="rs-live-dot" aria-hidden="true" />
              <span>Trực tuyến</span>
            </div>

            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={refreshing}
                title="Làm mới dữ liệu"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all hover:opacity-90 disabled:opacity-60"
                style={{
                  backgroundColor: "var(--rs-surface-2)",
                  borderColor: "var(--rs-border)",
                  color: "var(--rs-text)",
                }}
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">Làm mới</span>
              </button>
            )}

            <ThemeToggle compact />

            <button
              type="button"
              onClick={onLogout}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold lg:hidden"
              style={{
                backgroundColor: "var(--rs-surface-2)",
                borderColor: "var(--rs-border)",
                color: "var(--rs-text-secondary)",
              }}
              aria-label="Đăng xuất"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-24 sm:px-6 lg:px-8 lg:pb-10">
          <div key={activeNav} className="animate-rs-fade-up">
            {children}
          </div>
        </main>

        {/* Mobile Bottom Navigation Bar (375px+ AC11) */}
        {navItems.length > 1 && (
          <nav
            aria-label="Điều hướng nhanh di động"
            className="rs-glass fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t px-2 py-2 lg:hidden"
            style={{ borderColor: "var(--rs-border)" }}
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = item.id === activeNav;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className="relative flex min-h-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-[11px] font-semibold transition-colors"
                  style={{
                    color: active ? "var(--rs-primary)" : "var(--rs-text-muted)",
                    backgroundColor: active ? "var(--rs-primary-soft)" : "transparent",
                  }}
                >
                  <div className="relative">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {typeof item.badge === "number" && item.badge > 0 && (
                      <span
                        className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-mono text-[10px] font-bold text-white"
                        style={{ backgroundColor: "var(--rs-primary)" }}
                      >
                        {item.badge}
                      </span>
                    )}
                  </div>
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        )}
      </div>

      {passwordModalOpen && (
        <ChangePasswordModal onClose={() => setPasswordModalOpen(false)} />
      )}
    </div>
  );
}

type PasswordFieldKey = "current" | "new" | "confirm";

const PASSWORD_FIELDS: Array<{
  key: PasswordFieldKey;
  id: string;
  label: string;
  autoComplete: string;
  placeholder: string;
}> = [
  {
    key: "current",
    id: "cp-current-password",
    label: "Mật khẩu hiện tại",
    autoComplete: "current-password",
    placeholder: "Nhập mật khẩu hiện tại",
  },
  {
    key: "new",
    id: "cp-new-password",
    label: "Mật khẩu mới",
    autoComplete: "new-password",
    placeholder: "Tối thiểu 6 ký tự",
  },
  {
    key: "confirm",
    id: "cp-confirm-password",
    label: "Xác nhận mật khẩu mới",
    autoComplete: "new-password",
    placeholder: "Nhập lại mật khẩu mới",
  },
];

function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const [values, setValues] = useState<Record<PasswordFieldKey, string>>({
    current: "",
    new: "",
    confirm: "",
  });
  const [visible, setVisible] = useState<Record<PasswordFieldKey, boolean>>({
    current: false,
    new: false,
    confirm: false,
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !submitting) {
        onCloseRef.current();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [submitting]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!values.current || !values.new || !values.confirm) {
      setError("Vui lòng nhập đầy đủ thông tin");
      return;
    }
    if (values.new.length < 6) {
      setError("Mật khẩu mới cần tối thiểu 6 ký tự");
      return;
    }
    if (values.new.length > 128) {
      setError("Mật khẩu mới tối đa 128 ký tự");
      return;
    }
    if (values.new !== values.confirm) {
      setError("Mật khẩu xác nhận không khớp");
      return;
    }
    if (values.new === values.current) {
      setError("Mật khẩu mới phải khác mật khẩu hiện tại");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: values.current,
          newPassword: values.new,
          confirmPassword: values.confirm,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Không thể đổi mật khẩu");
        return;
      }
      setSuccess(data.message ?? "Đổi mật khẩu thành công");
      setValues({ current: "", new: "", confirm: "" });
    } catch {
      setError("Không thể kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="change-password-modal-title"
    >
      <div
        className="animate-rs-fade-in fixed inset-0 backdrop-blur-sm"
        style={{ backgroundColor: "var(--rs-backdrop)" }}
        onClick={() => {
          if (!submitting) onClose();
        }}
        aria-hidden="true"
      />

      <div
        className="animate-rs-scale relative z-10 w-full max-w-md rounded-2xl border p-6"
        style={{
          backgroundColor: "var(--rs-surface)",
          borderColor: "var(--rs-border-strong)",
          boxShadow: "var(--rs-shadow-lg)",
        }}
      >
        <div className="mb-5 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
              style={{
                backgroundColor: "var(--rs-primary-soft)",
                color: "var(--rs-primary)",
              }}
            >
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="change-password-modal-title"
                className="text-base font-bold"
                style={{ color: "var(--rs-text)" }}
              >
                Đổi mật khẩu
              </h2>
              <p className="text-xs" style={{ color: "var(--rs-text-secondary)" }}>
                Cập nhật mật khẩu đăng nhập tài khoản của bạn
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Đóng hộp thoại đổi mật khẩu"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-opacity hover:opacity-80 disabled:opacity-50"
            style={{
              backgroundColor: "var(--rs-surface-2)",
              borderColor: "var(--rs-border)",
              color: "var(--rs-text-secondary)",
            }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {PASSWORD_FIELDS.map((field) => {
            const isVisible = visible[field.key];
            return (
              <div key={field.key}>
                <label
                  htmlFor={field.id}
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wide"
                  style={{ color: "var(--rs-text-secondary)" }}
                >
                  {field.label} <span style={{ color: "var(--rs-rose)" }}>*</span>
                </label>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2"
                    style={{ color: "var(--rs-text-muted)" }}
                    aria-hidden="true"
                  />
                  <input
                    id={field.id}
                    type={isVisible ? "text" : "password"}
                    required
                    autoComplete={field.autoComplete}
                    placeholder={field.placeholder}
                    value={values[field.key]}
                    onChange={(e) =>
                      setValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                    }
                    className="rs-input min-h-11 w-full rounded-xl py-2.5 pl-10 pr-11 font-mono text-sm"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setVisible((prev) => ({ ...prev, [field.key]: !prev[field.key] }))
                    }
                    aria-label={isVisible ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                    className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg transition-opacity hover:opacity-80"
                    style={{ color: "var(--rs-text-muted)" }}
                  >
                    {isVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            );
          })}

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

          {success && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-xl border px-3.5 py-2.5 text-xs font-medium sm:text-sm"
              style={{
                backgroundColor: "var(--rs-emerald-soft)",
                borderColor: "var(--rs-emerald-border)",
                color: "var(--rs-emerald)",
              }}
            >
              {success}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="inline-flex min-h-10 items-center justify-center rounded-xl border px-4 py-2 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-50 sm:text-sm"
              style={{
                backgroundColor: "var(--rs-surface-2)",
                borderColor: "var(--rs-border)",
                color: "var(--rs-text-secondary)",
              }}
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-10 items-center justify-center rounded-xl px-4 py-2 text-xs font-semibold text-white transition-all hover:brightness-110 disabled:opacity-60 sm:text-sm"
              style={{
                backgroundColor: "var(--rs-primary)",
                boxShadow: "var(--rs-primary-glow)",
              }}
            >
              {submitting ? "Đang cập nhật..." : "Lưu mật khẩu"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
