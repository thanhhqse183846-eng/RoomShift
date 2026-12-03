"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, X } from "lucide-react";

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
  size = "lg",
  footer,
  children,
}: SlideOverDrawerProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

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

  if (!open || !mounted) return null;

  const containerMaxWidth =
    size === "xl" ? "max-w-7xl" : size === "lg" ? "max-w-6xl" : "max-w-5xl";

  return createPortal(
    <div
      className="animate-rs-drawer rs-grid-bg fixed inset-0 z-50 flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      style={{ backgroundColor: "var(--rs-bg)", color: "var(--rs-text)" }}
    >
      <header
        className="rs-glass sticky top-0 z-20 border-b"
        style={{ borderColor: "var(--rs-border)" }}
      >
        <div
          className={`mx-auto flex w-full ${containerMaxWidth} items-center justify-between gap-4 px-5 py-4 sm:px-8`}
        >
          <div className="flex min-w-0 items-center gap-3.5">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border px-3.5 text-sm font-semibold transition-all hover:opacity-90"
              style={{
                backgroundColor: "var(--rs-surface-2)",
                borderColor: "var(--rs-border-strong)",
                color: "var(--rs-text)",
              }}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Quay lại</span>
            </button>

            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2
                  className="truncate text-base font-bold sm:text-xl"
                  style={{ color: "var(--rs-text)" }}
                >
                  {title}
                </h2>
                {badge}
              </div>
              {subtitle && (
                <p
                  className="truncate text-xs sm:text-sm"
                  style={{ color: "var(--rs-text-secondary)" }}
                >
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng trang chi tiết"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors hover:opacity-80"
            style={{
              backgroundColor: "var(--rs-surface-2)",
              borderColor: "var(--rs-border)",
              color: "var(--rs-text-secondary)",
            }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto">
        <div className={`mx-auto w-full ${containerMaxWidth} px-5 py-6 sm:px-8 sm:py-8`}>
          {children}
        </div>
      </div>

      {footer && (
        <footer
          className="rs-glass sticky bottom-0 z-20 border-t"
          style={{ borderColor: "var(--rs-border)" }}
        >
          <div className={`mx-auto w-full ${containerMaxWidth} px-5 py-4 sm:px-8`}>
            {footer}
          </div>
        </footer>
      )}
    </div>,
    document.body
  );
}
