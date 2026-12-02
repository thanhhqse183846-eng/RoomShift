"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, Calendar, Check, Plus, RefreshCw, FileEdit, Send } from "lucide-react";
import { StatusBadge } from "./StatusBadge";
import { FEATURE_OPTIONS, formatDate, formatDateTime, formatTimeRange } from "@/lib/format";

interface RoleNotification {
  id: string;
  request_id: string | null;
  event_type: string;
  title: string;
  message: string;
  created_at: string;
  read_at: string | null;
}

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
  events: Array<{ id: string; actor_name: string; actor_role: string; action: string; comment: string; created_at: string }>;
  roomChange: { old_room_code: string; new_room_code: string; applied_at: string } | null;
}

export function LecturerDashboard() {
  const [sessions, setSessions] = useState<LecturerSession[]>([]);
  const [requests, setRequests] = useState<LecturerRequest[]>([]);
  const [notifications, setNotifications] = useState<RoleNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedSession, setSelectedSession] = useState<LecturerSession | null>(null);
  const [reason, setReason] = useState("");
  const [studentCount, setStudentCount] = useState("40");
  const [features, setFeatures] = useState<string[]>(["PROJECTOR"]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [detail, setDetail] = useState<RequestDetail | null>(null);
  const [revReason, setRevReason] = useState("");
  const [revCount, setRevCount] = useState("40");
  const [revFeatures, setRevFeatures] = useState<string[]>([]);

  const [sessionFilterMode, setSessionFilterMode] = useState<"ALL" | "DAY" | "WEEK">("ALL");
  const [sessionFilterDate, setSessionFilterDate] = useState("2026-12-02");
  const [requestStatusFilter, setRequestStatusFilter] = useState<"ALL" | "PENDING" | "NEEDS_REVISION" | "APPROVED">("ALL");

  const createDialogRef = useRef<HTMLDialogElement>(null);
  const detailDialogRef = useRef<HTMLDialogElement>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sesRes, reqRes, ntfRes] = await Promise.all([
        fetch("/api/lecturer/sessions"),
        fetch("/api/lecturer/requests"),
        fetch("/api/notifications"),
      ]);
      if (!sesRes.ok || !reqRes.ok) {
        throw new Error("Không thể tải dữ liệu giảng dạy");
      }
      const sesData = await sesRes.json();
      const reqData = await reqRes.json();
      setSessions(sesData.sessions);
      setRequests(reqData.requests);
      if (ntfRes.ok) {
        const ntfData = await ntfRes.json();
        setNotifications(ntfData.notifications ?? []);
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

  function openCreateModal(ses: LecturerSession) {
    setSelectedSession(ses);
    setReason("");
    setStudentCount(String(Math.max(40, ses.capacity)));
    setFeatures(["PROJECTOR"]);
    setFormError(null);
    createDialogRef.current?.showModal();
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
      createDialogRef.current?.close();
      await loadData();
    } catch {
      setFormError("Lỗi kết nối khi gửi yêu cầu");
    } finally {
      setSubmitting(false);
    }
  }

  async function openDetailModal(id: string) {
    setFormError(null);
    const res = await fetch(`/api/lecturer/requests/${id}`);
    if (!res.ok) return;
    const data = await res.json();
    const d: RequestDetail = data.request;
    setDetail(d);
    setRevReason(d.reason);
    setRevCount(String(d.student_count));
    setRevFeatures(d.requiredFeatures);
    detailDialogRef.current?.showModal();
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
      detailDialogRef.current?.close();
      await loadData();
    } catch {
      setFormError("Lỗi kết nối khi gửi lại yêu cầu");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMarkNotificationRead(notifId: string) {
    const res = await fetch(`/api/notifications/${notifId}/read`, { method: "PATCH" });
    if (res.ok) {
      await loadData();
    }
  }

  function toggleFeature(code: string, list: string[], setter: (v: string[]) => void) {
    setter(list.includes(code) ? list.filter((c) => c !== code) : [...list, code]);
  }

  if (loading) {
    return (
      <div role="status" className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-600">
        Đang tải lịch giảng dạy và yêu cầu đổi phòng...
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

  const filteredSessions = sessions.filter((ses) => {
    if (sessionFilterMode === "ALL") return true;
    const sesDate = ses.start_time.slice(0, 10);
    if (sessionFilterMode === "DAY") return sesDate === sessionFilterDate;
    // WEEK: same ISO week (Mon-Sun) as sessionFilterDate
    const target = new Date(`${sessionFilterDate}T00:00:00`);
    const day = target.getDay();
    const diffToMon = (day === 0 ? -6 : 1) - day;
    const monday = new Date(target);
    monday.setDate(target.getDate() + diffToMon);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    const d = new Date(`${sesDate}T00:00:00`);
    return d >= monday && d <= sunday;
  });

  const filteredRequests = requests.filter((req) =>
    requestStatusFilter === "ALL" ? true : req.status === requestStatusFilter
  );

  return (
    <div className="space-y-8">
      <section aria-labelledby="lec-notif-heading">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="lec-notif-heading" className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <Bell className="h-5 w-5 text-blue-600" aria-hidden="true" />
            Thông báo của giảng viên ({notifications.filter((n) => !n.read_at).length} chưa đọc)
          </h2>
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Làm mới
          </button>
        </div>

        {notifications.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-5 text-center text-sm text-slate-500">
            Chưa có thông báo xử lý yêu cầu nào.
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
                <div className="space-y-0.5">
                  <p className="font-bold text-slate-900">{ntf.title}</p>
                  <p className="text-sm text-slate-700">{ntf.message}</p>
                  <p className="text-xs text-slate-500">{formatDateTime(ntf.created_at)}</p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {ntf.request_id && (
                    <button
                      type="button"
                      onClick={() => void openDetailModal(ntf.request_id!)}
                      className="min-h-10 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      Xem yêu cầu
                    </button>
                  )}
                  {!ntf.read_at && (
                    <button
                      type="button"
                      onClick={() => void handleMarkNotificationRead(ntf.id)}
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

      <section aria-labelledby="lec-sessions-heading">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id="lec-sessions-heading" className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <Calendar className="h-5 w-5 text-blue-600" aria-hidden="true" />
            Lịch giảng dạy được phân công
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Lọc lịch theo"
              value={sessionFilterMode}
              onChange={(e) => setSessionFilterMode(e.target.value as "ALL" | "DAY" | "WEEK")}
              className="min-h-10 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="ALL">Tất cả buổi</option>
              <option value="DAY">Theo ngày</option>
              <option value="WEEK">Theo tuần</option>
            </select>
            {sessionFilterMode !== "ALL" && (
              <input
                type="date"
                aria-label="Chọn ngày lọc"
                value={sessionFilterDate}
                onChange={(e) => setSessionFilterDate(e.target.value)}
                className="min-h-10 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
              />
            )}
            <button
              type="button"
              onClick={() => void loadData()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Làm mới
            </button>
          </div>
        </div>

        {filteredSessions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            Chưa có buổi học nào phù hợp với bộ lọc.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredSessions.map((ses) => (
              <article key={ses.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wide text-blue-700">{ses.class_code}</span>
                    <h3 className="font-semibold text-slate-900">{ses.class_name}</h3>
                  </div>
                  <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-800">
                    Phòng {ses.room_code} ({ses.capacity} chỗ)
                  </span>
                </div>
                <p className="mt-2 text-sm text-slate-600">
                  {formatDate(ses.start_time)} • {formatTimeRange(ses.start_time, ses.end_time)}
                </p>
                <p className="text-xs text-slate-500">
                  {ses.campus_name} — {ses.building}, {ses.floor}
                </p>
                <div className="mt-4">
                  {ses.open_request_id ? (
                    <button
                      type="button"
                      onClick={() => void openDetailModal(ses.open_request_id!)}
                      className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900 hover:bg-amber-100"
                    >
                      <FileEdit className="h-4 w-4" aria-hidden="true" />
                      Đang có yêu cầu ({ses.open_request_status}) — Xem chi tiết
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openCreateModal(ses)}
                      className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      Gửi yêu cầu đổi phòng
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="lec-requests-heading">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id="lec-requests-heading" className="text-lg font-bold text-slate-900">
            Danh sách yêu cầu đã gửi
          </h2>
          <select
            aria-label="Lọc trạng thái yêu cầu"
            value={requestStatusFilter}
            onChange={(e) =>
              setRequestStatusFilter(e.target.value as "ALL" | "PENDING" | "NEEDS_REVISION" | "APPROVED")
            }
            className="min-h-10 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
          >
            <option value="ALL">Tất cả trạng thái</option>
            <option value="PENDING">Chờ xử lý (PENDING)</option>
            <option value="NEEDS_REVISION">Cần bổ sung (NEEDS_REVISION)</option>
            <option value="APPROVED">Đã duyệt (APPROVED)</option>
          </select>
        </div>
        {filteredRequests.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            Không có yêu cầu đổi phòng nào phù hợp.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredRequests.map((req) => (
              <div
                key={req.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-900">{req.class_code}</span>
                    <StatusBadge status={req.status} />
                  </div>
                  <p className="text-sm text-slate-700">{req.reason}</p>
                  <p className="text-xs text-slate-500">
                    {formatDate(req.start_time)} • {formatTimeRange(req.start_time, req.end_time)} • Phòng hiện hành:{" "}
                    <strong>{req.current_room_code}</strong> • Sĩ số: {req.student_count}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void openDetailModal(req.id)}
                  className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                >
                  Chi tiết / Bổ sung
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <dialog
        ref={createDialogRef}
        aria-labelledby="create-req-title"
        className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <h1 id="create-req-title" className="text-lg font-bold text-slate-900">
          Tạo yêu cầu đổi phòng
        </h1>
        {selectedSession && (
          <p className="mt-1 text-sm text-slate-600">
            {selectedSession.class_code} • {formatDate(selectedSession.start_time)} (
            {formatTimeRange(selectedSession.start_time, selectedSession.end_time)}) • Phòng hiện tại:{" "}
            <strong>{selectedSession.room_code}</strong>
          </p>
        )}

        <form onSubmit={handleCreateSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="req-reason" className="mb-1 block text-sm font-medium text-slate-700">
              Lý do đổi phòng <span aria-hidden="true" className="text-rose-600">*</span>
            </label>
            <textarea
              id="req-reason"
              required
              minLength={5}
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ví dụ: Lớp tăng sĩ số lên 40 sinh viên, phòng hiện tại chỉ có 35 chỗ"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="req-count" className="mb-1 block text-sm font-medium text-slate-700">
              Sĩ số dự kiến <span aria-hidden="true" className="text-rose-600">*</span>
            </label>
            <input
              id="req-count"
              type="text"
              inputMode="numeric"
              required
              value={studentCount}
              onChange={(e) => setStudentCount(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-base text-slate-900"
            />
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-slate-700">Nhu cầu thiết bị bắt buộc</legend>
            <div className="flex flex-wrap gap-3">
              {FEATURE_OPTIONS.map((opt) => (
                <label key={opt.code} className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-sm text-slate-800">
                  <input
                    type="checkbox"
                    checked={features.includes(opt.code)}
                    onChange={() => toggleFeature(opt.code, features, setFeatures)}
                    className="h-4 w-4 accent-blue-600"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {formError && (
            <div role="alert" aria-live="polite" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
              {formError}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => createDialogRef.current?.close()}
              className="min-h-11 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              {submitting ? "Đang gửi..." : "Gửi yêu cầu"}
            </button>
          </div>
        </form>
      </dialog>

      <dialog
        ref={detailDialogRef}
        aria-labelledby="detail-req-title"
        className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        {detail && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <h1 id="detail-req-title" className="text-lg font-bold text-slate-900">
                Chi tiết yêu cầu — {detail.class_code}
              </h1>
              <StatusBadge status={detail.status} />
            </div>

            {detail.roomChange && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
                Đã đổi phòng từ <strong>{detail.roomChange.old_room_code}</strong> sang{" "}
                <strong>{detail.roomChange.new_room_code}</strong>.
              </div>
            )}

            <div className="space-y-2 rounded-lg bg-slate-50 p-3">
              <h2 className="text-xs font-bold uppercase text-slate-500">Lịch sử xử lý</h2>
              {detail.events.map((ev) => (
                <div key={ev.id} className="text-xs text-slate-700">
                  <span className="font-semibold">{ev.actor_name}</span> ({ev.action}): {ev.comment}
                </div>
              ))}
            </div>

            {detail.status === "NEEDS_REVISION" ? (
              <form onSubmit={handleResubmit} className="space-y-3 border-t border-slate-200 pt-3">
                <h2 className="text-sm font-bold text-rose-800">Bổ sung thông tin & gửi lại</h2>
                <div>
                  <label htmlFor="rev-reason" className="mb-1 block text-sm font-medium text-slate-700">
                    Lý do cập nhật
                  </label>
                  <textarea
                    id="rev-reason"
                    required
                    rows={3}
                    value={revReason}
                    onChange={(e) => setRevReason(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base"
                  />
                </div>
                <div>
                  <label htmlFor="rev-count" className="mb-1 block text-sm font-medium text-slate-700">
                    Sĩ số
                  </label>
                  <input
                    id="rev-count"
                    type="text"
                    inputMode="numeric"
                    required
                    value={revCount}
                    onChange={(e) => setRevCount(e.target.value)}
                    className="min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-base"
                  />
                </div>
                <div className="flex flex-wrap gap-3">
                  {FEATURE_OPTIONS.map((opt) => (
                    <label key={opt.code} className="inline-flex min-h-10 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={revFeatures.includes(opt.code)}
                        onChange={() => toggleFeature(opt.code, revFeatures, setRevFeatures)}
                        className="h-4 w-4 accent-blue-600"
                      />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>
                {formError && (
                  <div role="alert" className="rounded-lg bg-rose-50 p-2 text-sm text-rose-800">
                    {formError}
                  </div>
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => detailDialogRef.current?.close()}
                    className="min-h-11 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold"
                  >
                    Đóng
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="min-h-11 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white"
                  >
                    {submitting ? "Đang gửi..." : "Gửi lại yêu cầu"}
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => detailDialogRef.current?.close()}
                  className="min-h-11 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold"
                >
                  Đóng
                </button>
              </div>
            )}
          </div>
        )}
      </dialog>
    </div>
  );
}
