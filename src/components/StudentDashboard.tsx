"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Bell,
  Building2,
  Calendar,
  Check,
  CheckCheck,
  Clock,
  Compass,
  MapPin,
  RefreshCw,
  RotateCcw,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { AppShell, type NavItem } from "./AppShell";
import type { AuthUser } from "./LoginView";
import { SlideOverDrawer } from "./SlideOverDrawer";
import { formatDate, formatTimeRange } from "@/lib/format";

interface StudentSession {
  id: string;
  start_time: string;
  end_time: string;
  class_code: string;
  class_name: string;
  lecturer_name: string;
  current_room_code: string;
  building: string;
  floor: string;
  campus_name: string;
  change_count: number;
  last_old_room_code: string | null;
}

interface StudentNotification {
  id: string;
  session_id: string;
  old_room_code?: string;
  new_room_code?: string;
  title: string;
  message: string;
  created_at: string;
  read_at: string | null;
}

interface SessionDetail extends StudentSession {
  campus_address: string;
  changes: Array<{
    id: string;
    old_room_code: string;
    new_room_code: string;
    applied_at: string;
  }>;
  mapAsset: {
    svg_or_image_url: string;
    directions_text: string;
  } | null;
  fallbackLocation: string;
}

export function StudentDashboard({
  user,
  onLogout,
}: {
  user: AuthUser;
  onLogout: () => void;
}) {
  const [activeNav, setActiveNav] = useState("schedule");
  const [sessions, setSessions] = useState<StudentSession[]>([]);
  const [notifications, setNotifications] = useState<StudentNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [mapZoom, setMapZoom] = useState(1);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sesRes, ntfRes] = await Promise.all([
        fetch("/api/student/sessions"),
        fetch("/api/student/notifications"),
      ]);
      if (!sesRes.ok || !ntfRes.ok) throw new Error("Không thể tải lịch học và thông báo");
      const sesData = await sesRes.json();
      const ntfData = await ntfRes.json();
      setSessions(sesData.sessions);
      setNotifications(ntfData.notifications);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đã xảy ra lỗi");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read_at).length,
    [notifications]
  );

  const spotlightSession = useMemo(() => {
    const changed = sessions.find((s) => s.change_count > 0);
    return changed ?? sessions[0] ?? null;
  }, [sessions]);

  const navItems: NavItem[] = [
    { id: "schedule", label: "Lịch học hiện hành", icon: Calendar },
    { id: "notifications", label: "Thông báo đổi phòng", icon: Bell, badge: unreadCount },
  ];

  async function openSessionDetail(sessionId: string) {
    setDetailLoading(true);
    setMapZoom(1);
    try {
      const res = await fetch(`/api/student/sessions/${sessionId}`);
      if (!res.ok) return;
      const data = await res.json();
      setDetail(data.session);
    } finally {
      setDetailLoading(false);
    }
  }

  async function handleMarkRead(notifId: string) {
    const res = await fetch(`/api/student/notifications/${notifId}/read`, { method: "PATCH" });
    if (res.ok) {
      await loadData();
    }
  }

  async function handleMarkAllRead() {
    const unread = notifications.filter((n) => !n.read_at);
    if (unread.length === 0) return;
    setMarkingAll(true);
    try {
      await Promise.all(
        unread.map((n) => fetch(`/api/student/notifications/${n.id}/read`, { method: "PATCH" }))
      );
      await loadData();
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <AppShell
      user={user}
      navItems={navItems}
      activeNav={activeNav}
      onSelectNav={setActiveNav}
      pageTitle="Cổng Sinh viên — Lịch học & Đổi phòng"
      pageSubtitle={`${user.name} • Phòng học hiện hành & sơ đồ chỉ đường`}
      onRefresh={() => void loadData()}
      refreshing={loading}
      onLogout={onLogout}
    >
      <div className="space-y-6">
        {loading ? (
          <div role="status" className="space-y-4">
            <div className="rs-skeleton h-40 w-full rounded-3xl" />
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rs-skeleton h-48 rounded-2xl" />
              <div className="rs-skeleton h-48 rounded-2xl" />
            </div>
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
        ) : activeNav === "schedule" ? (
          <>
            {/* Hero Spotlight Card */}
            {spotlightSession && (
              <section
                aria-label="Buổi học nổi bật"
                className="rs-card relative overflow-hidden rounded-3xl p-5 sm:p-7"
                style={{
                  borderColor:
                    spotlightSession.change_count > 0
                      ? "var(--rs-emerald-border)"
                      : "var(--rs-primary-border)",
                }}
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full opacity-20 blur-3xl"
                  style={{
                    background:
                      spotlightSession.change_count > 0
                        ? "radial-gradient(circle, var(--rs-emerald), transparent 70%)"
                        : "radial-gradient(circle, var(--rs-primary), transparent 70%)",
                  }}
                />

                <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {spotlightSession.change_count > 0 ? (
                        <span
                          className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-wide"
                          style={{
                            backgroundColor: "var(--rs-emerald-soft)",
                            borderColor: "var(--rs-emerald-border)",
                            color: "var(--rs-emerald)",
                          }}
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          Đã đổi phòng mới
                        </span>
                      ) : (
                        <span
                          className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-wide"
                          style={{
                            backgroundColor: "var(--rs-primary-soft)",
                            borderColor: "var(--rs-primary-border)",
                            color: "var(--rs-primary)",
                          }}
                        >
                          Buổi học tiếp theo
                        </span>
                      )}
                      <span className="font-mono text-xs font-bold" style={{ color: "var(--rs-text-muted)" }}>
                        {spotlightSession.class_code}
                      </span>
                    </div>

                    <h2 className="text-xl font-extrabold sm:text-2xl" style={{ color: "var(--rs-text)" }}>
                      {spotlightSession.class_name}
                    </h2>

                    <div
                      className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm"
                      style={{ color: "var(--rs-text-secondary)" }}
                    >
                      <span className="inline-flex items-center gap-1.5 font-mono">
                        <Clock className="h-4 w-4" style={{ color: "var(--rs-cyan)" }} />
                        {formatDate(spotlightSession.start_time)} •{" "}
                        {formatTimeRange(spotlightSession.start_time, spotlightSession.end_time)}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Building2 className="h-4 w-4" style={{ color: "var(--rs-text-muted)" }} />
                        {spotlightSession.campus_name} ({spotlightSession.building}, {spotlightSession.floor})
                      </span>
                    </div>
                  </div>

                  {/* Prominent Room Transition Display */}
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <div
                      className="flex items-center justify-center gap-3 rounded-2xl border px-5 py-3.5"
                      style={{
                        backgroundColor: "var(--rs-surface-2)",
                        borderColor: "var(--rs-border-strong)",
                      }}
                    >
                      {spotlightSession.change_count > 0 && spotlightSession.last_old_room_code && (
                        <>
                          <div className="text-center">
                            <p className="text-[10px] font-bold uppercase" style={{ color: "var(--rs-text-muted)" }}>
                              Phòng cũ
                            </p>
                            <p
                              className="font-mono text-base font-bold line-through"
                              style={{ color: "var(--rs-rose)" }}
                            >
                              {spotlightSession.last_old_room_code}
                            </p>
                          </div>
                          <ArrowRight className="h-5 w-5 shrink-0" style={{ color: "var(--rs-cyan)" }} />
                        </>
                      )}
                      <div className="text-center">
                        <p className="text-[10px] font-bold uppercase" style={{ color: "var(--rs-emerald)" }}>
                          Phòng hiện hành
                        </p>
                        <p className="font-mono text-2xl font-black tracking-tight" style={{ color: "var(--rs-text)" }}>
                          {spotlightSession.current_room_code}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void openSessionDetail(spotlightSession.id)}
                      className="group inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl px-5 py-3 text-sm font-semibold text-white transition-all hover:brightness-110"
                      style={{
                        backgroundColor: "var(--rs-primary)",
                        boxShadow: "var(--rs-primary-glow)",
                      }}
                    >
                      <Compass className="h-4 w-4" />
                      <span>Mở sơ đồ chỉ đường</span>
                      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* 2-Column Bento: Schedule + Notifications */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Left: Active Schedule */}
              <section aria-labelledby="stu-schedule-heading" className="space-y-4 lg:col-span-7">
                <div className="flex items-center justify-between">
                  <h2
                    id="stu-schedule-heading"
                    className="flex items-center gap-2 text-base font-bold"
                    style={{ color: "var(--rs-text)" }}
                  >
                    <Calendar className="h-4 w-4" style={{ color: "var(--rs-primary)" }} />
                    <span>Lịch học hiện hành ({sessions.length})</span>
                  </h2>
                </div>

                {sessions.length === 0 ? (
                  <div
                    className="rs-card rounded-2xl border-dashed p-10 text-center text-sm"
                    style={{ color: "var(--rs-text-muted)" }}
                  >
                    Chưa có lịch học nào.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {sessions.map((ses) => (
                      <article
                        key={ses.id}
                        className="rs-card rs-card-interactive rounded-2xl p-5"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className="rounded-md px-2 py-0.5 font-mono text-xs font-bold"
                                style={{
                                  backgroundColor: "var(--rs-primary-soft)",
                                  color: "var(--rs-primary)",
                                }}
                              >
                                {ses.class_code}
                              </span>
                              {ses.change_count > 0 && (
                                <span
                                  className="rounded-full border px-2.5 py-0.5 text-[11px] font-bold"
                                  style={{
                                    backgroundColor: "var(--rs-emerald-soft)",
                                    borderColor: "var(--rs-emerald-border)",
                                    color: "var(--rs-emerald)",
                                  }}
                                >
                                  Đã đổi phòng
                                </span>
                              )}
                            </div>
                            <h3 className="mt-1.5 text-base font-bold" style={{ color: "var(--rs-text)" }}>
                              {ses.class_name}
                            </h3>
                            <p className="text-xs" style={{ color: "var(--rs-text-muted)" }}>
                              GV: {ses.lecturer_name}
                            </p>
                          </div>

                          <div
                            className="shrink-0 rounded-xl border px-3.5 py-2 text-right"
                            style={{
                              backgroundColor:
                                ses.change_count > 0
                                  ? "var(--rs-emerald-soft)"
                                  : "var(--rs-surface-2)",
                              borderColor:
                                ses.change_count > 0
                                  ? "var(--rs-emerald-border)"
                                  : "var(--rs-border)",
                            }}
                          >
                            <p className="text-[10px] font-bold uppercase" style={{ color: "var(--rs-text-muted)" }}>
                              Phòng hiện tại
                            </p>
                            <p
                              className="font-mono text-lg font-extrabold"
                              style={{
                                color:
                                  ses.change_count > 0 ? "var(--rs-emerald)" : "var(--rs-text)",
                              }}
                            >
                              {ses.current_room_code}
                            </p>
                          </div>
                        </div>

                        <div
                          className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs"
                          style={{ color: "var(--rs-text-secondary)" }}
                        >
                          <span>
                            {formatDate(ses.start_time)} • {formatTimeRange(ses.start_time, ses.end_time)}
                          </span>
                          <span>
                            {ses.campus_name} ({ses.building}, {ses.floor})
                          </span>
                        </div>

                        {ses.change_count > 0 && ses.last_old_room_code && (
                          <div
                            className="mt-3 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold"
                            style={{
                              backgroundColor: "var(--rs-amber-soft)",
                              borderColor: "var(--rs-amber-border)",
                              color: "var(--rs-amber)",
                            }}
                          >
                            <span>
                              Thay đổi gần nhất: <strong className="font-mono">{ses.last_old_room_code}</strong> →{" "}
                              <strong className="font-mono">{ses.current_room_code}</strong>
                            </span>
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => void openSessionDetail(ses.id)}
                          className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-all hover:opacity-90"
                          style={{
                            backgroundColor: "var(--rs-surface-2)",
                            borderColor: "var(--rs-border)",
                            color: "var(--rs-text)",
                          }}
                        >
                          <MapPin className="h-4 w-4" style={{ color: "var(--rs-primary)" }} />
                          <span>Chi tiết & Sơ đồ chỉ đường</span>
                        </button>
                      </article>
                    ))}
                  </div>
                )}
              </section>

              {/* Right: Realtime Notification Center */}
              <section aria-labelledby="stu-notif-heading" className="space-y-4 lg:col-span-5">
                <div className="flex items-center justify-between gap-2">
                  <h2
                    id="stu-notif-heading"
                    className="flex items-center gap-2 text-base font-bold"
                    style={{ color: "var(--rs-text)" }}
                  >
                    <Bell className="h-4 w-4" style={{ color: "var(--rs-primary)" }} />
                    <span>Thông báo ({unreadCount} chưa đọc)</span>
                  </h2>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      disabled={markingAll}
                      onClick={() => void handleMarkAllRead()}
                      className="inline-flex items-center gap-1 text-xs font-semibold hover:underline disabled:opacity-60"
                      style={{ color: "var(--rs-primary)" }}
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                      <span>Đọc tất cả</span>
                    </button>
                  )}
                </div>

                {notifications.length === 0 ? (
                  <div
                    className="rs-card rounded-2xl border-dashed p-8 text-center text-sm"
                    style={{ color: "var(--rs-text-muted)" }}
                  >
                    Chưa có thông báo đổi phòng nào cho lớp của bạn.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {notifications.map((ntf) => {
                      const isUnread = !ntf.read_at;
                      return (
                        <div
                          key={ntf.id}
                          className="rs-card rounded-2xl p-4"
                          style={{
                            borderColor: isUnread ? "var(--rs-primary-border)" : "var(--rs-border)",
                            backgroundColor: isUnread ? "var(--rs-primary-soft)" : "var(--rs-surface)",
                          }}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-bold" style={{ color: "var(--rs-text)" }}>
                              {isUnread && (
                                <span
                                  className="mr-2 inline-block h-2 w-2 rounded-full align-middle"
                                  style={{ backgroundColor: "var(--rs-primary)" }}
                                />
                              )}
                              {ntf.title}
                            </p>
                          </div>
                          <p className="mt-1 text-xs leading-relaxed" style={{ color: "var(--rs-text-secondary)" }}>
                            {ntf.message}
                          </p>
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void openSessionDetail(ntf.session_id)}
                              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-white transition-all hover:brightness-110"
                              style={{ backgroundColor: "var(--rs-primary)" }}
                            >
                              <Compass className="h-3.5 w-3.5" />
                              <span>Xem phòng & sơ đồ</span>
                            </button>
                            {isUnread && (
                              <button
                                type="button"
                                onClick={() => void handleMarkRead(ntf.id)}
                                className="inline-flex min-h-9 items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold"
                                style={{
                                  backgroundColor: "var(--rs-surface)",
                                  borderColor: "var(--rs-border)",
                                  color: "var(--rs-text-secondary)",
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
            </div>
          </>
        ) : (
          /* Dedicated Full-Screen Notifications View */
          <section aria-labelledby="stu-all-notifs" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 id="stu-all-notifs" className="text-lg font-bold" style={{ color: "var(--rs-text)" }}>
                  Trung tâm Thông báo đổi phòng ({unreadCount} chưa đọc)
                </h2>
                <p className="text-xs" style={{ color: "var(--rs-text-muted)" }}>
                  Thông báo gửi riêng cho lớp bạn đã đăng ký — bấm vào để mở sơ đồ phòng hiện hành
                </p>
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  disabled={markingAll}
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
              <div
                className="rs-card rounded-2xl border-dashed p-10 text-center text-sm"
                style={{ color: "var(--rs-text-muted)" }}
              >
                Chưa có thông báo đổi phòng nào cho lớp của bạn.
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
                          {ntf.created_at.slice(0, 16).replace("T", " ")} •{" "}
                          {isUnread ? "Chưa đọc" : "Đã đọc"}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void openSessionDetail(ntf.session_id)}
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white"
                          style={{ backgroundColor: "var(--rs-primary)" }}
                        >
                          <Compass className="h-3.5 w-3.5" />
                          <span>Xem phòng & sơ đồ</span>
                        </button>
                        {isUnread && (
                          <button
                            type="button"
                            onClick={() => void handleMarkRead(ntf.id)}
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold"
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

      {/* Wayfinding Map & Session Detail Slide-Over Drawer */}
      <SlideOverDrawer
        open={Boolean(detail) || detailLoading}
        onClose={() => setDetail(null)}
        title={detail ? `${detail.class_code} — Phòng ${detail.current_room_code}` : "Đang tải sơ đồ..."}
        subtitle={
          detail
            ? `${formatDate(detail.start_time)} • ${formatTimeRange(detail.start_time, detail.end_time)} • ${detail.campus_name}`
            : undefined
        }
        badge={
          detail &&
          detail.changes.length > 0 && (
            <span
              className="rounded-full border px-2.5 py-0.5 text-xs font-bold"
              style={{
                backgroundColor: "var(--rs-emerald-soft)",
                borderColor: "var(--rs-emerald-border)",
                color: "var(--rs-emerald)",
              }}
            >
              Đã cập nhật phòng mới
            </span>
          )
        }
        size="lg"
        footer={
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setDetail(null)}
              className="min-h-11 rounded-xl border px-5 py-2 text-sm font-semibold"
              style={{
                backgroundColor: "var(--rs-surface-2)",
                borderColor: "var(--rs-border)",
                color: "var(--rs-text)",
              }}
            >
              Đóng
            </button>
          </div>
        }
      >
        {detailLoading || !detail ? (
          <div className="space-y-4">
            <div className="rs-skeleton h-56 w-full rounded-2xl" />
            <div className="rs-skeleton h-24 w-full rounded-2xl" />
          </div>
        ) : (
          <div className="space-y-5">
            {/* Target Room Highlight Card */}
            <div
              className="rounded-2xl border p-4"
              style={{
                backgroundColor: "var(--rs-surface-2)",
                borderColor: "var(--rs-border-strong)",
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--rs-emerald)" }}>
                    Đích chỉ đường (Phòng hiện hành)
                  </p>
                  <p className="mt-1 font-mono text-2xl font-black" style={{ color: "var(--rs-text)" }}>
                    {detail.current_room_code}
                  </p>
                  <p className="text-xs" style={{ color: "var(--rs-text-secondary)" }}>
                    {detail.campus_name} — {detail.building}, {detail.floor}
                  </p>
                </div>
                <div className="text-right text-xs" style={{ color: "var(--rs-text-muted)" }}>
                  <p className="font-semibold" style={{ color: "var(--rs-text)" }}>
                    {detail.class_name}
                  </p>
                  <p>GV: {detail.lecturer_name}</p>
                </div>
              </div>
            </div>

            {/* Interactive Floor Plan Viewer or Fallback */}
            <div
              className="rounded-2xl border p-4 space-y-3"
              style={{
                backgroundColor: "var(--rs-surface-2)",
                borderColor: "var(--rs-border)",
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-bold" style={{ color: "var(--rs-text)" }}>
                  <Compass className="h-4 w-4" style={{ color: "var(--rs-cyan)" }} />
                  <span>Sơ đồ chỉ đường tới phòng {detail.current_room_code}</span>
                </h3>
                {detail.mapAsset && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setMapZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
                      aria-label="Thu nhỏ sơ đồ"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border"
                      style={{
                        backgroundColor: "var(--rs-surface)",
                        borderColor: "var(--rs-border)",
                        color: "var(--rs-text)",
                      }}
                    >
                      <ZoomOut className="h-3.5 w-3.5" />
                    </button>
                    <span className="min-w-11 text-center font-mono text-[11px]" style={{ color: "var(--rs-text-muted)" }}>
                      {Math.round(mapZoom * 100)}%
                    </span>
                    <button
                      type="button"
                      onClick={() => setMapZoom((z) => Math.min(2, Number((z + 0.25).toFixed(2))))}
                      aria-label="Phóng to sơ đồ"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border"
                      style={{
                        backgroundColor: "var(--rs-surface)",
                        borderColor: "var(--rs-border)",
                        color: "var(--rs-text)",
                      }}
                    >
                      <ZoomIn className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setMapZoom(1)}
                      aria-label="Đặt lại tỉ lệ"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border"
                      style={{
                        backgroundColor: "var(--rs-surface)",
                        borderColor: "var(--rs-border)",
                        color: "var(--rs-text)",
                      }}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {detail.mapAsset ? (
                <>
                  <div
                    className="overflow-auto rounded-xl border bg-white p-2"
                    style={{ borderColor: "var(--rs-border)" }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={detail.mapAsset.svg_or_image_url}
                      alt={`Sơ đồ ${detail.building} ${detail.floor} đến phòng ${detail.current_room_code}`}
                      style={{
                        transform: `scale(${mapZoom})`,
                        transformOrigin: "top left",
                        transition: "transform 200ms cubic-bezier(0.16, 1, 0.3, 1)",
                      }}
                      className="w-full rounded-lg"
                    />
                  </div>
                  <div
                    className="rounded-xl border p-3.5 text-sm leading-relaxed"
                    style={{
                      backgroundColor: "var(--rs-surface)",
                      borderColor: "var(--rs-border)",
                      color: "var(--rs-text)",
                    }}
                  >
                    <p className="mb-1 text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--rs-cyan)" }}>
                      Hướng dẫn di chuyển
                    </p>
                    <p>{detail.mapAsset.directions_text}</p>
                  </div>
                </>
              ) : (
                <div
                  className="rounded-xl border p-4 text-sm"
                  style={{
                    backgroundColor: "var(--rs-amber-soft)",
                    borderColor: "var(--rs-amber-border)",
                    color: "var(--rs-amber)",
                  }}
                >
                  <p className="font-bold">Chưa có bản đồ chi tiết cho tầng này.</p>
                  <p className="mt-1.5 text-xs" style={{ color: "var(--rs-text)" }}>
                    Địa chỉ nội bộ: <strong>{detail.fallbackLocation}</strong>
                  </p>
                </div>
              )}
            </div>

            {/* Room Change History */}
            {detail.changes.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--rs-text-muted)" }}>
                  Lịch sử thay đổi phòng ({detail.changes.length})
                </h3>
                <div className="space-y-2">
                  {detail.changes.map((c) => (
                    <div
                      key={c.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs"
                      style={{
                        backgroundColor: "var(--rs-emerald-soft)",
                        borderColor: "var(--rs-emerald-border)",
                      }}
                    >
                      <span className="font-mono font-bold" style={{ color: "var(--rs-text)" }}>
                        {c.old_room_code} → <span style={{ color: "var(--rs-emerald)" }}>{c.new_room_code}</span>
                      </span>
                      <span className="font-mono text-[11px]" style={{ color: "var(--rs-text-secondary)" }}>
                        Áp dụng lúc {c.applied_at.slice(0, 16).replace("T", " ")}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </SlideOverDrawer>
    </AppShell>
  );
}
