"use client";

import { CheckCircle2, Clock, AlertTriangle, XCircle } from "lucide-react";

const STATUS_MAP: Record<
  string,
  { label: string; classes: string; Icon: typeof Clock }
> = {
  PENDING: {
    label: "Đang chờ (PENDING)",
    classes: "bg-amber-50 text-amber-900 border-amber-300",
    Icon: Clock,
  },
  NEEDS_REVISION: {
    label: "Cần bổ sung (NEEDS_REVISION)",
    classes: "bg-rose-50 text-rose-900 border-rose-300",
    Icon: AlertTriangle,
  },
  APPROVED: {
    label: "Đã duyệt (APPROVED)",
    classes: "bg-emerald-50 text-emerald-900 border-emerald-300",
    Icon: CheckCircle2,
  },
  REJECTED: {
    label: "Từ chối (REJECTED)",
    classes: "bg-slate-100 text-slate-800 border-slate-300",
    Icon: XCircle,
  },
};

export function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_MAP[status] ?? {
    label: status,
    classes: "bg-slate-100 text-slate-800 border-slate-300",
    Icon: Clock,
  };
  const Icon = cfg.Icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cfg.classes}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{cfg.label}</span>
    </span>
  );
}
