"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, Check, CheckCircle2, Filter, RefreshCw, Search, MessageSquareWarning, XCircle } from "lucide-react";
import { StatusBadge } from "./StatusBadge";
import { formatDate, formatDateTime, formatTimeRange } from "@/lib/format";

interface RoleNotification {
  id: string;
  request_id: string | null;
  event_type: string;
  title: string;
  message: string;
  created_at: string;
  read_at: string | null;
}

interface Campus {
  id: string;
  name: string;
}

interface CoordRequest {
  id: string;
  class_code: string;
  class_name: string;
  start_time: string;
  end_time: string;
  current_room_code: string;
  campus_id: string;
  campus_name: string;
  requester_name: string;
  reason: string;
  student_count: number;
  required_features_json: string;
  status: string;
}

interface EligibleRoom {
  id: string;
  code: string;
  building: string;
  floor: string;
  capacity: number;
  campus_name: string;
  features: Array<{ feature_code: string; feature_label: string }>;
}

export function CoordinatorDashboard() {
  const [requests, setRequests] = useState<CoordRequest[]>([]);
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [notifications, setNotifications] = useState<RoleNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [filterDate, setFilterDate] = useState("");
  const [filterCampus, setFilterCampus] = useState("");
  const [filterStatus, setFilterStatus] = useState("");

  const [activeReq, setActiveReq] = useState<CoordRequest | null>(null);
  const [eligibleRooms, setEligibleRooms] = useState<EligibleRoom[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [selectedRoom, setSelectedRoom] = useState<EligibleRoom | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [revisionComment, setRevisionComment] = useState("");
  const [showRevisionForm, setShowRevisionForm] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [showRejectForm, setShowRejectForm] = useState(false);

  const detailDialogRef = useRef<HTMLDialogElement>(null);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (filterDate) params.set("date", filterDate);
      if (filterCampus) params.set("campusId", filterCampus);
      if (filterStatus) params.set("status", filterStatus);

      const [reqRes, cmpRes, ntfRes] = await Promise.all([
        fetch(`/api/coordinator/requests?${params.toString()}`),
        fetch("/api/campuses"),
        fetch("/api/notifications"),
      ]);
      if (!reqRes.ok || !cmpRes.ok) throw new Error("Không thể tải danh sách yêu cầu");
      const reqData = await reqRes.json();
      const cmpData = await cmpRes.json();
      setRequests(reqData.requests);
      setCampuses(cmpData.campuses);
      if (ntfRes.ok) {
        const ntfData = await ntfRes.json();
        setNotifications(ntfData.notifications ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đã xảy ra lỗi");
    } finally {
      setLoading(false);
    }
  }, [filterDate, filterCampus, filterStatus]);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  async function searchRooms(requestId: string) {
    setRoomsLoading(true);
    setActionError(null);
    setSelectedRoom(null);
    try {
      const res = await fetch(`/api/coordinator/requests/${requestId}/rooms`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Không thể tra cứu phòng trống");
      setEligibleRooms(data.rooms);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Lỗi tra cứu phòng");
    } finally {
      setRoomsLoading(false);
    }
  }

  async function openDetail(req: CoordRequest) {
    setActiveReq(req);
    setSelectedRoom(null);
    setActionError(null);
    setShowRevisionForm(false);
    setRevisionComment("");
    setShowRejectForm(false);
    setRejectReason("");
    detailDialogRef.current?.showModal();
    if (req.status === "PENDING") {
      await searchRooms(req.id);
    } else {
      setEligibleRooms([]);
    }
  }

  async function handleApprove() {
    if (!activeReq || !selectedRoom) return;
    setSubmitting(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/coordinator/requests/${activeReq.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetRoomId: selectedRoom.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.error ?? "Duyệt đổi phòng thất bại");
        await searchRooms(activeReq.id);
        return;
      }
      detailDialogRef.current?.close();
      await loadRequests();
    } catch {
      setActionError("Lỗi kết nối khi duyệt đổi phòng");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRequestRevision(e: React.FormEvent) {
    e.preventDefault();
    if (!activeReq) return;
    setSubmitting(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/coordinator/requests/${activeReq.id}/revision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ comment: revisionComment }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.error ?? "Không thể gửi yêu cầu bổ sung");
        return;
      }
      detailDialogRef.current?.close();
      await loadRequests();
    } catch {
      setActionError("Lỗi kết nối khi gửi phản hồi");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReject(e: React.FormEvent) {
    e.preventDefault();
    if (!activeReq) return;
    setSubmitting(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/coordinator/requests/${activeReq.id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: rejectReason }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.error ?? "Không thể từ chối yêu cầu");
        return;
      }
      detailDialogRef.current?.close();
      await loadRequests();
    } catch {
      setActionError("Lỗi kết nối khi từ chối yêu cầu");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMarkNotificationRead(notifId: string) {
    const res = await fetch(`/api/notifications/${notifId}/read`, { method: "PATCH" });
    if (res.ok) {
      await loadRequests();
    }
  }

  return (
    <div className="space-y-6">
      <section aria-labelledby="coord-notif-heading" className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 id="coord-notif-heading" className="mb-3 flex items-center gap-2 text-base font-bold text-slate-900">
          <Bell className="h-4 w-4 text-blue-600" aria-hidden="true" />
          Thông báo điều phối ({notifications.filter((n) => !n.read_at).length} chưa đọc)
        </h2>
        {notifications.length === 0 ? (
          <p className="text-sm text-slate-500">Chưa có thông báo yêu cầu mới hoặc yêu cầu gửi lại.</p>
        ) : (
          <div className="space-y-2">
            {notifications.slice(0, 6).map((ntf) => (
              <div
                key={ntf.id}
                className={`flex flex-col justify-between gap-2 rounded-lg border p-3 sm:flex-row sm:items-center ${
                  ntf.read_at ? "border-slate-200 bg-white" : "border-blue-300 bg-blue-50"
                }`}
              >
                <div className="space-y-0.5">
                  <p className="text-sm font-bold text-slate-900">{ntf.title}</p>
                  <p className="text-xs text-slate-700">{ntf.message}</p>
                  <p className="text-[11px] text-slate-500">{formatDateTime(ntf.created_at)}</p>
                </div>
                {!ntf.read_at && (
                  <button
                    type="button"
                    onClick={() => void handleMarkNotificationRead(ntf.id)}
                    className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Đã đọc
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="coord-filter-heading" className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="coord-filter-heading" className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Filter className="h-4 w-4 text-blue-600" aria-hidden="true" />
            Lọc yêu cầu đổi phòng
          </h2>
          <button
            type="button"
            onClick={() => void loadRequests()}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Làm mới
          </button>
        </div>

        <search className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="flt-date" className="mb-1 block text-xs font-medium text-slate-600">
              Ngày học
            </label>
            <input
              id="flt-date"
              type="date"
              value={filterDate}
              onChange={(e) => setFilterDate(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="flt-campus" className="mb-1 block text-xs font-medium text-slate-600">
              Cơ sở
            </label>
            <select
              id="flt-campus"
              value={filterCampus}
              onChange={(e) => setFilterCampus(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">Tất cả cơ sở</option>
              {campuses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="flt-status" className="mb-1 block text-xs font-medium text-slate-600">
              Trạng thái
            </label>
            <select
              id="flt-status"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">Tất cả trạng thái</option>
              <option value="PENDING">Đang chờ (PENDING)</option>
              <option value="NEEDS_REVISION">Cần bổ sung (NEEDS_REVISION)</option>
              <option value="APPROVED">Đã duyệt (APPROVED)</option>
              <option value="REJECTED">Từ chối (REJECTED)</option>
            </select>
          </div>
        </search>
      </section>

      {loading ? (
        <div role="status" className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-600">
          Đang tải danh sách yêu cầu...
        </div>
      ) : error ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-rose-900">
          <p className="font-semibold">{error}</p>
          <button
            type="button"
            onClick={() => void loadRequests()}
            className="mt-3 rounded-lg bg-rose-700 px-4 py-2 text-sm font-semibold text-white"
          >
            Thử lại
          </button>
        </div>
      ) : requests.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          Không có yêu cầu đổi phòng nào phù hợp bộ lọc.
        </div>
      ) : (
        <div className="space-y-3">
          {requests.map((req) => (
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
                  GV: {req.requester_name} • {req.campus_name} • {formatDate(req.start_time)} (
                  {formatTimeRange(req.start_time, req.end_time)}) • Phòng hiện tại:{" "}
                  <strong>{req.current_room_code}</strong> • Sĩ số: <strong>{req.student_count}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => void openDetail(req)}
                className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Xem & Xử lý
              </button>
            </div>
          ))}
        </div>
      )}

      <dialog
        ref={detailDialogRef}
        aria-labelledby="coord-detail-title"
        className="m-auto w-[calc(100%-2rem)] max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        {activeReq && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h1 id="coord-detail-title" className="text-lg font-bold text-slate-900">
                  Xử lý yêu cầu — {activeReq.class_code}
                </h1>
                <p className="text-xs text-slate-500">
                  {activeReq.campus_name} • {formatDate(activeReq.start_time)} (
                  {formatTimeRange(activeReq.start_time, activeReq.end_time)})
                </p>
              </div>
              <StatusBadge status={activeReq.status} />
            </div>

            <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-800 space-y-1">
              <p>
                <strong>Phòng hiện hành:</strong> {activeReq.current_room_code} • <strong>Sĩ số:</strong>{" "}
                {activeReq.student_count}
              </p>
              <p>
                <strong>Lý do:</strong> {activeReq.reason}
              </p>
              <p>
                <strong>Nhu cầu thiết bị:</strong>{" "}
                {(JSON.parse(activeReq.required_features_json || "[]") as string[]).join(", ") || "Không yêu cầu"}
              </p>
            </div>

            {activeReq.status === "PENDING" && (
              <>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-slate-900">Tra cứu phòng trống phù hợp</h2>
                    <button
                      type="button"
                      onClick={() => void searchRooms(activeReq.id)}
                      className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700"
                    >
                      <Search className="h-3.5 w-3.5" aria-hidden="true" />
                      Tra cứu lại
                    </button>
                  </div>

                  {roomsLoading ? (
                    <p role="status" className="text-sm text-slate-500">
                      Đang tìm phòng phù hợp...
                    </p>
                  ) : eligibleRooms.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
                      Không tìm thấy phòng phù hợp điều kiện (cùng cơ sở, đủ sức chứa, đủ thiết bị và không trùng giờ).
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {eligibleRooms.map((room) => {
                        const isSelected = selectedRoom?.id === room.id;
                        return (
                          <button
                            key={room.id}
                            type="button"
                            onClick={() => setSelectedRoom(room)}
                            className={`rounded-xl border p-3 text-left transition ${
                              isSelected
                                ? "border-blue-600 bg-blue-50 ring-2 ring-blue-600"
                                : "border-slate-200 bg-white hover:bg-slate-50"
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-slate-900">{room.code}</span>
                              <span className="text-xs font-semibold text-slate-600">{room.capacity} chỗ</span>
                            </div>
                            <p className="text-xs text-slate-500">
                              {room.building}, {room.floor}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {selectedRoom && (
                  <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-950">
                    <p className="font-bold">Xác nhận thông tin trước khi duyệt:</p>
                    <p className="mt-1">
                      Lớp <strong>{activeReq.class_code}</strong> ({activeReq.student_count} SV) •{" "}
                      {formatDate(activeReq.start_time)} ({formatTimeRange(activeReq.start_time, activeReq.end_time)})
                    </p>
                    <p>
                      Phòng cũ: <strong>{activeReq.current_room_code}</strong> → Phòng mới:{" "}
                      <strong>{selectedRoom.code}</strong> ({selectedRoom.capacity} chỗ)
                    </p>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleApprove()}
                      className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      {submitting ? "Đang xác nhận..." : "Xác nhận duyệt đổi phòng"}
                    </button>
                  </div>
                )}

                {showRevisionForm ? (
                  <form onSubmit={handleRequestRevision} className="space-y-2 border-t border-slate-200 pt-3">
                    <label htmlFor="coord-rev-comment" className="block text-sm font-medium text-slate-700">
                      Lý do yêu cầu bổ sung <span className="text-rose-600">*</span>
                    </label>
                    <textarea
                      id="coord-rev-comment"
                      required
                      minLength={3}
                      rows={2}
                      value={revisionComment}
                      onChange={(e) => setRevisionComment(e.target.value)}
                      placeholder="Nhập thông tin giảng viên cần bổ sung..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowRevisionForm(false)}
                        className="min-h-10 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold"
                      >
                        Hủy
                      </button>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="min-h-10 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Gửi yêu cầu bổ sung
                      </button>
                    </div>
                  </form>
                ) : showRejectForm ? (
                  <form onSubmit={handleReject} className="space-y-2 border-t border-slate-200 pt-3">
                    <label htmlFor="coord-rej-reason" className="block text-sm font-medium text-slate-700">
                      Lý do từ chối yêu cầu <span className="text-rose-600">*</span>
                    </label>
                    <textarea
                      id="coord-rej-reason"
                      required
                      minLength={3}
                      rows={2}
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="Nhập lý do từ chối..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowRejectForm(false)}
                        className="min-h-10 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold"
                      >
                        Hủy
                      </button>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="min-h-10 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Xác nhận từ chối
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-wrap justify-between gap-2 border-t border-slate-200 pt-3">
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setShowRevisionForm(true)}
                        className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900 hover:bg-amber-100"
                      >
                        <MessageSquareWarning className="h-4 w-4" aria-hidden="true" />
                        Yêu cầu bổ sung
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowRejectForm(true)}
                        className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-800 hover:bg-rose-100"
                      >
                        <XCircle className="h-4 w-4" aria-hidden="true" />
                        Từ chối
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => detailDialogRef.current?.close()}
                      className="min-h-11 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
                    >
                      Đóng
                    </button>
                  </div>
                )}
              </>
            )}

            {activeReq.status !== "PENDING" && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => detailDialogRef.current?.close()}
                  className="min-h-11 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
                >
                  Đóng
                </button>
              </div>
            )}

            {actionError && (
              <div role="alert" aria-live="polite" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
                {actionError}
              </div>
            )}
          </div>
        )}
      </dialog>
    </div>
  );
}
