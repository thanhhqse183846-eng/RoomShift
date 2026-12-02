"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Filter,
  Inbox,
  Lock,
  MessageSquareWarning,
  RefreshCw,
  Search,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { AppShell, type NavItem } from "./AppShell";
import type { AuthUser } from "./LoginView";
import { SlideOverDrawer } from "./SlideOverDrawer";
import { StatusBadge } from "./StatusBadge";
import { FEATURE_OPTIONS, formatDate, formatTimeRange } from "@/lib/format";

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

const FEATURE_LABEL_MAP = Object.fromEntries(FEATURE_OPTIONS.map((f) => [f.code, f.label]));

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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [filterDate, setFilterDate] = useState("");
  const [filterCampus, setFilterCampus] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [searchText, setSearchText] = useState("");

  // Workbench drawer state
  const [activeReq, setActiveReq] = useState<CoordRequest | null>(null);
  const [reqDetail, setReqDetail] = useState<CoordRequestDetail | null>(null);
  const [eligibleRooms, setEligibleRooms] = useState<EligibleRoom[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [selectedRoom, setSelectedRoom] = useState<RankedRoom | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [revisionComment, setRevisionComment] = useState("");
  const [showRevisionForm, setShowRevisionForm] = useState(false);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (filterDate) params.set("date", filterDate);
      if (filterCampus) params.set("campusId", filterCampus);
      if (filterStatus) params.set("status", filterStatus);

      const [reqRes, cmpRes] = await Promise.all([
        fetch(`/api/coordinator/requests?${params.toString()}`),
        fetch("/api/campuses"),
      ]);
      if (!reqRes.ok || !cmpRes.ok) throw new Error("Không thể tải danh sách yêu cầu");
      const reqData = await reqRes.json();
      const cmpData = await cmpRes.json();
      setRequests(reqData.requests);
      setCampuses(cmpData.campuses);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đã xảy ra lỗi");
    } finally {
      setLoading(false);
    }
  }, [filterDate, filterCampus, filterStatus]);

  useEffect(() => {
    void loadRequests();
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
    else setFilterStatus("");
  }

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
  ];

  // Deterministic Best-fit Ranking (ADR-002: best-fit capacity first, then same building +30, same floor +10)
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
    setShowRevisionForm(false);
    setRevisionComment("");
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
      const msg = `Đã duyệt đổi phòng lớp ${activeReq.class_code}: ${activeReq.current_room_code} → ${selectedRoom.code} và phát thông báo tới lớp.`;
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
      setToast(`Đã chuyển yêu cầu ${activeReq.class_code} sang trạng thái Cần bổ sung.`);
      await loadRequests();
    } catch {
      setActionError("Lỗi kết nối khi gửi phản hồi");
    } finally {
      setSubmitting(false);
    }
  }

  const hasFilters = Boolean(filterDate || filterCampus || filterStatus || searchText);

  return (
    <AppShell
      user={user}
      navItems={navItems}
      activeNav={activeNav}
      onSelectNav={handleNavChange}
      pageTitle="Điều phối Đổi phòng Toàn trường"
      pageSubtitle="Tra cứu phòng trống xếp hạng Best-fit & duyệt nguyên tử chống trùng lịch"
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
          <div
            className="rs-card rounded-2xl border-dashed p-10 text-center text-sm"
            style={{ color: "var(--rs-text-muted)" }}
          >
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
                        style={{
                          backgroundColor: "var(--rs-primary-soft)",
                          color: "var(--rs-primary)",
                        }}
                      >
                        {req.class_code}
                      </span>
                      <span className="text-sm font-bold" style={{ color: "var(--rs-text)" }}>
                        {req.class_name}
                      </span>
                      <StatusBadge status={req.status} />
                    </div>

                    <p className="text-sm" style={{ color: "var(--rs-text-secondary)" }}>
                      {req.reason}
                    </p>

                    <div
                      className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs"
                      style={{ color: "var(--rs-text-muted)" }}
                    >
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
                            {FEATURE_LABEL_MAP[code] ?? code}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => void openWorkbench(req)}
                    className="group inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white transition-all hover:brightness-110"
                    style={{
                      backgroundColor:
                        req.status === "PENDING" ? "var(--rs-primary)" : "var(--rs-surface-3)",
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
      </div>

      {/* Split-Pane Room Ranking & Atomic Approval Workbench Drawer */}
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
              {selectedRoom && activeReq.status === "PENDING" ? (
                <div className="flex flex-wrap items-center gap-3">
                  <div
                    className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 font-mono text-sm font-bold"
                    style={{
                      backgroundColor: "var(--rs-surface-2)",
                      borderColor: "var(--rs-border-strong)",
                    }}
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
                  <span
                    className="inline-flex items-center gap-1.5 text-xs font-medium"
                    style={{ color: "var(--rs-text-muted)" }}
                  >
                    <Lock className="h-3.5 w-3.5" style={{ color: "var(--rs-emerald)" }} />
                    Kiểm tra chống trùng nguyên tử
                  </span>
                </div>
              ) : (
                <p className="text-xs" style={{ color: "var(--rs-text-muted)" }}>
                  {activeReq.status === "PENDING"
                    ? "Chọn một phòng trống phù hợp ở danh sách bên phải để xác nhận duyệt."
                    : "Yêu cầu này hiện không ở trạng thái chờ duyệt."}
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
                {selectedRoom && activeReq.status === "PENDING" && (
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
              </div>
            </div>
          )
        }
      >
        {activeReq && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left Column: Request Dossier + Audit Timeline + Revision Form */}
            <div className="space-y-4 lg:col-span-5">
              <div
                className="rounded-2xl border p-4 space-y-3"
                style={{
                  backgroundColor: "var(--rs-surface-2)",
                  borderColor: "var(--rs-border)",
                }}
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
                          {FEATURE_LABEL_MAP[f] ?? f}
                        </span>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Approved Result Summary */}
              {reqDetail?.roomChange && (
                <div
                  className="rounded-2xl border p-4"
                  style={{
                    backgroundColor: "var(--rs-emerald-soft)",
                    borderColor: "var(--rs-emerald-border)",
                  }}
                >
                  <p className="text-xs font-bold uppercase" style={{ color: "var(--rs-emerald)" }}>
                    Quyết định đã áp dụng
                  </p>
                  <p className="mt-1 font-mono text-base font-bold" style={{ color: "var(--rs-text)" }}>
                    {reqDetail.roomChange.old_room_code} → {reqDetail.roomChange.new_room_code}
                  </p>
                </div>
              )}

              {/* Revision Request Action */}
              {activeReq.status === "PENDING" && (
                <div
                  className="rounded-2xl border p-4"
                  style={{
                    backgroundColor: "var(--rs-surface-2)",
                    borderColor: "var(--rs-border)",
                  }}
                >
                  {showRevisionForm ? (
                    <form onSubmit={handleRequestRevision} className="space-y-3">
                      <label
                        htmlFor="coord-rev-comment"
                        className="block text-xs font-bold uppercase"
                        style={{ color: "var(--rs-rose)" }}
                      >
                        Lý do yêu cầu giảng viên bổ sung *
                      </label>
                      <textarea
                        id="coord-rev-comment"
                        required
                        minLength={3}
                        rows={3}
                        value={revisionComment}
                        onChange={(e) => setRevisionComment(e.target.value)}
                        placeholder="Ví dụ: Vui lòng xác nhận rõ nhu cầu âm thanh hoặc phòng máy tính..."
                        className="rs-input w-full rounded-xl p-3 text-sm"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowRevisionForm(false)}
                          className="min-h-10 rounded-xl border px-3 py-1.5 text-xs font-semibold"
                          style={{
                            borderColor: "var(--rs-border)",
                            color: "var(--rs-text-secondary)",
                          }}
                        >
                          Hủy
                        </button>
                        <button
                          type="submit"
                          disabled={submitting}
                          className="min-h-10 rounded-xl px-4 py-1.5 text-xs font-semibold text-white"
                          style={{ backgroundColor: "var(--rs-rose)" }}
                        >
                          Gửi yêu cầu bổ sung
                        </button>
                      </div>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowRevisionForm(true)}
                      className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-opacity hover:opacity-90"
                      style={{
                        backgroundColor: "var(--rs-rose-soft)",
                        borderColor: "var(--rs-rose-border)",
                        color: "var(--rs-rose)",
                      }}
                    >
                      <MessageSquareWarning className="h-4 w-4" aria-hidden="true" />
                      <span>Yêu cầu giảng viên bổ sung thông tin</span>
                    </button>
                  )}
                </div>
              )}

              {/* Audit Timeline */}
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
                        style={{
                          backgroundColor: "var(--rs-surface-2)",
                          borderColor: "var(--rs-border)",
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold" style={{ color: "var(--rs-text)" }}>
                            {ev.actor_name} ({ev.action})
                          </span>
                          <span className="font-mono text-[10px]" style={{ color: "var(--rs-text-muted)" }}>
                            {ev.created_at.slice(0, 16).replace("T", " ")}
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

            {/* Right Column: Ranked Eligible Rooms */}
            <div className="space-y-4 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-2 text-sm font-bold" style={{ color: "var(--rs-text)" }}>
                    <Sparkles className="h-4 w-4" style={{ color: "var(--rs-cyan)" }} />
                    <span>Phòng trống phù hợp — Xếp hạng Best-fit</span>
                  </h3>
                  <p className="text-xs" style={{ color: "var(--rs-text-muted)" }}>
                    Đã lọc cứng: cùng cơ sở, đang hoạt động, ≥ {activeReq.student_count} chỗ, đủ thiết bị & không trùng giờ
                  </p>
                </div>
                {activeReq.status === "PENDING" && (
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

              {activeReq.status !== "PENDING" ? (
                <div
                  className="rounded-2xl border border-dashed p-8 text-center text-sm"
                  style={{ borderColor: "var(--rs-border)", color: "var(--rs-text-muted)" }}
                >
                  Yêu cầu đang ở trạng thái <strong>{activeReq.status}</strong> — chỉ tra cứu & duyệt phòng khi trạng thái là PENDING.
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
                  Không tìm thấy phòng phù hợp điều kiện (cùng cơ sở, đủ sức chứa, đủ thiết bị và không trùng giờ). Bạn có thể yêu cầu giảng viên bổ sung hoặc điều chỉnh.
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
                          backgroundColor: isSelected
                            ? "var(--rs-primary-soft)"
                            : "var(--rs-surface-2)",
                          borderColor: isSelected
                            ? "var(--rs-primary)"
                            : "var(--rs-border)",
                          boxShadow: isSelected ? "var(--rs-primary-glow)" : "none",
                        }}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className="rounded-md px-2 py-0.5 font-mono text-[11px] font-bold"
                                style={{
                                  backgroundColor:
                                    idx === 0 ? "var(--rs-emerald-soft)" : "var(--rs-surface)",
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
                              style={{
                                color:
                                  room.extraSeats === 0
                                    ? "var(--rs-emerald)"
                                    : "var(--rs-text-muted)",
                              }}
                            >
                              {room.extraSeats === 0
                                ? "Vừa khít 100%"
                                : `Dư +${room.extraSeats} chỗ`}
                            </p>
                          </div>
                        </div>

                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {room.sameBuilding && (
                            <span
                              className="rounded-lg px-2 py-0.5 text-[11px] font-semibold"
                              style={{
                                backgroundColor: "var(--rs-emerald-soft)",
                                color: "var(--rs-emerald)",
                              }}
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
