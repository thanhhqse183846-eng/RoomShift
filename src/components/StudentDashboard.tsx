"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, Calendar, Check, MapPin, RefreshCw } from "lucide-react";
import { formatDate, formatDateTime, formatTimeRange } from "@/lib/format";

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
    start_time: string;
    end_time: string;
  }>;
  changeCount?: number;
  mapAsset: {
    svg_or_image_url: string;
    directions_text: string;
  } | null;
  fallbackDetails?: {
    campusName: string;
    campusAddress: string;
    building: string;
    floor: string;
    roomCode: string;
  };
  fallbackLocation: string;
}

export function StudentDashboard() {
  const [sessions, setSessions] = useState<StudentSession[]>([]);
  const [notifications, setNotifications] = useState<StudentNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const detailDialogRef = useRef<HTMLDialogElement>(null);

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

  async function openSessionDetail(sessionId: string) {
    const res = await fetch(`/api/student/sessions/${sessionId}`);
    if (!res.ok) return;
    const data = await res.json();
    setDetail(data.session);
    detailDialogRef.current?.showModal();
  }

  async function handleMarkRead(notifId: string) {
    const res = await fetch(`/api/student/notifications/${notifId}/read`, { method: "PATCH" });
    if (res.ok) {
      await loadData();
    }
  }

  if (loading) {
    return (
      <div role="status" className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-600">
        Đang tải lịch học và thông báo...
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-rose-900">
        <p className="font-semibold">{error}</p>
        <button
          type="button"
          onClick={() => void loadData()}
          className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg bg-rose-700 px-4 py-2 text-sm font-semibold text-white"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Thử lại
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <section aria-labelledby="stu-notif-heading">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="stu-notif-heading" className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <Bell className="h-5 w-5 text-blue-600" aria-hidden="true" />
            Thông báo đổi phòng ({notifications.filter((n) => !n.read_at).length} chưa đọc)
          </h2>
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Làm mới
          </button>
        </div>

        {notifications.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
            Chưa có thông báo đổi phòng nào cho lớp của bạn.
          </div>
        ) : (
          <div className="space-y-2">
            {notifications.map((ntf) => (
              <div
                key={ntf.id}
                className={`flex flex-col justify-between gap-3 rounded-xl border p-4 sm:flex-row sm:items-center ${
                  ntf.read_at ? "border-slate-200 bg-white" : "border-blue-300 bg-blue-50"
                }`}
              >
                <div className="space-y-1">
                  <p className="font-bold text-slate-900">{ntf.title}</p>
                  <p className="text-sm text-slate-700">{ntf.message}</p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void openSessionDetail(ntf.session_id)}
                    className="min-h-10 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    Xem phòng & sơ đồ
                  </button>
                  {!ntf.read_at && (
                    <button
                      type="button"
                      onClick={() => void handleMarkRead(ntf.id)}
                      className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      Đã đọc
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="stu-schedule-heading">
        <h2 id="stu-schedule-heading" className="mb-3 flex items-center gap-2 text-lg font-bold text-slate-900">
          <Calendar className="h-5 w-5 text-blue-600" aria-hidden="true" />
          Lịch học hiện hành
        </h2>

        {sessions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            Chưa có lịch học nào.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {sessions.map((ses) => (
              <article key={ses.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold uppercase text-blue-700">{ses.class_code}</span>
                    <h3 className="font-semibold text-slate-900">{ses.class_name}</h3>
                    <p className="text-xs text-slate-500">GV: {ses.lecturer_name}</p>
                  </div>
                  {ses.change_count > 0 && (
                    <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-900">
                      {ses.change_count > 1 ? `Đã đổi phòng (${ses.change_count} lần)` : "Đã đổi phòng"}
                    </span>
                  )}
                </div>

                <div className="mt-3 rounded-lg bg-slate-900 px-3 py-2.5 text-white">
                  <p className="text-xs uppercase tracking-wide text-slate-300">Phòng học hiện hành</p>
                  <p className="text-lg font-bold">
                    {ses.current_room_code} • {formatTimeRange(ses.start_time, ses.end_time)}
                  </p>
                  <p className="text-xs text-slate-300">
                    Ngày {formatDate(ses.start_time)} • {ses.campus_name} ({ses.building}, {ses.floor})
                  </p>
                </div>

                {ses.change_count > 0 && ses.last_old_room_code && (
                  <p className="mt-2 text-xs font-medium text-amber-800">
                    Thay đổi gần nhất: từ phòng <strong>{ses.last_old_room_code}</strong> →{" "}
                    <strong>{ses.current_room_code}</strong>
                  </p>
                )}

                <button
                  type="button"
                  onClick={() => void openSessionDetail(ses.id)}
                  className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <MapPin className="h-4 w-4 text-blue-600" aria-hidden="true" />
                  Chi tiết & Sơ đồ chỉ đường
                </button>
              </article>
            ))}
          </div>
        )}
      </section>

      <dialog
        ref={detailDialogRef}
        aria-labelledby="stu-detail-title"
        className="m-auto w-[calc(100%-2rem)] max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        {detail && (
          <div className="space-y-4">
            <h1 id="stu-detail-title" className="text-lg font-bold text-slate-900">
              {detail.class_code} — Phòng hiện hành: {detail.current_room_code}
            </h1>
            <p className="text-sm text-slate-600">
              {formatDate(detail.start_time)} • {formatTimeRange(detail.start_time, detail.end_time)} •{" "}
              {detail.campus_name} ({detail.building}, {detail.floor})
            </p>

            {detail.changes.length > 0 && (
              <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950">
                <p className="font-bold">
                  Lịch sử đổi phòng ({detail.changes.length} lần — phòng hiện hành: {detail.current_room_code}):
                </p>
                {detail.changes.map((c, idx) => (
                  <div key={c.id} className="rounded-md bg-white/80 px-2.5 py-1.5 text-xs">
                    <p className="font-semibold text-slate-900">
                      {idx === 0 ? "[Mới nhất] " : ""}
                      Phòng cũ: <span className="line-through text-slate-500">{c.old_room_code}</span> → Phòng mới:{" "}
                      <strong className="text-emerald-800">{c.new_room_code}</strong>
                    </p>
                    <p className="text-slate-600">
                      Thời điểm phê duyệt: <strong>{formatDateTime(c.applied_at)}</strong>
                    </p>
                    <p className="text-slate-600">
                      Áp dụng cho buổi học: <strong>{formatDate(c.start_time)}</strong> •{" "}
                      <strong>{formatTimeRange(c.start_time, c.end_time)}</strong>
                    </p>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <h2 className="text-sm font-bold text-slate-900">Sơ đồ chỉ đường tới phòng {detail.current_room_code}</h2>
              {detail.mapAsset ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={detail.mapAsset.svg_or_image_url}
                    alt={`Sơ đồ ${detail.building} ${detail.floor} đến phòng ${detail.current_room_code}`}
                    className="w-full rounded-lg border border-slate-200 bg-white"
                  />
                  <p className="text-sm text-slate-700">{detail.mapAsset.directions_text}</p>
                </>
              ) : (
                <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
                  <p className="font-semibold">Chưa có sơ đồ chi tiết cho tầng này.</p>
                  {detail.fallbackDetails ? (
                    <ul className="mt-1 space-y-0.5 text-xs">
                      <li>
                        <strong>Cơ sở:</strong> {detail.fallbackDetails.campusName} ({detail.fallbackDetails.campusAddress})
                      </li>
                      <li>
                        <strong>Tòa nhà:</strong> {detail.fallbackDetails.building} • <strong>Tầng:</strong>{" "}
                        {detail.fallbackDetails.floor} • <strong>Phòng:</strong> {detail.fallbackDetails.roomCode}
                      </li>
                    </ul>
                  ) : (
                    <p className="mt-1">Địa chỉ nội bộ: {detail.fallbackLocation}</p>
                  )}
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => detailDialogRef.current?.close()}
                className="min-h-11 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
              >
                Đóng
              </button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
