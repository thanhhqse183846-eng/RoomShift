"use client";

import { ShieldCheck } from "lucide-react";

export function AdminDashboard() {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
          <ShieldCheck className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <h2 className="text-base font-semibold text-slate-900">Bảng điều khiển Quản trị viên</h2>
          <p className="mt-1 text-sm text-slate-600">
            Tài khoản Quản trị viên có giao diện riêng biệt và không có quyền duyệt yêu cầu đổi phòng mặc nhiên.
          </p>
        </div>
      </div>
    </section>
  );
}
