"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Bell,
  Building2,
  Calendar,
  Check,
  CheckCheck,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  FileEdit,
  Minus,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { AppShell, type NavItem } from "./AppShell";
import type { AuthUser } from "./LoginView";
import { SlideOverDrawer } from "./SlideOverDrawer";
import { StatusBadge } from "./StatusBadge";
import { FEATURE_OPTIONS, formatDate, formatDateTime, formatTimeRange } from "@/lib/format";

interface LecturerSession {
  id: string;
  start_time: string;
  end_time: string;
  class_code: string;
  class_name: string;
  room_code: string;
  building: string;
  floor: string;
  capacity: number;
  campus_name: string;
  open_request_id: string | null;
  open_request_status: string | null;
}

interface LecturerRequest {
  id: string;
  class_code: string;
  class_name: string;
  start_time: string;
  end_time: string;
  current_room_code: string;
  campus_name: string;
  reason: string;
  student_count: number;
  required_features_json: string;
  status: string;
  updated_at: string;
}

interface RequestDetail extends LecturerRequest {
  requiredFeatures: string[];
  events: Array<{
    id: string;
    actor_name: string;
    actor_role: string;
    action: string;
    comment: string;
    created_at: string;
  }>;
  roomChange: { old_room_code: string; new_room_code: string; applied_at: string } | null;
}

interface RoleNotification {
  id: string;
  request_id: string | null;
  type: string;
  title: string;
  message: string;
  created_at: string;
  read_at: string | null;
}

const ACTION_LABELS: Record<string, string> = {
  SUBMITTED: "Gửi yêu cầu mới",
  CLAIMED: "Điều phối viên nhận xử lý",
  RELEASED: "Điều phối viên trả lại yêu cầu",
  REQUESTED_REVISION: "Điều phối yêu cầu bổ sung",
  RESUBMITTED: "Giảng viên bổ sung & gửi lại",
  APPROVED: "Đã duyệt đổi phòng",
  REASSIGNED: "Điều phối đổi lại phòng sau duyệt",
  REJECTED: "Từ chối yêu cầu",
  EXPIRED: "Hệ thống tự động hết hạn",
  WITHDRAWN: "Giảng viên rút yêu cầu",
  CANCELLED: "Giảng viên đã hủy yêu cầu",
};

