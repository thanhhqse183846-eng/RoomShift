"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  Bell,
  Building2,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Filter,
  Inbox,
  Lock,
  MessageSquareWarning,
  RefreshCw,
  Repeat,
  Search,
  Sparkles,
  TimerOff,
  UserCheck,
  UserMinus,
  Users,
  X,
} from "lucide-react";
import { AppShell, type NavItem } from "./AppShell";
import type { AuthUser } from "./LoginView";
import { SlideOverDrawer } from "./SlideOverDrawer";
import { StatusBadge } from "./StatusBadge";
import { formatDate, formatDateTime, formatTimeRange, getFeatureLabel } from "@/lib/format";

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
  claimed_by?: string | null;
  claimed_at?: string | null;
  claimed_by_name?: string | null;
}

interface CoordRequestDetail extends CoordRequest {
  current_building: string;
  current_floor: string;
  current_capacity: number;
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
  roomChanges?: Array<{
    id: string;
    old_room_code: string;
    new_room_code: string;
    applied_at: string;
    approved_by_name?: string;
  }>;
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

interface RankedRoom extends EligibleRoom {
  score: number;
  extraSeats: number;
  sameBuilding: boolean;
  sameFloor: boolean;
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

export function CoordinatorDashboard({
  user,
  onLogout,
}: {
  user: AuthUser;
  onLogout: () => void;
}) {
  const [activeNav, setActiveNav] = useState("all");
  const [requests, setRequests] = useState<CoordRequest[]>([]);
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [notifications, setNotifications] = useState<RoleNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [filterDate, setFilterDate] = useState("");
  const [filterCampus, setFilterCampus] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [searchText, setSearchText] = useState("");

  const [activeReq, setActiveReq] = useState<CoordRequest | null>(null);
  const [reqDetail, setReqDetail] = useState<CoordRequestDetail | null>(null);
  const [eligibleRooms, setEligibleRooms] = useState<EligibleRoom[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [selectedRoom, setSelectedRoom] = useState<RankedRoom | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [actionPanel, setActionPanel] = useState<"none" | "revision" | "reject">("none");
  const [revisionComment, setRevisionComment] = useState("");
  const [rejectReason, setRejectReason] = useState("");

  // US-15 policy flag, US-16 expire sweep, US-17 reassign mode, US-10 claim/release
  const [allowReject, setAllowReject] = useState(true);
  const [expiring, setExpiring] = useState(false);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [reassignMode, setReassignMode] = useState(false);
  const [reassignReason, setReassignReason] = useState("");

  const loadVersion = useRef(0);
  const loadRequests = useCallback(async () => {
    const version = ++loadVersion.current;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (filterDate) params.set("date", filterDate);
      if (filterCampus) params.set("campusId", filterCampus);
      if (filterStatus) params.set("status", filterStatus);

      const [reqRes, cmpRes, ntfRes, setRes] = await Promise.all([
        fetch(`/api/coordinator/requests?${params.toString()}`),
        fetch("/api/campuses"),
        fetch("/api/notifications"),
        fetch("/api/settings"),
      ]);
      if (!reqRes.ok || !cmpRes.ok) throw new Error("Không thể tải danh sách yêu cầu");
      const reqData = await reqRes.json();
      const cmpData = await cmpRes.json();
      const ntfData = ntfRes.ok ? await ntfRes.json() : { notifications: [] };
      const setData = setRes.ok ? await setRes.json() : { settings: { allowReject: true } };
      if (version !== loadVersion.current) return;
      setRequests(reqData.requests ?? []);
      setCampuses(cmpData.campuses ?? []);
      setNotifications(ntfData.notifications ?? []);
      setAllowReject(Boolean(setData.settings?.allowReject ?? true));
    } catch (err) {
      if (version === loadVersion.current) setError(err instanceof Error ? err.message : "Đã xảy ra lỗi");
    } finally {
      if (version === loadVersion.current) setLoading(false);
    }
  }, [filterDate, filterCampus, filterStatus]);

  useEffect(() => {
    void loadRequests();
    return () => { loadVersion.current += 1; };
  }, [loadRequests]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  function handleNavChange(navId: string) {
    setActiveNav(navId);
    if (navId === "pending") setFilterStatus("PENDING");
    else if (navId === "approved") setFilterStatus("APPROVED");
    else if (navId === "all") setFilterStatus("");
  }

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read_at).length,
    [notifications]
  );

  const stats = useMemo(() => {
    const pending = requests.filter((r) => r.status === "PENDING").length;
    const revision = requests.filter((r) => r.status === "NEEDS_REVISION").length;
    const approved = requests.filter((r) => r.status === "APPROVED").length;
    return { total: requests.length, pending, revision, approved };
  }, [requests]);

