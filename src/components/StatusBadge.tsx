"use client";

import { CheckCircle2, Clock, AlertTriangle, XCircle, TimerOff } from "lucide-react";

const STATUS_MAP: Record<
  string,
  {
    label: string;
    shortLabel: string;
    color: string;
    bg: string;
    border: string;
    Icon: typeof Clock;
  }
> = {
  PENDING: {
    label: "Đang chờ (PENDING)",
    shortLabel: "Đang chờ",
    color: "var(--rs-amber)",
    bg: "var(--rs-amber-soft)",
    border: "var(--rs-amber-border)",
    Icon: Clock,
  },
  NEEDS_REVISION: {
    label: "Cần bổ sung (NEEDS_REVISION)",
    shortLabel: "Cần bổ sung",
    color: "var(--rs-rose)",
    bg: "var(--rs-rose-soft)",
    border: "var(--rs-rose-border)",
    Icon: AlertTriangle,
  },
  APPROVED: {
    label: "Đã duyệt (APPROVED)",
    shortLabel: "Đã duyệt",
    color: "var(--rs-emerald)",
    bg: "var(--rs-emerald-soft)",
    border: "var(--rs-emerald-border)",
    Icon: CheckCircle2,
  },
  REJECTED: {
    label: "Từ chối (REJECTED)",
    shortLabel: "Từ chối",
    color: "var(--rs-text-secondary)",
    bg: "var(--rs-surface-2)",
    border: "var(--rs-border-strong)",
    Icon: XCircle,
  },
  EXPIRED: {
    label: "Hết hạn (EXPIRED)",
    shortLabel: "Hết hạn",
    color: "var(--rs-text-muted)",
    bg: "var(--rs-surface-2)",
    border: "var(--rs-border)",
    Icon: TimerOff,
  },
  CANCELLED: {
    label: "Đã rút (CANCELLED)",
    shortLabel: "Đã rút",
    color: "var(--rs-text-secondary)",
    bg: "var(--rs-surface-2)",
    border: "var(--rs-border)",
    Icon: XCircle,
  },
};

export function StatusBadge({
  status,
  compact = false,
}: {
  status: string;
  compact?: boolean;
}) {
  const cfg = STATUS_MAP[status] ?? {
    label: status,
    shortLabel: status,
    color: "var(--rs-text-secondary)",
    bg: "var(--rs-surface-2)",
    border: "var(--rs-border)",
    Icon: Clock,
  };
  const Icon = cfg.Icon;

  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-tight"
      style={{
        color: cfg.color,
        backgroundColor: cfg.bg,
        borderColor: cfg.border,
      }}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{compact ? cfg.shortLabel : cfg.label}</span>
    </span>
  );
}