export function LecturerDashboard({
  user,
  onLogout,
}: {
  user: AuthUser;
  onLogout: () => void;
}) {
  const [activeNav, setActiveNav] = useState("sessions");
  const [sessions, setSessions] = useState<LecturerSession[]>([]);
  const [requests, setRequests] = useState<LecturerRequest[]>([]);
  const [notifications, setNotifications] = useState<RoleNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [dateFilter, setDateFilter] = useState<string>("");
  const [minLeadHours, setMinLeadHours] = useState<number>(12);

  const [selectedSession, setSelectedSession] = useState<LecturerSession | null>(null);
  const [reason, setReason] = useState("");
  const [studentCount, setStudentCount] = useState("40");
  const [features, setFeatures] = useState<string[]>(["PROJECTOR"]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [detail, setDetail] = useState<RequestDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [revReason, setRevReason] = useState("");
  const [revCount, setRevCount] = useState("40");
  const [revFeatures, setRevFeatures] = useState<string[]>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sesRes, reqRes, ntfRes, setRes] = await Promise.all([
        fetch("/api/lecturer/sessions"),
        fetch("/api/lecturer/requests"),
        fetch("/api/notifications"),
        fetch("/api/settings"),
      ]);
      if (!sesRes.ok || !reqRes.ok) {
        throw new Error("Không thể tải dữ liệu giảng dạy");
      }
      const sesData = await sesRes.json();
      const reqData = await reqRes.json();
      const ntfData = ntfRes.ok ? await ntfRes.json() : { notifications: [] };
      const setData = setRes.ok ? await setRes.json() : { settings: { minLeadHours: 12 } };
      setSessions(sesData.sessions ?? []);
      setRequests(reqData.requests ?? []);
      setNotifications(ntfData.notifications ?? []);
      if (typeof setData.settings?.minLeadHours === "number") {
        setMinLeadHours(setData.settings.minLeadHours);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đã xảy ra lỗi");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read_at).length,
    [notifications]
  );

  const stats = useMemo(() => {
    const pending = requests.filter((r) => r.status === "PENDING").length;
    const revision = requests.filter((r) => r.status === "NEEDS_REVISION").length;
    const approved = requests.filter((r) => r.status === "APPROVED").length;
    const rejected = requests.filter((r) => r.status === "REJECTED").length;
    const expired = requests.filter((r) => r.status === "EXPIRED").length;
    const cancelled = requests.filter((r) => r.status === "CANCELLED").length;
    return { totalSessions: sessions.length, pending, revision, approved, rejected, expired, cancelled };
  }, [sessions, requests]);

  const visibleSessions = useMemo(() => {
    if (!dateFilter) return sessions;
    return sessions.filter((s) => formatDate(s.start_time) === dateFilter);
  }, [sessions, dateFilter]);

  const filteredRequests = useMemo(() => {
    if (statusFilter === "ALL") return requests;
    return requests.filter((r) => r.status === statusFilter);
  }, [requests, statusFilter]);

  const navItems: NavItem[] = [
    { id: "sessions", label: "Lịch giảng dạy", icon: Calendar, badge: sessions.length },
    {
      id: "requests",
      label: "Yêu cầu đổi phòng",
      icon: ClipboardList,
      badge: stats.pending + stats.revision,
    },
    { id: "notifications", label: "Thông báo", icon: Bell, badge: unreadCount },
  ];

  function openCreateDrawer(ses: LecturerSession) {
    setSelectedSession(ses);
    setReason("");
    setStudentCount(String(Math.max(40, ses.capacity)));
    setFeatures(["PROJECTOR"]);
    setFormError(null);
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedSession) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch("/api/lecturer/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: selectedSession.id,
          reason,
          studentCount: Number(studentCount),
          requiredFeatures: features,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error ?? "Không thể gửi yêu cầu");
        return;
      }
      setSelectedSession(null);
      setToast("Đã gửi yêu cầu đổi phòng thành công (PENDING).");
      await loadData();
    } catch {
      setFormError("Lỗi kết nối khi gửi yêu cầu");
    } finally {
      setSubmitting(false);
    }
  }

  async function openDetailDrawer(id: string) {
    setFormError(null);
    setCancelError(null);
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/lecturer/requests/${id}`);
      if (!res.ok) throw new Error("Không thể tải chi tiết yêu cầu. Vui lòng thử lại.");
      const data = await res.json();
      const d: RequestDetail = data.request;
      setDetail(d);
      setRevReason(d.reason);
      setRevCount(String(d.student_count));
      setRevFeatures(d.requiredFeatures);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi tải chi tiết yêu cầu");
    } finally {
      setDetailLoading(false);
    }
  }

  async function handleResubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/lecturer/requests/${detail.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason: revReason,
          studentCount: Number(revCount),
          requiredFeatures: revFeatures,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error ?? "Không thể cập nhật yêu cầu");
        return;
      }
      setDetail(null);
      setToast("Đã bổ sung thông tin và gửi lại yêu cầu (PENDING).");
      await loadData();
    } catch {
      setFormError("Lỗi kết nối khi gửi lại yêu cầu");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelRequest(requestId: string) {
    if (!window.confirm("Bạn có chắc muốn hủy yêu cầu đổi phòng này?")) return;
    setCancellingId(requestId);
    setCancelError(null);
    try {
      const res = await fetch(`/api/lecturer/requests/${requestId}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error ?? "Không thể hủy yêu cầu";
        setCancelError(msg);
        return;
      }
      setDetail((prev) => (prev?.id === requestId ? null : prev));
      setToast("Đã hủy yêu cầu đổi phòng.");
      await loadData();
    } catch {
      setCancelError("Lỗi kết nối khi hủy yêu cầu");
    } finally {
      setCancellingId(null);
    }
  }

  async function handleMarkNotificationRead(id: string) {
    const res = await fetch(`/api/notifications/${id}/read`, { method: "PATCH" });
    if (res.ok) await loadData();
  }

  async function handleMarkAllRead() {
    if (unreadCount === 0) return;
    const res = await fetch("/api/notifications/read-all", { method: "PATCH" });
    if (res.ok) await loadData();
  }

  function toggleFeature(code: string, list: string[], setter: (v: string[]) => void) {
    setter(list.includes(code) ? list.filter((c) => c !== code) : [...list, code]);
  }

  function stepCount(current: string, delta: number, setter: (v: string) => void) {
    const parsed = Number.parseInt(current, 10);
    const next = Math.max(1, (Number.isNaN(parsed) ? 30 : parsed) + delta);
    setter(String(next));
  }

  const latestFeedbackEvent = useMemo(() => {
    if (!detail) return null;
    const revEvents = detail.events.filter(
      (ev) => ev.action === "REQUESTED_REVISION" || ev.action === "REJECTED"
    );
    return revEvents.length > 0 ? revEvents[revEvents.length - 1] : null;
  }, [detail]);

  return (
    <AppShell
      user={user}
      navItems={navItems}
      activeNav={activeNav}
      onSelectNav={setActiveNav}
      pageTitle="Không gian Giảng viên"
      pageSubtitle={`Xin chào, ${user.name} • Quản lý buổi giảng, yêu cầu & thông báo`}
      onRefresh={() => void loadData()}
      refreshing={loading}
      onLogout={onLogout}
    >
      <div className="space-y-6">
        {toast && (
          <div
            role="status"
            className="animate-rs-scale flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-sm font-semibold"
            style={{
              backgroundColor: "var(--rs-emerald-soft)",
              borderColor: "var(--rs-emerald-border)",
              color: "var(--rs-emerald)",
            }}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{toast}</span>
          </div>
        )}

        {/* Bento KPI Row */}
        <section aria-label="Tổng quan nhanh" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {[
            { label: "Buổi được phân công", value: stats.totalSessions, color: "var(--rs-primary)", bg: "var(--rs-primary-soft)", Icon: Calendar },
            { label: "Đang chờ duyệt", value: stats.pending, color: "var(--rs-amber)", bg: "var(--rs-amber-soft)", Icon: Clock },
            { label: "Cần bổ sung", value: stats.revision, color: "var(--rs-rose)", bg: "var(--rs-rose-soft)", Icon: AlertCircle },
            { label: "Đã duyệt đổi phòng", value: stats.approved, color: "var(--rs-emerald)", bg: "var(--rs-emerald-soft)", Icon: CheckCircle2 },
          ].map((kpi) => {
            const Icon = kpi.Icon;
            return (
              <div key={kpi.label} className="rs-card rounded-2xl p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold" style={{ color: "var(--rs-text-secondary)" }}>
                    {kpi.label}
                  </span>
                  <div
                    className="flex h-8 w-8 items-center justify-center rounded-xl"
                    style={{ backgroundColor: kpi.bg, color: kpi.color }}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                </div>
                <p className="mt-3 font-mono text-2xl font-bold tracking-tight sm:text-3xl" style={{ color: "var(--rs-text)" }}>
                  {kpi.value}
                </p>
              </div>
            );
          })}
        </section>

        {loading ? (
          <div role="status" className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="rs-card rounded-2xl p-5">
                <div className="rs-skeleton h-4 w-24 rounded-md" />
                <div className="rs-skeleton mt-3 h-6 w-2/3 rounded-md" />
                <div className="rs-skeleton mt-4 h-11 w-full rounded-xl" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div
            role="alert"
            className="rounded-2xl border p-6"
            style={{
              backgroundColor: "var(--rs-rose-soft)",
              borderColor: "var(--rs-rose-border)",
              color: "var(--rs-rose)",
            }}
          >
            <p className="font-bold">{error}</p>
            <button
              type="button"
              onClick={() => void loadData()}
              className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white"
              style={{ backgroundColor: "var(--rs-rose)" }}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Thử lại
            </button>
          </div>
        ) : activeNav === "sessions" ? (
          <section aria-labelledby="lec-sessions-heading" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 id="lec-sessions-heading" className="text-base font-bold sm:text-lg" style={{ color: "var(--rs-text)" }}>
                  Lịch giảng dạy được phân công
                </h2>
                <p className="text-xs" style={{ color: "var(--rs-text-muted)" }}>
                  Chọn buổi học để tạo yêu cầu đổi phòng hoặc theo dõi hồ sơ đang mở
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href="/api/lecturer/sessions/ics"
                  download
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all hover:opacity-90"
                  style={{
                    backgroundColor: "var(--rs-surface-2)",
                    borderColor: "var(--rs-border)",
                    color: "var(--rs-text)",
                  }}
                >
                  <Download className="h-3.5 w-3.5" style={{ color: "var(--rs-primary)" }} aria-hidden="true" />
                  <span>Xuất lịch (.ics)</span>
                </a>
                <input
                  type="date"
                  aria-label="Lọc theo ngày"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="rs-input min-h-9 rounded-xl px-3 py-1.5 text-xs"
                />
                {dateFilter && (
                  <button
                    type="button"
                    onClick={() => setDateFilter("")}
                    className="text-xs font-semibold hover:underline"
                    style={{ color: "var(--rs-rose)" }}
                  >
                    Xóa ngày
                  </button>
                )}
              </div>
            </div>

            {visibleSessions.length === 0 ? (
              <div className="rs-card rounded-2xl border-dashed p-10 text-center text-sm" style={{ color: "var(--rs-text-muted)" }}>
                Chưa có buổi học nào phù hợp bộ lọc.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {visibleSessions.map((ses) => (
                  <article key={ses.id} className="rs-card rs-card-interactive flex flex-col justify-between rounded-2xl p-5">
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <span
                            className="inline-block rounded-md px-2 py-0.5 font-mono text-xs font-bold"
                            style={{ backgroundColor: "var(--rs-primary-soft)", color: "var(--rs-primary)" }}
                          >
                            {ses.class_code}
                          </span>
                          <h3 className="mt-2 text-base font-bold" style={{ color: "var(--rs-text)" }}>
                            {ses.class_name}
                          </h3>
                        </div>
                        <div
                          className="shrink-0 rounded-xl border px-3 py-1.5 text-right"
                          style={{ backgroundColor: "var(--rs-surface-2)", borderColor: "var(--rs-border)" }}
                        >
                          <p className="font-mono text-sm font-bold" style={{ color: "var(--rs-text)" }}>
                            {ses.room_code}
                          </p>
                          <p className="font-mono text-[11px]" style={{ color: "var(--rs-text-muted)" }}>
                            {ses.capacity} chỗ
                          </p>
                        </div>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs" style={{ color: "var(--rs-text-secondary)" }}>
                        <span className="inline-flex items-center gap-1.5 font-mono">
                          <Clock className="h-3.5 w-3.5" style={{ color: "var(--rs-cyan)" }} />
                          {formatDate(ses.start_time)} • {formatTimeRange(ses.start_time, ses.end_time)}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Building2 className="h-3.5 w-3.5" style={{ color: "var(--rs-text-muted)" }} />
                          {ses.campus_name} — {ses.building}, {ses.floor}
                        </span>
                      </div>
                    </div>

                    <div className="mt-5 border-t pt-4" style={{ borderColor: "var(--rs-border)" }}>
                      {ses.open_request_id ? (
                        <button
                          type="button"
                          onClick={() => void openDetailDrawer(ses.open_request_id!)}
                          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-all hover:opacity-90"
                          style={{
                            backgroundColor:
                              ses.open_request_status === "NEEDS_REVISION"
                                ? "var(--rs-rose-soft)"
                                : "var(--rs-amber-soft)",
                            borderColor:
                              ses.open_request_status === "NEEDS_REVISION"
                                ? "var(--rs-rose-border)"
                                : "var(--rs-amber-border)",
                            color:
                              ses.open_request_status === "NEEDS_REVISION"
                                ? "var(--rs-rose)"
                                : "var(--rs-amber)",
                          }}
                        >
                          <FileEdit className="h-4 w-4" aria-hidden="true" />
                          <span>
                            {ses.open_request_status === "NEEDS_REVISION"
                              ? "Cần bổ sung thông tin — Mở ngay"
                              : "Đang chờ duyệt (PENDING) — Xem chi tiết"}
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openCreateDrawer(ses)}
                          disabled={Date.parse(ses.start_time) - Date.now() < minLeadHours * 3_600_000 || Date.parse(ses.start_time) <= Date.now()}
                          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white transition-all hover:brightness-110 disabled:opacity-50"
                          style={{
                            backgroundColor: "var(--rs-primary)",
                            boxShadow: "var(--rs-primary-glow)",
                          }}
                        >
                          <Plus className="h-4 w-4" aria-hidden="true" />
                          <span>{Date.parse(ses.start_time) - Date.now() < minLeadHours * 3_600_000 || Date.parse(ses.start_time) <= Date.now() ? `Đã qua hạn gửi (${minLeadHours} giờ trước buổi học)` : "Gửi yêu cầu đổi phòng"}</span>
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        ) : activeNav === "requests" ? (
          <section aria-labelledby="lec-requests-heading" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 id="lec-requests-heading" className="text-base font-bold sm:text-lg" style={{ color: "var(--rs-text)" }}>
                  Danh sách yêu cầu đã gửi
                </h2>
                <p className="text-xs" style={{ color: "var(--rs-text-muted)" }}>
                  Theo dõi trạng thái, phản hồi điều phối viên và lịch sử xử lý
                </p>
              </div>

              <div
                className="inline-flex flex-wrap gap-1 rounded-xl border p-1"
                style={{ backgroundColor: "var(--rs-surface-2)", borderColor: "var(--rs-border)" }}
              >
                {[
                  { id: "ALL", label: `Tất cả (${requests.length})` },
                  { id: "PENDING", label: `Đang chờ (${stats.pending})` },
                  { id: "NEEDS_REVISION", label: `Cần bổ sung (${stats.revision})` },
                  { id: "APPROVED", label: `Đã duyệt (${stats.approved})` },
                  { id: "REJECTED", label: `Từ chối (${stats.rejected})` },
                  { id: "EXPIRED", label: `Hết hạn (${stats.expired})` },
                  { id: "CANCELLED", label: `Đã rút (${stats.cancelled})` },
                ].map((tab) => {
                  const active = statusFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setStatusFilter(tab.id)}
                      className="rounded-lg px-3 py-1.5 text-xs font-semibold transition-all"
                      style={{
                        backgroundColor: active ? "var(--rs-surface)" : "transparent",
                        color: active ? "var(--rs-text)" : "var(--rs-text-secondary)",
                        boxShadow: active ? "var(--rs-shadow-sm)" : "none",
                      }}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {cancelError && (
              <div
                role="alert"
                className="flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm font-medium"
                style={{
                  backgroundColor: "var(--rs-rose-soft)",
                  borderColor: "var(--rs-rose-border)",
                  color: "var(--rs-rose)",
                }}
              >
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{cancelError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setCancelError(null)}
                  aria-label="Đóng thông báo lỗi hủy yêu cầu"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-opacity hover:opacity-80"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}

            {filteredRequests.length === 0 ? (
              <div className="rs-card rounded-2xl border-dashed p-10 text-center text-sm" style={{ color: "var(--rs-text-muted)" }}>
                Chưa có yêu cầu đổi phòng nào trong mục này.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredRequests.map((req) => (
                  <div
                    key={req.id}
                    className="rs-card rs-card-interactive flex flex-col justify-between gap-4 rounded-2xl p-5 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="rounded-md px-2 py-0.5 font-mono text-xs font-bold"
                          style={{ backgroundColor: "var(--rs-primary-soft)", color: "var(--rs-primary)" }}
                        >
                          {req.class_code}
                        </span>
                        <StatusBadge status={req.status} />
                      </div>
                      <p className="text-sm font-medium" style={{ color: "var(--rs-text)" }}>
                        {req.reason}
                      </p>
                      <p className="font-mono text-xs" style={{ color: "var(--rs-text-muted)" }}>
                        {formatDate(req.start_time)} • {formatTimeRange(req.start_time, req.end_time)} • Phòng:{" "}
                        <strong style={{ color: "var(--rs-text-secondary)" }}>{req.current_room_code}</strong> • Sĩ số:{" "}
                        {req.student_count} • {req.campus_name}
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {(req.status === "PENDING" || req.status === "NEEDS_REVISION") && (
                        <button
                          type="button"
                          disabled={cancellingId === req.id}
                          onClick={() => void handleCancelRequest(req.id)}
                          className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl border px-3.5 py-2 text-sm font-semibold transition-all hover:opacity-90 disabled:opacity-60"
                          style={{
                            backgroundColor: "var(--rs-surface-2)",
                            borderColor: "var(--rs-border)",
                            color: "var(--rs-text-secondary)",
                          }}
                        >
                          {cancellingId === req.id ? "Đang hủy..." : "Hủy yêu cầu"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void openDetailDrawer(req.id)}
                        className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-all hover:opacity-90"
                        style={{
                          backgroundColor:
                            req.status === "NEEDS_REVISION" ? "var(--rs-rose-soft)" : "var(--rs-surface-2)",
                          borderColor:
                            req.status === "NEEDS_REVISION" ? "var(--rs-rose-border)" : "var(--rs-border)",
                          color: req.status === "NEEDS_REVISION" ? "var(--rs-rose)" : "var(--rs-text)",
                        }}
                      >
                        <span>{req.status === "NEEDS_REVISION" ? "Bổ sung ngay" : "Xem chi tiết"}</span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : (
          <section aria-labelledby="lec-notif-heading" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 id="lec-notif-heading" className="text-base font-bold sm:text-lg" style={{ color: "var(--rs-text)" }}>
                  Thông báo của Giảng viên ({unreadCount} chưa đọc)
                </h2>
                <p className="text-xs" style={{ color: "var(--rs-text-muted)" }}>
                  Cập nhật tức thời khi yêu cầu được duyệt, yêu cầu bổ sung hoặc từ chối
                </p>
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void handleMarkAllRead()}
                  className="inline-flex min-h-10 items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold"
                  style={{
                    backgroundColor: "var(--rs-surface-2)",
                    borderColor: "var(--rs-border)",
                    color: "var(--rs-text)",
                  }}
                >
                  <CheckCheck className="h-4 w-4" style={{ color: "var(--rs-primary)" }} />
                  <span>Đánh dấu tất cả đã đọc</span>
                </button>
              )}
            </div>

            {notifications.length === 0 ? (
              <div className="rs-card rounded-2xl border-dashed p-10 text-center text-sm" style={{ color: "var(--rs-text-muted)" }}>
                Chưa có thông báo nào.
              </div>
            ) : (
              <div className="space-y-3">
                {notifications.map((ntf) => {
                  const isUnread = !ntf.read_at;
                  return (
                    <div
                      key={ntf.id}
                      className="rs-card flex flex-col justify-between gap-4 rounded-2xl p-5 sm:flex-row sm:items-center"
                      style={{
                        borderColor: isUnread ? "var(--rs-primary-border)" : "var(--rs-border)",
                        backgroundColor: isUnread ? "var(--rs-primary-soft)" : "var(--rs-surface)",
                      }}
                    >
                      <div className="space-y-1">
                        <p className="text-sm font-bold" style={{ color: "var(--rs-text)" }}>
                          {ntf.title}
                        </p>
                        <p className="text-sm" style={{ color: "var(--rs-text-secondary)" }}>
                          {ntf.message}
                        </p>
                        <p className="font-mono text-[11px]" style={{ color: "var(--rs-text-muted)" }}>
                          {formatDateTime(ntf.created_at)}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-wrap gap-2">
                        {ntf.request_id && (
                          <button
                            type="button"
                            onClick={() => void openDetailDrawer(ntf.request_id!)}
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white"
                            style={{ backgroundColor: "var(--rs-primary)" }}
                          >
                            <span>Mở yêu cầu</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {isUnread && (
                          <button
                            type="button"
                            onClick={() => void handleMarkNotificationRead(ntf.id)}
                            className="inline-flex min-h-10 items-center gap-1 rounded-xl border px-3 py-2 text-xs font-semibold"
                            style={{
                              backgroundColor: "var(--rs-surface)",
                              borderColor: "var(--rs-border)",
                              color: "var(--rs-text)",
                            }}
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>Đã đọc</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>

      {/* Create Request Drawer */}
      <SlideOverDrawer
        open={Boolean(selectedSession)}
        onClose={() => setSelectedSession(null)}
        title="Tạo yêu cầu đổi phòng"
        subtitle={
          selectedSession
            ? `${selectedSession.class_code} • ${formatDate(selectedSession.start_time)} (${formatTimeRange(selectedSession.start_time, selectedSession.end_time)})`
            : undefined
        }
        badge={
          selectedSession && (
            <span
              className="rounded-full border px-2.5 py-0.5 font-mono text-xs font-bold"
              style={{
                backgroundColor: "var(--rs-surface-2)",
                borderColor: "var(--rs-border)",
                color: "var(--rs-text-secondary)",
              }}
            >
              Phòng {selectedSession.room_code}
            </span>
          )
        }
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setSelectedSession(null)}
              className="min-h-11 rounded-xl border px-4 py-2 text-sm font-semibold"
              style={{
                backgroundColor: "var(--rs-surface-2)",
                borderColor: "var(--rs-border)",
                color: "var(--rs-text-secondary)",
              }}
            >
              Hủy
            </button>
            <button
              type="submit"
              form="create-request-form"
              disabled={submitting}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl px-5 py-2 text-sm font-semibold text-white transition-all hover:brightness-110 disabled:opacity-60"
              style={{ backgroundColor: "var(--rs-primary)", boxShadow: "var(--rs-primary-glow)" }}
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>{submitting ? "Đang gửi..." : "Gửi yêu cầu"}</span>
            </button>
          </div>
        }
      >
        {selectedSession && (
          <form
            id="create-request-form"
            onSubmit={handleCreateSubmit}
            className="grid grid-cols-1 gap-6 lg:grid-cols-12"
          >
            {/* Left column: Session summary + student count */}
            <div className="space-y-5 lg:col-span-5">
              <div
                className="rounded-2xl border p-5"
                style={{ backgroundColor: "var(--rs-surface)", borderColor: "var(--rs-border-strong)" }}
              >
                <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--rs-text-muted)" }}>
                  Buổi học đang chọn
                </p>
                <p className="mt-1.5 text-lg font-bold" style={{ color: "var(--rs-text)" }}>
                  {selectedSession.class_code} — {selectedSession.class_name}
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl border p-3" style={{ backgroundColor: "var(--rs-surface-2)", borderColor: "var(--rs-border)" }}>
                    <span style={{ color: "var(--rs-text-muted)" }}>Thời gian</span>
                    <p className="mt-1 font-mono font-bold" style={{ color: "var(--rs-text)" }}>
                      {formatDate(selectedSession.start_time)}
                    </p>
                    <p className="font-mono text-[11px]" style={{ color: "var(--rs-text-secondary)" }}>
                      {formatTimeRange(selectedSession.start_time, selectedSession.end_time)}
                    </p>
                  </div>
                  <div className="rounded-xl border p-3" style={{ backgroundColor: "var(--rs-surface-2)", borderColor: "var(--rs-border)" }}>
                    <span style={{ color: "var(--rs-text-muted)" }}>Phòng hiện tại</span>
                    <p className="mt-1 font-mono text-base font-bold" style={{ color: "var(--rs-primary)" }}>
                      {selectedSession.room_code}
                    </p>
                    <p className="text-[11px]" style={{ color: "var(--rs-text-secondary)" }}>
                      {selectedSession.building}, {selectedSession.floor} ({selectedSession.capacity} chỗ)
                    </p>
                  </div>
                </div>
                <p className="mt-3 text-xs" style={{ color: "var(--rs-text-secondary)" }}>
                  {selectedSession.campus_name}
                </p>
                {minLeadHours > 0 && (
                  <p className="mt-3 rounded-xl border px-3 py-2 text-xs font-medium" style={{ backgroundColor: "var(--rs-cyan-soft)", borderColor: "var(--rs-border)", color: "var(--rs-cyan)" }}>
                    Lưu ý chính sách (US-05): chỉ gửi được cho buổi chưa diễn ra và trước giờ học tối thiểu{" "}
                    <strong>{minLeadHours} giờ</strong>.
                  </p>
                )}
              </div>

              <div
                className="rounded-2xl border p-5"
                style={{ backgroundColor: "var(--rs-surface)", borderColor: "var(--rs-border)" }}
              >
                <label
                  htmlFor="req-count"
                  className="mb-2 block text-xs font-semibold uppercase tracking-wide"
                  style={{ color: "var(--rs-text-secondary)" }}
                >
                  Sĩ số dự kiến <span style={{ color: "var(--rs-rose)" }}>*</span>
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => stepCount(studentCount, -5, setStudentCount)}
                    aria-label="Giảm 5"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border"
                    style={{ backgroundColor: "var(--rs-surface-2)", borderColor: "var(--rs-border)", color: "var(--rs-text)" }}
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <div className="relative flex-1">
                    <Users className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2" style={{ color: "var(--rs-text-muted)" }} />
                    <input
                      id="req-count"
                      type="text"
                      inputMode="numeric"
                      required
                      value={studentCount}
                      onChange={(e) => setStudentCount(e.target.value)}
                      className="rs-input min-h-11 w-full rounded-xl py-2 pl-10 pr-3 text-center font-mono text-base font-bold"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => stepCount(studentCount, 5, setStudentCount)}
                    aria-label="Tăng 5"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border"
                    style={{ backgroundColor: "var(--rs-surface-2)", borderColor: "var(--rs-border)", color: "var(--rs-text)" }}
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Right column: Reason + Equipment + Errors */}
            <div className="space-y-5 lg:col-span-7">
              <div
                className="rounded-2xl border p-5"
                style={{ backgroundColor: "var(--rs-surface)", borderColor: "var(--rs-border)" }}
              >
                <label
                  htmlFor="req-reason"
                  className="mb-2 block text-xs font-semibold uppercase tracking-wide"
                  style={{ color: "var(--rs-text-secondary)" }}
                >
                  Lý do đổi phòng <span style={{ color: "var(--rs-rose)" }}>*</span>
                </label>
                <textarea
                  id="req-reason"
                  required
                  minLength={5}
                  rows={5}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Ví dụ: Lớp tăng sĩ số lên 40 sinh viên, phòng hiện tại chỉ có 35 chỗ"
                  className="rs-input w-full rounded-xl p-3.5 text-sm"
                />
              </div>

              <fieldset
                className="space-y-3 rounded-2xl border p-5"
                style={{ backgroundColor: "var(--rs-surface)", borderColor: "var(--rs-border)" }}
              >
                <legend className="px-1 text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--rs-text-secondary)" }}>
                  Nhu cầu thiết bị bắt buộc
                </legend>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {FEATURE_OPTIONS.map((opt) => {
                    const checked = features.includes(opt.code);
                    return (
                      <button
                        key={opt.code}
                        type="button"
                        onClick={() => toggleFeature(opt.code, features, setFeatures)}
                        aria-pressed={checked}
                        className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-all"
                        style={{
                          backgroundColor: checked ? "var(--rs-primary-soft)" : "var(--rs-surface-2)",
                          borderColor: checked ? "var(--rs-primary-border)" : "var(--rs-border)",
                          color: checked ? "var(--rs-primary)" : "var(--rs-text-secondary)",
                        }}
                      >
                        {checked && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                        <span className="truncate">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              {formError && (
                <div
                  role="alert"
                  aria-live="polite"
                  className="rounded-xl border px-4 py-3 text-sm font-medium"
                  style={{
                    backgroundColor: "var(--rs-rose-soft)",
                    borderColor: "var(--rs-rose-border)",
                    color: "var(--rs-rose)",
                  }}
                >
                  {formError}
                </div>
              )}
            </div>
          </form>
        )}
      </SlideOverDrawer>

      {/* Detail & Revision Drawer */}
      <SlideOverDrawer
        open={Boolean(detail) || detailLoading}
        onClose={() => {
          setDetail(null);
          setCancelError(null);
        }}
        title={detail ? `Chi tiết yêu cầu — ${detail.class_code}` : "Đang tải chi tiết..."}
        subtitle={
          detail
            ? `${formatDate(detail.start_time)} • ${formatTimeRange(detail.start_time, detail.end_time)} • ${detail.campus_name}`
            : undefined
        }
        badge={detail && <StatusBadge status={detail.status} compact />}
        size="lg"
        footer={
          detail && (
            <div className="flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setDetail(null);
                  setCancelError(null);
                }}
                className="min-h-11 rounded-xl border px-4 py-2 text-sm font-semibold"
                style={{
                  backgroundColor: "var(--rs-surface-2)",
                  borderColor: "var(--rs-border)",
                  color: "var(--rs-text-secondary)",
                }}
              >
                Đóng
              </button>
              {(detail.status === "PENDING" || detail.status === "NEEDS_REVISION") && (
                <button
                  type="button"
                  disabled={cancellingId === detail.id}
                  onClick={() => void handleCancelRequest(detail.id)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-all hover:opacity-90 disabled:opacity-60"
                  style={{
                    backgroundColor: "var(--rs-rose-soft)",
                    borderColor: "var(--rs-rose-border)",
                    color: "var(--rs-rose)",
                  }}
                >
                  <span>{cancellingId === detail.id ? "Đang hủy..." : "Hủy yêu cầu"}</span>
                </button>
              )}
              {detail.status === "NEEDS_REVISION" && (
                <button
                  type="submit"
                  form="resubmit-request-form"
                  disabled={submitting}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl px-5 py-2 text-sm font-semibold text-white transition-all hover:brightness-110 disabled:opacity-60"
                  style={{ backgroundColor: "var(--rs-primary)", boxShadow: "var(--rs-primary-glow)" }}
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  <span>{submitting ? "Đang gửi..." : "Cập nhật & Gửi lại yêu cầu"}</span>
                </button>
              )}
            </div>
          )
        }
      >
        {detailLoading || !detail ? (
          <div className="space-y-3">
            <div className="rs-skeleton h-20 w-full rounded-2xl" />
            <div className="rs-skeleton h-32 w-full rounded-2xl" />
          </div>
        ) : (
          <div className="space-y-5">
            {cancelError && (
              <div
                role="alert"
                className="flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm font-medium"
                style={{
                  backgroundColor: "var(--rs-rose-soft)",
                  borderColor: "var(--rs-rose-border)",
                  color: "var(--rs-rose)",
                }}
              >
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{cancelError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setCancelError(null)}
                  aria-label="Đóng thông báo lỗi hủy yêu cầu"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-opacity hover:opacity-80"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}

            {detail.roomChange && (
              <div
                className="rounded-2xl border p-4"
                style={{ backgroundColor: "var(--rs-emerald-soft)", borderColor: "var(--rs-emerald-border)" }}
              >
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider" style={{ color: "var(--rs-emerald)" }}>
                  <Sparkles className="h-4 w-4" />
                  <span>Đã duyệt đổi phòng thành công</span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-3 font-mono text-lg font-bold">
                  <span className="line-through opacity-70" style={{ color: "var(--rs-text-secondary)" }}>
                    {detail.roomChange.old_room_code}
                  </span>
                  <ArrowRight className="h-5 w-5" style={{ color: "var(--rs-emerald)" }} />
                  <span style={{ color: "var(--rs-emerald)" }}>{detail.roomChange.new_room_code}</span>
                </div>
              </div>
            )}

            {(detail.status === "NEEDS_REVISION" || detail.status === "REJECTED") && latestFeedbackEvent && (
              <div
                className="rounded-2xl border p-4"
                style={{ backgroundColor: "var(--rs-rose-soft)", borderColor: "var(--rs-rose-border)" }}
              >
                <p className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--rs-rose)" }}>
                  {detail.status === "REJECTED" ? "Lý do từ chối" : "Phản hồi từ Điều phối viên"} (
                  {latestFeedbackEvent.actor_name})
                </p>
                <p className="mt-1.5 text-sm font-medium" style={{ color: "var(--rs-text)" }}>
                  “{latestFeedbackEvent.comment}”
                </p>
              </div>
            )}

            {detail.status === "NEEDS_REVISION" && (
              <form
                id="resubmit-request-form"
                onSubmit={handleResubmit}
                className="space-y-4 rounded-2xl border p-4"
                style={{ backgroundColor: "var(--rs-surface-2)", borderColor: "var(--rs-border)" }}
              >
                <h3 className="text-sm font-bold" style={{ color: "var(--rs-text)" }}>
                  Bổ sung thông tin & gửi lại
                </h3>
                <div>
                  <label htmlFor="rev-reason" className="mb-1.5 block text-xs font-semibold uppercase" style={{ color: "var(--rs-text-secondary)" }}>
                    Lý do cập nhật
                  </label>
                  <textarea
                    id="rev-reason"
                    required
                    minLength={5}
                    rows={3}
                    value={revReason}
                    onChange={(e) => setRevReason(e.target.value)}
                    className="rs-input w-full rounded-xl p-3 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="rev-count" className="mb-1.5 block text-xs font-semibold uppercase" style={{ color: "var(--rs-text-secondary)" }}>
                    Sĩ số dự kiến
                  </label>
                  <input
                    id="rev-count"
                    type="text"
                    inputMode="numeric"
                    required
                    value={revCount}
                    onChange={(e) => setRevCount(e.target.value)}
                    className="rs-input min-h-11 w-full rounded-xl px-3 py-2 font-mono text-base font-bold"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {FEATURE_OPTIONS.map((opt) => {
                    const checked = revFeatures.includes(opt.code);
                    return (
                      <button
                        key={opt.code}
                        type="button"
                        onClick={() => toggleFeature(opt.code, revFeatures, setRevFeatures)}
                        className="flex min-h-10 items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition-all"
                        style={{
                          backgroundColor: checked ? "var(--rs-primary-soft)" : "var(--rs-surface)",
                          borderColor: checked ? "var(--rs-primary-border)" : "var(--rs-border)",
                          color: checked ? "var(--rs-primary)" : "var(--rs-text-secondary)",
                        }}
                      >
                        {checked && <CheckCircle2 className="h-3.5 w-3.5" />}
                        <span className="truncate">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
                {formError && (
                  <div
                    role="alert"
                    className="rounded-xl border px-3 py-2 text-xs font-medium"
                    style={{
                      backgroundColor: "var(--rs-rose-soft)",
                      borderColor: "var(--rs-rose-border)",
                      color: "var(--rs-rose)",
                    }}
                  >
                    {formError}
                  </div>
                )}
              </form>
            )}

            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--rs-text-muted)" }}>
                Lịch sử xử lý ({detail.events.length} bước)
              </h3>
              <ol className="relative space-y-4 border-l pl-5" style={{ borderColor: "var(--rs-border-strong)" }}>
                {detail.events.map((ev) => (
                  <li key={ev.id} className="relative">
                    <span
                      className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full"
                      style={{
                        backgroundColor:
                          ev.action === "APPROVED"
                            ? "var(--rs-emerald)"
                            : ev.action === "REQUESTED_REVISION" || ev.action === "REJECTED"
                              ? "var(--rs-rose)"
                              : "var(--rs-primary)",
                        boxShadow: "0 0 0 4px var(--rs-surface)",
                      }}
                    />
                    <div
                      className="rounded-xl border p-3"
                      style={{ backgroundColor: "var(--rs-surface-2)", borderColor: "var(--rs-border)" }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold" style={{ color: "var(--rs-text)" }}>
                          {ev.actor_name} • {ACTION_LABELS[ev.action] ?? ev.action}
                        </span>
                        <span className="font-mono text-[11px]" style={{ color: "var(--rs-text-muted)" }}>
                          {formatDateTime(ev.created_at)}
                        </span>
                      </div>
                      {ev.comment && (
                        <p className="mt-1 text-xs" style={{ color: "var(--rs-text-secondary)" }}>
                          {ev.comment}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}
      </SlideOverDrawer>
    </AppShell>
  );
}