  const visibleRequests = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return requests;
    return requests.filter(
      (r) =>
        r.class_code.toLowerCase().includes(q) ||
        r.requester_name.toLowerCase().includes(q) ||
        r.current_room_code.toLowerCase().includes(q) ||
        r.reason.toLowerCase().includes(q)
    );
  }, [requests, searchText]);

  const navItems: NavItem[] = [
    { id: "all", label: "Hàng đợi yêu cầu", icon: Inbox, badge: stats.total },
    { id: "pending", label: "Chờ xử lý", icon: Clock, badge: stats.pending },
    { id: "approved", label: "Đã duyệt", icon: CheckCircle2, badge: stats.approved },
    { id: "notifications", label: "Thông báo", icon: Bell, badge: unreadCount },
  ];

  const rankedRooms = useMemo<RankedRoom[]>(() => {
    if (!activeReq) return [];
    const currentBuilding = reqDetail?.current_building ?? "";
    const currentFloor = reqDetail?.current_floor ?? "";

    return eligibleRooms
      .map((room) => {
        const extraSeats = Math.max(0, room.capacity - activeReq.student_count);
        const sameBuilding = Boolean(currentBuilding && room.building === currentBuilding);
        const sameFloor = Boolean(sameBuilding && currentFloor && room.floor === currentFloor);
        const capacityScore = Math.max(20, 60 - Math.min(40, extraSeats));
        const score = Math.min(100, capacityScore + (sameBuilding ? 30 : 0) + (sameFloor ? 10 : 0));
        return { ...room, score, extraSeats, sameBuilding, sameFloor };
      })
      .sort((a, b) => {
        if (a.extraSeats !== b.extraSeats) return a.extraSeats - b.extraSeats;
        if (a.sameBuilding !== b.sameBuilding) return a.sameBuilding ? -1 : 1;
        return a.code.localeCompare(b.code);
      });
  }, [eligibleRooms, activeReq, reqDetail]);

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

  async function openWorkbench(req: CoordRequest) {
    setActiveReq(req);
    setReqDetail(null);
    setSelectedRoom(null);
    setActionError(null);
    setActionPanel("none");
    setRevisionComment("");
    setRejectReason("");
    setReassignMode(false);
    setReassignReason("");
    setEligibleRooms([]);

    const detailPromise = fetch(`/api/coordinator/requests/${req.id}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.request) setReqDetail(data.request);
      })
      .catch(() => {});

    if (req.status === "PENDING") {
      await Promise.all([detailPromise, searchRooms(req.id)]);
    } else {
      await detailPromise;
    }
  }

  async function handleStartReassign() {
    if (!activeReq) return;
    setReassignMode(true);
    setReassignReason("");
    setSelectedRoom(null);
    setActionError(null);
    await searchRooms(activeReq.id);
  }

  async function handleReassign() {
    if (!activeReq || !selectedRoom) return;
    setSubmitting(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/coordinator/requests/${activeReq.id}/reassign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetRoomId: selectedRoom.id,
          reason: reassignReason,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.error ?? "Đổi lại phòng thất bại");
        await searchRooms(activeReq.id);
        return;
      }
      const msg = `Đã đổi lại phòng sau duyệt lớp ${activeReq.class_code}: ${activeReq.current_room_code} → ${selectedRoom.code} và thông báo lại tới lớp.`;
      setActiveReq(null);
      setReassignMode(false);
      setToast(msg);
      await loadRequests();
    } catch {
      setActionError("Lỗi kết nối khi đổi lại phòng");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleExpireOverdue() {
    setExpiring(true);
    try {
      const res = await fetch("/api/coordinator/requests/expire", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Không thể quét yêu cầu hết hạn");
        return;
      }
      setToast(
        data.expiredCount > 0
          ? `Đã tự động chuyển ${data.expiredCount} yêu cầu quá giờ sang trạng thái Hết hạn (EXPIRED).`
          : "Không có yêu cầu quá giờ nào cần chuyển hết hạn."
      );
      await loadRequests();
    } finally {
      setExpiring(false);
    }
  }

  async function openWorkbenchById(requestId: string) {
    const existing = requests.find((r) => r.id === requestId);
    if (existing) {
      await openWorkbench(existing);
      return;
    }
    const res = await fetch(`/api/coordinator/requests/${requestId}`);
    if (!res.ok) return;
    const data = await res.json();
    if (data.request) {
      await openWorkbench(data.request);
    }
  }

  async function handleClaim(reqId: string) {
    setClaimingId(reqId);
    setActionError(null);
    try {
      const res = await fetch(`/api/coordinator/requests/${reqId}/claim`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.error ?? "Không thể nhận xử lý yêu cầu");
        return;
      }
      if (data.request) {
        setReqDetail(data.request);
        setActiveReq((prev) =>
          prev && prev.id === reqId
            ? {
                ...prev,
                claimed_by: data.request.claimed_by,
                claimed_at: data.request.claimed_at,
                claimed_by_name: data.request.claimed_by_name,
              }
            : prev
        );
      }
      setToast("Đã nhận xử lý yêu cầu — các điều phối viên khác sẽ thấy trạng thái đang xử lý của bạn.");
      await loadRequests();
    } catch {
      setActionError("Lỗi kết nối khi nhận xử lý yêu cầu");
    } finally {
      setClaimingId(null);
    }
  }

  async function handleRelease(reqId: string) {
    setClaimingId(reqId);
    setActionError(null);
    try {
      const res = await fetch(`/api/coordinator/requests/${reqId}/release`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.error ?? "Không thể trả lại yêu cầu");
        return;
      }
      if (data.request) {
        setReqDetail(data.request);
        setActiveReq((prev) =>
          prev && prev.id === reqId
            ? { ...prev, claimed_by: null, claimed_at: null, claimed_by_name: null }
            : prev
        );
      }
      setToast("Đã trả lại yêu cầu — điều phối viên khác có thể nhận xử lý.");
      await loadRequests();
    } catch {
      setActionError("Lỗi kết nối khi trả lại yêu cầu");
    } finally {
      setClaimingId(null);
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
      const msg = `Đã duyệt đổi phòng lớp ${activeReq.class_code}: ${activeReq.current_room_code} → ${selectedRoom.code} và gửi thông báo tới lớp & giảng viên.`;
      setActiveReq(null);
      setToast(msg);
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
      setActiveReq(null);
      setToast(`Đã chuyển yêu cầu ${activeReq.class_code} sang Cần bổ sung.`);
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
      setActiveReq(null);
      setToast(`Đã từ chối yêu cầu đổi phòng lớp ${activeReq.class_code}.`);
      await loadRequests();
    } catch {
      setActionError("Lỗi kết nối khi từ chối yêu cầu");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMarkNotificationRead(id: string) {
    const res = await fetch(`/api/notifications/${id}/read`, { method: "PATCH" });
    if (res.ok) await loadRequests();
  }

  async function handleMarkAllRead() {
    if (unreadCount === 0) return;
    const res = await fetch("/api/notifications/read-all", { method: "PATCH" });
    if (res.ok) await loadRequests();
  }

  const hasFilters = Boolean(filterDate || filterCampus || filterStatus || searchText);

  return (
    <AppShell
      user={user}
      navItems={navItems}
      activeNav={activeNav}
      onSelectNav={handleNavChange}
      pageTitle="Điều phối Đổi phòng Toàn trường"
      pageSubtitle="Tra cứu phòng trống Best-fit, chống trùng lịch nguyên tử & phản hồi tức thời"
      onRefresh={() => void loadRequests()}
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

        {activeNav === "notifications" ? (
          <section aria-labelledby="coord-notif-heading" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 id="coord-notif-heading" className="text-lg font-bold" style={{ color: "var(--rs-text)" }}>
                  Thông báo Điều phối ({unreadCount} chưa đọc)
                </h2>
                <p className="text-xs" style={{ color: "var(--rs-text-muted)" }}>
                  Nhận thông báo khi giảng viên gửi yêu cầu mới hoặc bổ sung thông tin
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
                Chưa có thông báo điều phối nào.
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
                            onClick={() => void openWorkbenchById(ntf.request_id!)}
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white"
                            style={{ backgroundColor: "var(--rs-primary)" }}
                          >
                            <span>Xử lý ngay</span>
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
        ) : (
          <>
            {/* Bento KPI Row */}
            <section aria-label="Thống kê hàng đợi" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              {[
                { label: "Tổng yêu cầu", value: stats.total, color: "var(--rs-primary)", bg: "var(--rs-primary-soft)", Icon: Inbox },
                { label: "Chờ xử lý (PENDING)", value: stats.pending, color: "var(--rs-amber)", bg: "var(--rs-amber-soft)", Icon: Clock },
                { label: "Cần bổ sung", value: stats.revision, color: "var(--rs-rose)", bg: "var(--rs-rose-soft)", Icon: AlertTriangle },
                { label: "Đã duyệt (APPROVED)", value: stats.approved, color: "var(--rs-emerald)", bg: "var(--rs-emerald-soft)", Icon: CheckCircle2 },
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
                    <p className="mt-3 font-mono text-2xl font-bold sm:text-3xl" style={{ color: "var(--rs-text)" }}>
                      {kpi.value}
                    </p>
                  </div>
                );
              })}
            </section>

            {/* Filter Bar */}
            <section aria-labelledby="coord-filter-heading" className="rs-card rounded-2xl p-4 sm:p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2
                  id="coord-filter-heading"
                  className="flex items-center gap-2 text-sm font-bold"
                  style={{ color: "var(--rs-text)" }}
                >
                  <Filter className="h-4 w-4" style={{ color: "var(--rs-primary)" }} aria-hidden="true" />
                  <span>Bộ lọc hàng đợi</span>
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={expiring}
                    onClick={() => void handleExpireOverdue()}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all hover:opacity-90 disabled:opacity-60"
                    style={{
                      backgroundColor: "var(--rs-surface-2)",
                      borderColor: "var(--rs-border)",
                      color: "var(--rs-text-secondary)",
                    }}
                  >
                    <TimerOff className="h-3.5 w-3.5" />
                    <span>{expiring ? "Đang quét..." : "Quét quá hạn (EXPIRED)"}</span>
                  </button>
                  {hasFilters && (
                    <button
                      type="button"
                      onClick={() => {
                        setFilterDate("");
                        setFilterCampus("");
                        setFilterStatus("");
                        setSearchText("");
                        setActiveNav("all");
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                      style={{ color: "var(--rs-rose)" }}
                    >
                      <X className="h-3.5 w-3.5" />
                      Xóa bộ lọc
                    </button>
                  )}
                </div>
              </div>

              <search className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label htmlFor="flt-search" className="mb-1 block text-[11px] font-semibold uppercase" style={{ color: "var(--rs-text-muted)" }}>
                    Tìm nhanh
                  </label>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2" style={{ color: "var(--rs-text-muted)" }} />
                    <input
                      id="flt-search"
                      type="text"
                      value={searchText}
                      onChange={(e) => setSearchText(e.target.value)}
                      placeholder="Lớp SE1801, phòng, GV..."
                      className="rs-input min-h-10 w-full rounded-xl py-2 pl-9 pr-3 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="flt-date" className="mb-1 block text-[11px] font-semibold uppercase" style={{ color: "var(--rs-text-muted)" }}>
                    Ngày học
                  </label>
                  <input
                    id="flt-date"
                    type="date"
                    value={filterDate}
                    onChange={(e) => setFilterDate(e.target.value)}
                    className="rs-input min-h-10 w-full rounded-xl px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="flt-campus" className="mb-1 block text-[11px] font-semibold uppercase" style={{ color: "var(--rs-text-muted)" }}>
                    Cơ sở
                  </label>
                  <select
                    id="flt-campus"
                    value={filterCampus}
                    onChange={(e) => setFilterCampus(e.target.value)}
                    className="rs-input min-h-10 w-full rounded-xl px-3 py-2 text-sm"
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
                  <label htmlFor="flt-status" className="mb-1 block text-[11px] font-semibold uppercase" style={{ color: "var(--rs-text-muted)" }}>
                    Trạng thái
                  </label>
                  <select
                    id="flt-status"
                    value={filterStatus}
                    onChange={(e) => {
                      setFilterStatus(e.target.value);
                      setActiveNav(
                        e.target.value === "PENDING"
                          ? "pending"
                          : e.target.value === "APPROVED"
                            ? "approved"
                            : "all"
                      );
                    }}
                    className="rs-input min-h-10 w-full rounded-xl px-3 py-2 text-sm"
                  >
                    <option value="">Tất cả trạng thái</option>
                    <option value="PENDING">Đang chờ (PENDING)</option>
                    <option value="NEEDS_REVISION">Cần bổ sung (NEEDS_REVISION)</option>
                    <option value="APPROVED">Đã duyệt (APPROVED)</option>
                    <option value="REJECTED">Từ chối (REJECTED)</option>
                    <option value="EXPIRED">Hết hạn (EXPIRED)</option>
                    <option value="CANCELLED">Đã rút (CANCELLED)</option>
                  </select>
                </div>
              </search>
            </section>

            {/* Queue List */}
            {loading ? (
              <div role="status" className="space-y-3">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="rs-card rounded-2xl p-5">
                    <div className="rs-skeleton h-5 w-1/3 rounded-md" />
                    <div className="rs-skeleton mt-3 h-4 w-2/3 rounded-md" />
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
                  onClick={() => void loadRequests()}
                  className="mt-3 rounded-xl px-4 py-2 text-sm font-semibold text-white"
                  style={{ backgroundColor: "var(--rs-rose)" }}
                >
                  Thử lại
                </button>
              </div>
            ) : visibleRequests.length === 0 ? (
              <div className="rs-card rounded-2xl border-dashed p-10 text-center text-sm" style={{ color: "var(--rs-text-muted)" }}>
                Không có yêu cầu đổi phòng nào phù hợp bộ lọc.
              </div>
            ) : (
              <div className="space-y-3">
                {visibleRequests.map((req) => {
                  const reqFeats = JSON.parse(req.required_features_json || "[]") as string[];
                  return (
                    <article
                      key={req.id}
                      className="rs-card rs-card-interactive flex flex-col justify-between gap-4 rounded-2xl p-5 lg:flex-row lg:items-center"
                    >
                      <div className="min-w-0 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="rounded-md px-2 py-0.5 font-mono text-xs font-bold"
                            style={{ backgroundColor: "var(--rs-primary-soft)", color: "var(--rs-primary)" }}
                          >
                            {req.class_code}
                          </span>
                          <span className="text-sm font-bold" style={{ color: "var(--rs-text)" }}>
                            {req.class_name}
                          </span>
                          <StatusBadge status={req.status} />
                          {req.claimed_by && (
                            <span
                              className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
                              style={
                                req.claimed_by === user.id
                                  ? {
                                      backgroundColor: "var(--rs-cyan-soft)",
                                      borderColor: "var(--rs-cyan-border)",
                                      color: "var(--rs-cyan)",
                                    }
                                  : {
                                      backgroundColor: "var(--rs-amber-soft)",
                                      borderColor: "var(--rs-amber-border)",
                                      color: "var(--rs-amber)",
                                    }
                              }
                            >
                              <UserCheck className="h-3 w-3" aria-hidden="true" />
                              <span>
                                {req.claimed_by === user.id
                                  ? "Bạn đang xử lý"
                                  : `Đang xử lý bởi ${req.claimed_by_name ?? "điều phối viên khác"}`}
                              </span>
                            </span>
                          )}
                        </div>

                        <p className="text-sm" style={{ color: "var(--rs-text-secondary)" }}>
                          {req.reason}
                        </p>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" style={{ color: "var(--rs-text-muted)" }}>
                          <span>GV: {req.requester_name}</span>
                          <span className="inline-flex items-center gap-1">
                            <Building2 className="h-3.5 w-3.5" />
                            {req.campus_name}
                          </span>
                          <span className="font-mono">
                            {formatDate(req.start_time)} ({formatTimeRange(req.start_time, req.end_time)})
                          </span>
                          <span className="font-mono">
                            Phòng hiện tại: <strong style={{ color: "var(--rs-text)" }}>{req.current_room_code}</strong>
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono">
                            <Users className="h-3.5 w-3.5" />
                            <strong style={{ color: "var(--rs-text)" }}>{req.student_count} SV</strong>
                          </span>
                        </div>

                        {reqFeats.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {reqFeats.map((code) => (
                              <span
                                key={code}
                                className="rounded-lg border px-2 py-0.5 text-[11px] font-semibold"
                                style={{
                                  backgroundColor: "var(--rs-surface-2)",
                                  borderColor: "var(--rs-border)",
                                  color: "var(--rs-text-secondary)",
                                }}
                              >
                                {getFeatureLabel(code)}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => void openWorkbench(req)}
                        className="group inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-all hover:brightness-110"
                        style={{
                          backgroundColor: req.status === "PENDING" ? "var(--rs-primary)" : "var(--rs-surface-3)",
                          color: req.status === "PENDING" ? "#ffffff" : "var(--rs-text)",
                          boxShadow: req.status === "PENDING" ? "var(--rs-primary-glow)" : "none",
                        }}
                      >
                        <span>{req.status === "PENDING" ? "Tra phòng & Duyệt" : "Xem chi tiết"}</span>
                        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                      </button>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {/* Split-Pane Room Ranking & Atomic Approval Workbench */}
      <SlideOverDrawer
        open={Boolean(activeReq)}
        onClose={() => setActiveReq(null)}
        title={activeReq ? `Xử lý yêu cầu — ${activeReq.class_code}` : ""}
        subtitle={
          activeReq
            ? `${activeReq.campus_name} • ${formatDate(activeReq.start_time)} (${formatTimeRange(activeReq.start_time, activeReq.end_time)})`
            : undefined
        }
        badge={activeReq && <StatusBadge status={activeReq.status} compact />}
        size="xl"
        footer={
          activeReq && (
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              {selectedRoom && (activeReq.status === "PENDING" || (activeReq.status === "APPROVED" && reassignMode)) ? (
                <div className="flex flex-wrap items-center gap-3">
                  <div
                    className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 font-mono text-sm font-bold"
                    style={{ backgroundColor: "var(--rs-surface-2)", borderColor: "var(--rs-border-strong)" }}
                  >
                    <span className="line-through opacity-70" style={{ color: "var(--rs-text-secondary)" }}>
                      {activeReq.current_room_code}
                    </span>
                    <ArrowRight className="h-4 w-4" style={{ color: "var(--rs-cyan)" }} />
                    <span style={{ color: "var(--rs-emerald)" }}>{selectedRoom.code}</span>
                    <span className="text-xs font-normal" style={{ color: "var(--rs-text-muted)" }}>
                      ({selectedRoom.capacity} chỗ)
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium" style={{ color: "var(--rs-text-muted)" }}>
                    <Lock className="h-3.5 w-3.5" style={{ color: "var(--rs-emerald)" }} />
                    Kiểm tra chống trùng nguyên tử
                  </span>
                </div>
              ) : (
                <p className="text-xs" style={{ color: "var(--rs-text-muted)" }}>
                  {activeReq.status === "PENDING"
                    ? "Chọn một phòng trống phù hợp bên phải để duyệt đổi phòng."
                    : activeReq.status === "APPROVED" && reassignMode
                      ? "Chọn phòng thay thế mới bên phải để cập nhật lại phòng & thông báo tới lớp."
                      : "Yêu cầu này không ở trạng thái chờ duyệt."}
                </p>
              )}

              <div className="flex shrink-0 items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setActiveReq(null)}
                  className="min-h-11 rounded-xl border px-4 py-2 text-sm font-semibold"
                  style={{
                    backgroundColor: "var(--rs-surface-2)",
                    borderColor: "var(--rs-border)",
                    color: "var(--rs-text-secondary)",
                  }}
                >
                  Đóng
                </button>
                {selectedRoom && activeReq.status === "PENDING" && !(activeReq.claimed_by && activeReq.claimed_by !== user.id) && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleApprove()}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl px-5 py-2 text-sm font-semibold text-white transition-all hover:brightness-110 disabled:opacity-60"
                    style={{ backgroundColor: "var(--rs-emerald)" }}
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>{submitting ? "Đang xác nhận..." : "Xác nhận duyệt đổi phòng"}</span>
                  </button>
                )}
                {selectedRoom && activeReq.status === "APPROVED" && reassignMode && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleReassign()}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl px-5 py-2 text-sm font-semibold text-white transition-all hover:brightness-110 disabled:opacity-60"
                    style={{ backgroundColor: "var(--rs-primary)", boxShadow: "var(--rs-primary-glow)" }}
                  >
                    <Repeat className="h-4 w-4" aria-hidden="true" />
                    <span>{submitting ? "Đang cập nhật..." : "Xác nhận đổi lại & Báo lớp"}</span>
                  </button>
                )}
              </div>
            </div>
          )
        }
      >
        {activeReq && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left Column: Request Dossier + Claim/Release + Revision/Reject Actions + Audit Timeline */}
            <div className="space-y-4 lg:col-span-5">
              {/* US-10 Claim / Release Lock Banner */}
              {(activeReq.status === "PENDING" || activeReq.status === "NEEDS_REVISION") && (
                <div
                  className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border p-3.5"
                  style={
                    activeReq.claimed_by && activeReq.claimed_by !== user.id
                      ? {
                          backgroundColor: "var(--rs-amber-soft)",
                          borderColor: "var(--rs-amber-border)",
                          color: "var(--rs-amber)",
                        }
                      : activeReq.claimed_by === user.id
                        ? {
                            backgroundColor: "var(--rs-cyan-soft)",
                            borderColor: "var(--rs-cyan-border)",
                            color: "var(--rs-cyan)",
                          }
                        : {
                            backgroundColor: "var(--rs-surface-2)",
                            borderColor: "var(--rs-border)",
                            color: "var(--rs-text-secondary)",
                          }
                  }
                >
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <UserCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {activeReq.claimed_by && activeReq.claimed_by !== user.id
                        ? `Đang xử lý bởi ${activeReq.claimed_by_name ?? "điều phối viên khác"} — không thể duyệt chồng`
                        : activeReq.claimed_by === user.id
                          ? "Bạn đang nhận xử lý yêu cầu này"
                          : "Chưa có ai nhận xử lý yêu cầu này"}
                    </span>
                  </div>
                  {!activeReq.claimed_by && (
                    <button
                      type="button"
                      disabled={claimingId === activeReq.id}
                      onClick={() => void handleClaim(activeReq.id)}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-xl px-3 py-1 text-xs font-bold text-white transition-all hover:brightness-110 disabled:opacity-60"
                      style={{ backgroundColor: "var(--rs-primary)" }}
                    >
                      <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{claimingId === activeReq.id ? "Đang nhận..." : "Nhận xử lý"}</span>
                    </button>
                  )}
                  {activeReq.claimed_by === user.id && (
                    <button
                      type="button"
                      disabled={claimingId === activeReq.id}
                      onClick={() => void handleRelease(activeReq.id)}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-xl border px-3 py-1 text-xs font-bold transition-opacity hover:opacity-90 disabled:opacity-60"
                      style={{
                        backgroundColor: "var(--rs-surface)",
                        borderColor: "var(--rs-cyan-border)",
                        color: "var(--rs-cyan)",
                      }}
                    >
                      <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{claimingId === activeReq.id ? "Đang trả..." : "Trả lại"}</span>
                    </button>
                  )}
                </div>
              )}

              <div
                className="space-y-3 rounded-2xl border p-4"
                style={{ backgroundColor: "var(--rs-surface-2)", borderColor: "var(--rs-border)" }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--rs-text-muted)" }}>
                    Hồ sơ yêu cầu
                  </span>
                  <span className="font-mono text-xs" style={{ color: "var(--rs-text-muted)" }}>
                    {activeReq.requester_name}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl border p-3" style={{ backgroundColor: "var(--rs-surface)", borderColor: "var(--rs-border)" }}>
                    <span style={{ color: "var(--rs-text-muted)" }}>Phòng hiện hành</span>
                    <p className="mt-1 font-mono text-base font-bold" style={{ color: "var(--rs-text)" }}>
                      {activeReq.current_room_code}
                    </p>
                    {reqDetail && (
                      <p className="text-[11px]" style={{ color: "var(--rs-text-muted)" }}>
                        {reqDetail.current_building}, {reqDetail.current_floor} ({reqDetail.current_capacity} chỗ)
                      </p>
                    )}
                  </div>
                  <div className="rounded-xl border p-3" style={{ backgroundColor: "var(--rs-surface)", borderColor: "var(--rs-border)" }}>
                    <span style={{ color: "var(--rs-text-muted)" }}>Sĩ số yêu cầu</span>
                    <p className="mt-1 font-mono text-base font-bold" style={{ color: "var(--rs-primary)" }}>
                      {activeReq.student_count} SV
                    </p>
                    {reqDetail && activeReq.student_count > reqDetail.current_capacity && (
                      <p className="text-[11px] font-semibold" style={{ color: "var(--rs-rose)" }}>
                        Vượt +{activeReq.student_count - reqDetail.current_capacity} chỗ
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <p className="text-[11px] font-semibold uppercase" style={{ color: "var(--rs-text-muted)" }}>
                    Lý do đổi phòng
                  </p>
                  <p className="mt-1 text-sm" style={{ color: "var(--rs-text)" }}>
                    {activeReq.reason}
                  </p>
                </div>

                <div>
                  <p className="text-[11px] font-semibold uppercase" style={{ color: "var(--rs-text-muted)" }}>
                    Thiết bị bắt buộc
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {(JSON.parse(activeReq.required_features_json || "[]") as string[]).length === 0 ? (
                      <span className="text-xs" style={{ color: "var(--rs-text-muted)" }}>
                        Không yêu cầu đặc biệt
                      </span>
                    ) : (
                      (JSON.parse(activeReq.required_features_json || "[]") as string[]).map((f) => (
                        <span
                          key={f}
                          className="rounded-lg border px-2.5 py-1 text-xs font-semibold"
                          style={{
                            backgroundColor: "var(--rs-primary-soft)",
                            borderColor: "var(--rs-primary-border)",
                            color: "var(--rs-primary)",
                          }}
                        >
                          {getFeatureLabel(f)}
                        </span>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Approved Immutable History Chain & US-17 Reassign Trigger */}
              {reqDetail?.roomChange && (
                <div
                  className="space-y-3 rounded-2xl border p-4"
                  style={{ backgroundColor: "var(--rs-emerald-soft)", borderColor: "var(--rs-emerald-border)" }}
                >
                  <p className="text-xs font-bold uppercase" style={{ color: "var(--rs-emerald)" }}>
                    Chuỗi quyết định đổi phòng (Bất biến)
                  </p>
                  <div className="space-y-1.5">
                    {(reqDetail.roomChanges && reqDetail.roomChanges.length > 0
                      ? reqDetail.roomChanges
                      : [
                          {
                            id: "latest",
                            old_room_code: reqDetail.roomChange.old_room_code,
                            new_room_code: reqDetail.roomChange.new_room_code,
                            applied_at: reqDetail.roomChange.applied_at,
                          },
                        ]
                    ).map((rc, idx) => (
                      <div key={rc.id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono font-bold" style={{ color: "var(--rs-text)" }}>
                          Lần {idx + 1}: {rc.old_room_code} → {rc.new_room_code}
                        </span>
                        <span className="font-mono text-[10px]" style={{ color: "var(--rs-text-secondary)" }}>
                          {formatDateTime(rc.applied_at)}
                        </span>
                      </div>
                    ))}
                  </div>

                  {activeReq.status === "APPROVED" && !reassignMode && (
                    <button
                      type="button"
                      onClick={() => void handleStartReassign()}
                      className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition-all hover:opacity-90"
                      style={{
                        backgroundColor: "var(--rs-surface)",
                        borderColor: "var(--rs-primary-border)",
                        color: "var(--rs-primary)",
                      }}
                    >
                      <Repeat className="h-3.5 w-3.5" />
                      <span>Đổi lại phòng khác sau duyệt (US-17)</span>
                    </button>
                  )}

                  {activeReq.status === "APPROVED" && reassignMode && (
                    <div className="space-y-2 border-t pt-2.5" style={{ borderColor: "var(--rs-emerald-border)" }}>
                      <label htmlFor="reassign-reason" className="block text-[11px] font-bold uppercase" style={{ color: "var(--rs-text-secondary)" }}>
                        Lý do đổi lại phòng (tùy chọn)
                      </label>
                      <input
                        id="reassign-reason"
                        type="text"
                        value={reassignReason}
                        onChange={(e) => setReassignReason(e.target.value)}
                        placeholder="Ví dụ: Phòng A1.201 phát sinh sự cố thiết bị..."
                        className="rs-input min-h-9 w-full rounded-xl px-3 py-1.5 text-xs"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Revision & Policy-Controlled Reject Controls (US-14 & US-15) */}
              {activeReq.status === "PENDING" && !(activeReq.claimed_by && activeReq.claimed_by !== user.id) && (
                <div
                  className="space-y-3 rounded-2xl border p-4"
                  style={{ backgroundColor: "var(--rs-surface-2)", borderColor: "var(--rs-border)" }}
                >
                  {actionPanel === "none" ? (
                    <div className={`grid grid-cols-1 gap-2 ${allowReject ? "sm:grid-cols-2" : ""}`}>
                      <button
                        type="button"
                        onClick={() => setActionPanel("revision")}
                        className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-opacity hover:opacity-90"
                        style={{
                          backgroundColor: "var(--rs-amber-soft)",
                          borderColor: "var(--rs-amber-border)",
                          color: "var(--rs-amber)",
                        }}
                      >
                        <MessageSquareWarning className="h-4 w-4" aria-hidden="true" />
                        <span>Yêu cầu bổ sung</span>
                      </button>
                      {allowReject && (
                        <button
                          type="button"
                          onClick={() => setActionPanel("reject")}
                          className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-opacity hover:opacity-90"
                          style={{
                            backgroundColor: "var(--rs-rose-soft)",
                            borderColor: "var(--rs-rose-border)",
                            color: "var(--rs-rose)",
                          }}
                        >
                          <Ban className="h-4 w-4" aria-hidden="true" />
                          <span>Từ chối yêu cầu</span>
                        </button>
                      )}
                    </div>
                  ) : actionPanel === "revision" ? (
                    <form onSubmit={handleRequestRevision} className="space-y-3">
                      <label htmlFor="coord-rev-comment" className="block text-xs font-bold uppercase" style={{ color: "var(--rs-amber)" }}>
                        Lý do yêu cầu giảng viên bổ sung *
                      </label>
                      <textarea
                        id="coord-rev-comment"
                        required
                        minLength={3}
                        rows={3}
                        value={revisionComment}
                        onChange={(e) => setRevisionComment(e.target.value)}
                        placeholder="Nhập thông tin giảng viên cần bổ sung..."
                        className="rs-input w-full rounded-xl p-3 text-sm"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setActionPanel("none")}
                          className="min-h-9 rounded-xl border px-3 py-1.5 text-xs font-semibold"
                          style={{ borderColor: "var(--rs-border)", color: "var(--rs-text-secondary)" }}
                        >
                          Hủy
                        </button>
                        <button
                          type="submit"
                          disabled={submitting}
                          className="min-h-9 rounded-xl px-4 py-1.5 text-xs font-semibold text-white"
                          style={{ backgroundColor: "var(--rs-amber)" }}
                        >
                          Gửi yêu cầu bổ sung
                        </button>
                      </div>
                    </form>
                  ) : (
                    <form onSubmit={handleReject} className="space-y-3">
                      <label htmlFor="coord-reject-reason" className="block text-xs font-bold uppercase" style={{ color: "var(--rs-rose)" }}>
                        Lý do từ chối yêu cầu *
                      </label>
                      <textarea
                        id="coord-reject-reason"
                        required
                        minLength={3}
                        rows={3}
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Nhập lý do từ chối để thông báo rõ cho giảng viên..."
                        className="rs-input w-full rounded-xl p-3 text-sm"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setActionPanel("none")}
                          className="min-h-9 rounded-xl border px-3 py-1.5 text-xs font-semibold"
                          style={{ borderColor: "var(--rs-border)", color: "var(--rs-text-secondary)" }}
                        >
                          Hủy
                        </button>
                        <button
                          type="submit"
                          disabled={submitting}
                          className="min-h-9 rounded-xl px-4 py-1.5 text-xs font-semibold text-white"
                          style={{ backgroundColor: "var(--rs-rose)" }}
                        >
                          Xác nhận từ chối
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {reqDetail && reqDetail.events.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--rs-text-muted)" }}>
                    Lịch sử xử lý
                  </h3>
                  <div className="space-y-2">
                    {reqDetail.events.map((ev) => (
                      <div
                        key={ev.id}
                        className="rounded-xl border px-3 py-2 text-xs"
                        style={{ backgroundColor: "var(--rs-surface-2)", borderColor: "var(--rs-border)" }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold" style={{ color: "var(--rs-text)" }}>
                            {ev.actor_name} ({ev.action})
                          </span>
                          <span className="font-mono text-[10px]" style={{ color: "var(--rs-text-muted)" }}>
                            {formatDateTime(ev.created_at)}
                          </span>
                        </div>
                        {ev.comment && (
                          <p className="mt-0.5" style={{ color: "var(--rs-text-secondary)" }}>
                            {ev.comment}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right Column: Best-fit Eligible Rooms */}
            <div className="space-y-4 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-2 text-sm font-bold" style={{ color: "var(--rs-text)" }}>
                    <Sparkles className="h-4 w-4" style={{ color: "var(--rs-cyan)" }} />
                    <span>Phòng trống phù hợp — Xếp hạng Best-fit</span>
                  </h3>
                  <p className="text-xs" style={{ color: "var(--rs-text-muted)" }}>
                    Lọc cứng: cùng cơ sở, hoạt động, không bảo trì, ≥ {activeReq.student_count} chỗ, đủ thiết bị & không trùng giờ
                  </p>
                </div>
                {(activeReq.status === "PENDING" || (activeReq.status === "APPROVED" && reassignMode)) && (
                  <button
                    type="button"
                    onClick={() => void searchRooms(activeReq.id)}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold"
                    style={{
                      backgroundColor: "var(--rs-surface-2)",
                      borderColor: "var(--rs-border)",
                      color: "var(--rs-text)",
                    }}
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${roomsLoading ? "animate-spin" : ""}`} />
                    <span>Tra cứu lại</span>
                  </button>
                )}
              </div>

              {actionError && (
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
                  {actionError}
                </div>
              )}

              {activeReq.status !== "PENDING" && !(activeReq.status === "APPROVED" && reassignMode) ? (
                <div
                  className="rounded-2xl border border-dashed p-8 text-center text-sm"
                  style={{ borderColor: "var(--rs-border)", color: "var(--rs-text-muted)" }}
                >
                  {activeReq.status === "APPROVED"
                    ? "Buổi học đã được duyệt. Nhấn “Đổi lại phòng khác sau duyệt (US-17)” ở cột trái nếu cần điều chuyển sang phòng khác."
                    : `Yêu cầu đang ở trạng thái ${activeReq.status} — chỉ tra cứu & duyệt phòng khi trạng thái là PENDING.`}
                </div>
              ) : roomsLoading ? (
                <div role="status" className="space-y-3">
                  {[1, 2].map((n) => (
                    <div key={n} className="rs-skeleton h-28 w-full rounded-2xl" />
                  ))}
                </div>
              ) : rankedRooms.length === 0 ? (
                <div
                  className="rounded-2xl border border-dashed p-8 text-center text-sm"
                  style={{
                    backgroundColor: "var(--rs-amber-soft)",
                    borderColor: "var(--rs-amber-border)",
                    color: "var(--rs-amber)",
                  }}
                >
                  Không tìm thấy phòng phù hợp điều kiện (cùng cơ sở, đủ sức chứa, đủ thiết bị, không bảo trì và không trùng giờ).
                </div>
              ) : (
                <div className="space-y-3">
                  {rankedRooms.map((room, idx) => {
                    const isSelected = selectedRoom?.id === room.id;
                    return (
                      <button
                        key={room.id}
                        type="button"
                        onClick={() => setSelectedRoom(room)}
                        className="w-full rounded-2xl border p-4 text-left transition-all duration-200 hover:scale-[1.005]"
                        style={{
                          backgroundColor: isSelected ? "var(--rs-primary-soft)" : "var(--rs-surface-2)",
                          borderColor: isSelected ? "var(--rs-primary)" : "var(--rs-border)",
                          boxShadow: isSelected ? "var(--rs-primary-glow)" : "none",
                        }}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className="rounded-md px-2 py-0.5 font-mono text-[11px] font-bold"
                                style={{
                                  backgroundColor: idx === 0 ? "var(--rs-emerald-soft)" : "var(--rs-surface)",
                                  color: idx === 0 ? "var(--rs-emerald)" : "var(--rs-text-muted)",
                                }}
                              >
                                Hạng #{idx + 1} • {room.score}/100
                              </span>
                              <span className="font-mono text-lg font-extrabold" style={{ color: "var(--rs-text)" }}>
                                {room.code}
                              </span>
                            </div>
                            <p className="mt-1 text-xs" style={{ color: "var(--rs-text-secondary)" }}>
                              {room.campus_name} — {room.building}, {room.floor}
                            </p>
                          </div>

                          <div className="text-right font-mono">
                            <span className="text-base font-bold" style={{ color: "var(--rs-text)" }}>
                              {room.capacity} chỗ
                            </span>
                            <p
                              className="text-[11px] font-semibold"
                              style={{ color: room.extraSeats === 0 ? "var(--rs-emerald)" : "var(--rs-text-muted)" }}
                            >
                              {room.extraSeats === 0 ? "Vừa khít 100%" : `Dư +${room.extraSeats} chỗ`}
                            </p>
                          </div>
                        </div>

                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {room.sameBuilding && (
                            <span
                              className="rounded-lg px-2 py-0.5 text-[11px] font-semibold"
                              style={{ backgroundColor: "var(--rs-emerald-soft)", color: "var(--rs-emerald)" }}
                            >
                              ✓ Cùng {room.building}
                            </span>
                          )}
                          {room.features.map((ft) => (
                            <span
                              key={ft.feature_code}
                              className="rounded-lg border px-2 py-0.5 text-[11px] font-medium"
                              style={{
                                backgroundColor: "var(--rs-surface)",
                                borderColor: "var(--rs-border)",
                                color: "var(--rs-text-secondary)",
                              }}
                            >
                              ✓ {ft.feature_label}
                            </span>
                          ))}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </SlideOverDrawer>
    </AppShell>
  );
}
