"use client";

import { useEffect } from "react";
import { X } from "lucide-react";

interface SlideOverDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  size?: "md" | "lg" | "xl";
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export function SlideOverDrawer({
  open,
  onClose,
  title,
  subtitle,
  badge,
  size = "md",
  footer,
  children,
}: SlideOverDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const widthClass =
    size === "xl" ? "max-w-5xl" : size === "lg" ? "max-w-2xl" : "max-w-xl";

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="animate-rs-fade-in fixed inset-0 backdrop-blur-sm"
        style={{ backgroundColor: "var(--rs-backdrop)" }}
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        className={`animate-rs-drawer relative z-10 flex h-full w-full ${widthClass} flex-col border-l`}
        style={{
          backgroundColor: "var(--rs-surface)",
          borderColor: "var(--rs-border-strong)",
          boxShadow: "var(--rs-shadow-lg)",
        }}
      >
        <header
          className="rs-glass sticky top-0 z-20 flex items-start justify-between gap-4 border-b px-6 py-4"
          style={{ borderColor: "var(--rs-border)" }}
        >
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-base font-bold sm:text-lg" style={{ color: "var(--rs-text)" }}>
                {title}
              </h2>
              {badge}
            </div>
            {subtitle && (
              <p className="text-xs sm:text-sm" style={{ color: "var(--rs-text-secondary)" }}>
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng ngăn kéo"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors hover:opacity-80"
            style={{
              backgroundColor: "var(--rs-surface-2)",
              borderColor: "var(--rs-border)",
              color: "var(--rs-text-secondary)",
            }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>

        {footer && (
          <footer
            className="rs-glass sticky bottom-0 z-20 border-t px-6 py-4"
            style={{ borderColor: "var(--rs-border)" }}
          >
            {footer}
          </footer>
        )}
      </div>
    </div>
  );
}
