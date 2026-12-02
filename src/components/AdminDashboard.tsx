"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  DoorOpen,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Wrench,
} from "lucide-react";
import { AppShell, type NavItem } from "./AppShell";
import type { AuthUser } from "./LoginView";
import { SlideOverDrawer } from "./SlideOverDrawer";
import { FEATURE_OPTIONS, formatDate, formatDateTime, formatTimeRange } from "@/lib/format";

interface AdminCampus {
  id: string;
  name: string;
  address: string;
  is_active: number;
  active_room_count: number;
  total_room_count: number;
}

interface AdminRoom {
  id: string;
  code: string;
  campus_id: string;
  campus_name: string;
  building: string;
  floor: string;
  capacity: number;
  is_active: number;
  features: Array<{ feature_code: string; feature_label: string }>;
}

interface MaintenanceItem {
  id: string;
  room_id: string;
  room_code: string;
  building: string;
  floor: string;
  campus_name: string;
  start_time: string;
  end_time: string;
  reason: string;
  created_by_name: string;
  created_at: string;
}

interface AffectedSession {
  id: string;
  class_code: string;
  class_name: string;
  lecturer_name: string;
  start_time: string;
  end_time: string;
}

export function AdminDashboard({
  user,
  onLogout,
}: {
  user: AuthUser;
  onLogout: () => void;
}) {
  const [activeNav, setActiveNav] = useState("facilities");
  const [campuses, setCampuses] = useState<AdminCampus[]>([]);
  const [rooms, setRooms] = useState<AdminRoom[]>([]);
  const [maintenances, setMaintenances] = useState<MaintenanceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "error" | "success"; text: string } | null>(null);

  const [filterCampus, setFilterCampus] = useState("");
  const [allowReject, setAllowReject] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Campus Drawer
  const [campusDrawerOpen, setCampusDrawerOpen] = useState(false);
  const [editingCampus, setEditingCampus] = useState<AdminCampus | null>(null);
  const [campusName, setCampusName] = useState("");
  const [campusAddress, setCampusAddress] = useState("");

  // Room Drawer
  const [roomDrawerOpen, setRoomDrawerOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<AdminRoom | null>(null);
  const [roomCode, setRoomCode] = useState("");
  const [roomCampusId, setRoomCampusId] = useState("");
  const [roomBuilding, setRoomBuilding] = useState("");
  const [roomFloor, setRoomFloor] = useState("");
  const [roomCapacity, setRoomCapacity] = useState("40");
  const [roomFeatures, setRoomFeatures] = useState<string[]>(["PROJECTOR"]);

  // Maintenance form (US-23)
  const [maintRoomId, setMaintRoomId] = useState("");
  const [maintStart, setMaintStart] = useState("2026-12-02T07:30");
  const [maintEnd, setMaintEnd] = useState("2026-12-02T09:30");
  const [maintReason, setMaintReason] = useState("");
  const [overlapWarning, setOverlapWarning] = useState<{
    message: string;
    affectedSessions: AffectedSession[];
  } | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cmpRes, rmRes, mntRes, setRes] = await Promise.all([
        fetch("/api/admin/campuses"),
        fetch("/api/admin/rooms"),
        fetch("/api/admin/maintenances"),
        fetch("/api/admin/settings"),
      ]);
      if (!cmpRes.ok || !rmRes.ok || !mntRes.ok) {
        throw new Error("Không thể tải dữ liệu quản trị phòng và lịch bảo trì");
      }
      const [cmpData, rmData, mntData, setData] = await Promise.all([
        cmpRes.json(),
        rmRes.json(),
        mntRes.json(),
        setRes.ok ? setRes.json() : Promise.resolve({ settings: { allowReject: true } }),
      ]);
      setCampuses(cmpData.campuses ?? []);
      setRooms(rmData.rooms ?? []);
      setMaintenances(mntData.maintenances ?? []);
      setAllowReject(Boolean(setData.settings?.allowReject ?? true));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đã xảy ra lỗi");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const activeRoomsCount = useMemo(() => rooms.filter((r) => r.is_active === 1).length, [rooms]);
  const visibleRooms = useMemo(
    () => (filterCampus ? rooms.filter((r) => r.campus_id === filterCampus) : rooms),
    [rooms, filterCampus]
  );

  const navItems: NavItem[] = [
    { id: "facilities", label: "Cơ sở & Phòng học", icon: Building2, badge: rooms.length },
    { id: "maintenance", label: "Lịch bảo trì", icon: Wrench, badge: maintenances.length },
  ];

  function openCampusDrawer(campus?: AdminCampus) {
    setEditingCampus(campus ?? null);
    setCampusName(campus?.name ?? "");
    setCampusAddress(campus?.address ?? "");
    setFeedback(null);
    setCampusDrawerOpen(true);
  }

  async function handleSaveCampus(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const url = editingCampus ? `/api/admin/campuses/${editingCampus.id}` : "/api/admin/campuses";
      const method = editingCampus ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: campusName, address: campusAddress }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: data.error ?? "Không thể lưu cơ sở" });
        return;
      }
      setCampusDrawerOpen(false);
      setFeedback({
        type: "success",
        text: editingCampus ? "Đã cập nhật cơ sở." : "Đã thêm cơ sở mới.",
      });
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleCampusActive(campus: AdminCampus) {
    setFeedback(null);
    const res =
      campus.is_active === 1
        ? await fetch(`/api/admin/campuses/${campus.id}`, { method: "DELETE" })
        : await fetch(`/api/admin/campuses/${campus.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ isActive: true }),
          });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "error", text: data.error ?? "Không thể thay đổi trạng thái cơ sở" });
      return;
    }
    setFeedback({
      type: "success",
      text:
        campus.is_active === 1
          ? `Đã vô hiệu hóa cơ sở ${campus.name}.`
          : `Đã kích hoạt lại cơ sở ${campus.name}.`,
    });
    await loadAll();
  }

  function openRoomDrawer(room?: AdminRoom) {
    setEditingRoom(room ?? null);
    setRoomCode(room?.code ?? "");
    setRoomCampusId(room?.campus_id ?? campuses.find((c) => c.is_active === 1)?.id ?? "");
    setRoomBuilding(room?.building ?? "");
    setRoomFloor(room?.floor ?? "");
    setRoomCapacity(String(room?.capacity ?? 40));
    setRoomFeatures(room ? room.features.map((f) => f.feature_code) : ["PROJECTOR"]);
    setFeedback(null);
    setRoomDrawerOpen(true);
  }

  async function handleSaveRoom(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const url = editingRoom ? `/api/admin/rooms/${editingRoom.id}` : "/api/admin/rooms";
      const method = editingRoom ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: roomCode,
          campusId: roomCampusId,
          building: roomBuilding,
          floor: roomFloor,
          capacity: Number(roomCapacity),
          features: roomFeatures,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: data.error ?? "Không thể lưu phòng học" });
        return;
      }
      setRoomDrawerOpen(false);
      setFeedback({
        type: "success",
        text: editingRoom ? "Đã cập nhật phòng học." : "Đã thêm phòng học mới.",
      });
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleRoomActive(room: AdminRoom) {
    setFeedback(null);
    const res =
      room.is_active === 1
        ? await fetch(`/api/admin/rooms/${room.id}`, { method: "DELETE" })
        : await fetch(`/api/admin/rooms/${room.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ isActive: true }),
          });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "error", text: data.error ?? "Không thể thay đổi trạng thái phòng" });
      return;
    }
    setFeedback({
      type: "success",
      text:
        room.is_active === 1
          ? `Đã vô hiệu hóa phòng ${room.code}.`
          : `Đã kích hoạt lại phòng ${room.code}.`,
    });
    await loadAll();
  }

  async function submitMaintenance(confirmOverlap: boolean) {
    setSubmitting(true);
    setFeedback(null);
    try {
      const startIso = maintStart.length === 16 ? `${maintStart}:00+07:00` : maintStart;
      const endIso = maintEnd.length === 16 ? `${maintEnd}:00+07:00` : maintEnd;
      const res = await fetch("/api/admin/maintenances", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId: maintRoomId,
          startTime: startIso,
          endTime: endIso,
          reason: maintReason,
          confirmOverlap,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: data.error ?? "Không thể tạo lịch bảo trì" });
        return;
      }
      if (!data.created && data.warning) {
        setOverlapWarning({
          message: data.message,
          affectedSessions: data.affectedSessions ?? [],
        });
        return;
      }
      setOverlapWarning(null);
      setMaintReason("");
      setFeedback({ type: "success", text: data.message ?? "Đã lưu lịch bảo trì." });
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelMaintenance(id: string) {
    setFeedback(null);
    const res = await fetch(`/api/admin/maintenances/${id}`, { method: "DELETE" });
    if (res.ok) {
      setFeedback({ type: "success", text: "Đã hủy lịch bảo trì." });
      await loadAll();
    }
  }

  function toggleRoomFeature(code: string) {
    setRoomFeatures((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  }

  async function handleToggleAllowReject() {
    setFeedback(null);
    const next = !allowReject;
    const res = await fetch("/api/admin/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ allowReject: next }),
    });
    if (res.ok) {
      setAllowReject(next);
      setFeedback({
        type: "success",
        text: next
          ? "Đã bật cho phép Điều phối viên từ chối yêu cầu (REJECTED)."
          : "Đã tắt chức năng từ chối yêu cầu (nút Từ chối bị ẩn và API trả 403).",
      });
    }
  }

  return (
    <AppShell
      user={user}
      navItems={navItems}
      activeNav={activeNav}
      onSelectNav={setActiveNav}
      pageTitle="Trung tâm Quản trị Hạ tầng (Admin)"
      pageSubtitle="Quản lý cơ sở, phòng học, thiết bị, bảo trì & chính sách vận hành"
      onRefresh={() => void loadAll()}
      refreshing={loading}
      onLogout={onLogout}
    >
      <div className="space-y-6">
        {/* RBAC Separation & Reject Policy Toggle Banner (US-15 / US-22) */}
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs"
          style={{
            backgroundColor: "var(--rs-surface)",
            borderColor: "var(--rs-border)",
            color: "var(--rs-text-secondary)",
          }}
        >
          <span className="inline-flex items-center gap-2 font-semibold">
            <ShieldAlert className="h-4 w-4 shrink-0" style={{ color: "var(--rs-amber)" }} />
            <span>
              Tách biệt thẩm quyền: Admin không có quyền duyệt yêu cầu đổi phòng.
            </span>
          </span>
          <button
            type="button"
            onClick={() => void handleToggleAllowReject()}
            className="inline-flex min-h-8 items-center gap-2 rounded-xl border px-3 py-1 text-xs font-semibold transition-all"
            style={{
              backgroundColor: allowReject ? "var(--rs-emerald-soft)" : "var(--rs-surface-2)",
              borderColor: allowReject ? "var(--rs-emerald-border)" : "var(--rs-border)",
              color: allowReject ? "var(--rs-emerald)" : "var(--rs-text-muted)",
            }}
          >
            <span>Từ chối yêu cầu (US-15): {allowReject ? "ĐANG BẬT" : "ĐANG TẮT"}</span>
          </button>
        </div>

        {feedback && (
          <div
            role={feedback.type === "error" ? "alert" : "status"}
            className="animate-rs-scale flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-sm font-semibold"
            style={{
              backgroundColor:
                feedback.type === "error" ? "var(--rs-rose-soft)" : "var(--rs-emerald-soft)",
              borderColor:
                feedback.type === "error" ? "var(--rs-rose-border)" : "var(--rs-emerald-border)",
              color: feedback.type === "error" ? "var(--rs-rose)" : "var(--rs-emerald)",
            }}
          >
            {feedback.type === "error" ? (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Bento KPI Row */}
        <section aria-label="Tổng quan hạ tầng" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {[
            { label: "Tổng cơ sở", value: campuses.length, color: "var(--rs-primary)", bg: "var(--rs-primary-soft)", Icon: Building2 },
            { label: "Tổng phòng học", value: rooms.length, color: "var(--rs-cyan)", bg: "var(--rs-cyan-soft)", Icon: DoorOpen },
            { label: "Phòng hoạt động", value: activeRoomsCount, color: "var(--rs-emerald)", bg: "var(--rs-emerald-soft)", Icon: CheckCircle2 },
            { label: "Lịch bảo trì đang mở", value: maintenances.length, color: "var(--rs-amber)", bg: "var(--rs-amber-soft)", Icon: Wrench },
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

        {loading ? (
          <div role="status" className="space-y-4">
            <div className="rs-skeleton h-32 w-full rounded-2xl" />
            <div className="rs-skeleton h-56 w-full rounded-2xl" />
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
              onClick={() => void loadAll()}
              className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white"
              style={{ backgroundColor: "var(--rs-rose)" }}
            >
              <RefreshCw className="h-4 w-4" />
              Thử lại
            </button>
          </div>
        ) : activeNav === "facilities" ? (
          <div className="space-y-6">
            {/* Campuses Section */}
            <section className="rs-card rounded-2xl p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold" style={{ color: "var(--rs-text)" }}>
                    Danh mục Cơ sở ({campuses.length})
                  </h2>
                  <p className="text-xs" style={{ color: "var(--rs-text-muted)" }}>
                    Thêm, chỉnh sửa hoặc xóa mềm (vô hiệu hóa) cơ sở đào tạo
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openCampusDrawer()}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white transition-all hover:brightness-110"
                  style={{ backgroundColor: "var(--rs-primary)", boxShadow: "var(--rs-primary-glow)" }}
                >
                  <Plus className="h-4 w-4" />
                  <span>Thêm cơ sở</span>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {campuses.map((c) => (
                  <div
                    key={c.id}
                    className="flex flex-col justify-between gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center"
                    style={{ backgroundColor: "var(--rs-surface-2)", borderColor: "var(--rs-border)" }}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold" style={{ color: "var(--rs-text)" }}>
                          {c.name}
                        </span>
                        <span
                          className="rounded-full border px-2 py-0.5 text-[11px] font-bold"
                          style={{
                            backgroundColor: c.is_active === 1 ? "var(--rs-emerald-soft)" : "var(--rs-surface)",
                            borderColor: c.is_active === 1 ? "var(--rs-emerald-border)" : "var(--rs-border)",
                            color: c.is_active === 1 ? "var(--rs-emerald)" : "var(--rs-text-muted)",
                          }}
                        >
                          {c.is_active === 1 ? "Hoạt động" : "Vô hiệu hóa"}
                        </span>
                      </div>
                      <p className="text-xs" style={{ color: "var(--rs-text-secondary)" }}>
                        {c.address}
                      </p>
                      <p className="font-mono text-[11px]" style={{ color: "var(--rs-text-muted)" }}>
                        {c.active_room_count}/{c.total_room_count} phòng đang hoạt động
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openCampusDrawer(c)}
                        aria-label={`Sửa ${c.name}`}
                        className="flex h-9 w-9 items-center justify-center rounded-xl border"
                        style={{ backgroundColor: "var(--rs-surface)", borderColor: "var(--rs-border)", color: "var(--rs-text)" }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleCampusActive(c)}
                        aria-label={c.is_active === 1 ? `Vô hiệu hóa ${c.name}` : `Kích hoạt ${c.name}`}
                        className="flex h-9 w-9 items-center justify-center rounded-xl border"
                        style={{
                          backgroundColor: c.is_active === 1 ? "var(--rs-rose-soft)" : "var(--rs-emerald-soft)",
                          borderColor: c.is_active === 1 ? "var(--rs-rose-border)" : "var(--rs-emerald-border)",
                          color: c.is_active === 1 ? "var(--rs-rose)" : "var(--rs-emerald)",
                        }}
                      >
                        <Power className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Rooms Section */}
            <section className="rs-card rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold" style={{ color: "var(--rs-text)" }}>
                    Danh mục Phòng học & Thiết bị ({visibleRooms.length})
                  </h2>
                  <p className="text-xs" style={{ color: "var(--rs-text-muted)" }}>
                    Chặn vô hiệu hóa phòng đang có buổi học tương lai hoặc đổi phòng đã duyệt
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Lọc theo cơ sở"
                    value={filterCampus}
                    onChange={(e) => setFilterCampus(e.target.value)}
                    className="rs-input min-h-10 rounded-xl px-3 py-1.5 text-xs"
                  >
                    <option value="">Tất cả cơ sở</option>
                    {campuses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => openRoomDrawer()}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white transition-all hover:brightness-110"
                    style={{ backgroundColor: "var(--rs-primary)", boxShadow: "var(--rs-primary-glow)" }}
                  >
                    <Plus className="h-4 w-4" />
                    <span>Thêm phòng mới</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2.5">
                {visibleRooms.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-col justify-between gap-3 rounded-2xl border p-4 lg:flex-row lg:items-center"
                    style={{ backgroundColor: "var(--rs-surface-2)", borderColor: "var(--rs-border)" }}
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="rounded-md px-2.5 py-0.5 font-mono text-sm font-extrabold"
                          style={{ backgroundColor: "var(--rs-primary-soft)", color: "var(--rs-primary)" }}
                        >
                          {r.code}
                        </span>
                        <span className="font-mono text-xs font-bold" style={{ color: "var(--rs-text)" }}>
                          {r.capacity} chỗ
                        </span>
                        <span
                          className="rounded-full border px-2 py-0.5 text-[11px] font-bold"
                          style={{
                            backgroundColor: r.is_active === 1 ? "var(--rs-emerald-soft)" : "var(--rs-surface)",
                            borderColor: r.is_active === 1 ? "var(--rs-emerald-border)" : "var(--rs-border)",
                            color: r.is_active === 1 ? "var(--rs-emerald)" : "var(--rs-text-muted)",
                          }}
                        >
                          {r.is_active === 1 ? "Hoạt động" : "Ngừng hoạt động"}
                        </span>
                      </div>
                      <p className="text-xs" style={{ color: "var(--rs-text-secondary)" }}>
                        {r.campus_name} — {r.building}, {r.floor}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {r.features.map((f) => (
                          <span
                            key={f.feature_code}
                            className="rounded-lg border px-2 py-0.5 text-[11px] font-medium"
                            style={{
                              backgroundColor: "var(--rs-surface)",
                              borderColor: "var(--rs-border)",
                              color: "var(--rs-text-secondary)",
                            }}
                          >
                            {f.feature_label}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openRoomDrawer(r)}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold"
                        style={{ backgroundColor: "var(--rs-surface)", borderColor: "var(--rs-border)", color: "var(--rs-text)" }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Sửa</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleRoomActive(r)}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold"
                        style={{
                          backgroundColor: r.is_active === 1 ? "var(--rs-rose-soft)" : "var(--rs-emerald-soft)",
                          borderColor: r.is_active === 1 ? "var(--rs-rose-border)" : "var(--rs-emerald-border)",
                          color: r.is_active === 1 ? "var(--rs-rose)" : "var(--rs-emerald)",
                        }}
                      >
                        <Power className="h-3.5 w-3.5" />
                        <span>{r.is_active === 1 ? "Vô hiệu hóa" : "Kích hoạt"}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        ) : (
          /* Maintenance Scheduler & Conflict Detection (US-23) */
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section className="rs-card rounded-2xl p-5 lg:col-span-5">
              <h2 className="flex items-center gap-2 text-base font-bold" style={{ color: "var(--rs-text)" }}>
                <Wrench className="h-4 w-4" style={{ color: "var(--rs-amber)" }} />
                <span>Lên lịch bảo trì phòng (US-23)</span>
              </h2>
              <p className="mt-1 text-xs" style={{ color: "var(--rs-text-muted)" }}>
                Phòng đang bảo trì sẽ tự động loại khỏi tra cứu phòng trống của Điều phối viên.
              </p>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitMaintenance(false);
                }}
                className="mt-4 space-y-4"
              >
                <div>
                  <label htmlFor="mnt-room" className="mb-1 block text-xs font-semibold uppercase" style={{ color: "var(--rs-text-secondary)" }}>
                    Chọn phòng *
                  </label>
                  <select
                    id="mnt-room"
                    required
                    value={maintRoomId}
                    onChange={(e) => {
                      setMaintRoomId(e.target.value);
                      setOverlapWarning(null);
                    }}
                    className="rs-input min-h-11 w-full rounded-xl px-3 py-2 text-sm"
                  >
                    <option value="">-- Chọn phòng cần bảo trì --</option>
                    {rooms
                      .filter((r) => r.is_active === 1)
                      .map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.code} ({r.campus_name} — {r.building}, {r.floor})
                        </option>
                      ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="mnt-start" className="mb-1 block text-xs font-semibold uppercase" style={{ color: "var(--rs-text-secondary)" }}>
                      Bắt đầu *
                    </label>
                    <input
                      id="mnt-start"
                      type="datetime-local"
                      required
                      value={maintStart}
                      onChange={(e) => {
                        setMaintStart(e.target.value);
                        setOverlapWarning(null);
                      }}
                      className="rs-input min-h-11 w-full rounded-xl px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="mnt-end" className="mb-1 block text-xs font-semibold uppercase" style={{ color: "var(--rs-text-secondary)" }}>
                      Kết thúc *
                    </label>
                    <input
                      id="mnt-end"
                      type="datetime-local"
                      required
                      value={maintEnd}
                      onChange={(e) => {
                        setMaintEnd(e.target.value);
                        setOverlapWarning(null);
                      }}
                      className="rs-input min-h-11 w-full rounded-xl px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="mnt-reason" className="mb-1 block text-xs font-semibold uppercase" style={{ color: "var(--rs-text-secondary)" }}>
                    Lý do bảo trì *
                  </label>
                  <textarea
                    id="mnt-reason"
                    required
                    minLength={3}
                    rows={3}
                    value={maintReason}
                    onChange={(e) => setMaintReason(e.target.value)}
                    placeholder="Ví dụ: Thay bóng đèn máy chiếu & bảo dưỡng điều hòa"
                    className="rs-input w-full rounded-xl p-3 text-sm"
                  />
                </div>

                {overlapWarning && (
                  <div
                    role="alert"
                    className="space-y-3 rounded-2xl border p-4"
                    style={{
                      backgroundColor: "var(--rs-amber-soft)",
                      borderColor: "var(--rs-amber-border)",
                    }}
                  >
                    <div className="flex items-start gap-2 text-xs font-bold" style={{ color: "var(--rs-amber)" }}>
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{overlapWarning.message}</span>
                    </div>
                    <ul className="space-y-1.5 text-xs" style={{ color: "var(--rs-text)" }}>
                      {overlapWarning.affectedSessions.map((s) => (
                        <li key={s.id} className="rounded-lg border px-2.5 py-1.5 font-mono" style={{ backgroundColor: "var(--rs-surface)", borderColor: "var(--rs-border)" }}>
                          <strong>{s.class_code}</strong> • {formatDate(s.start_time)}{" "}
                          {formatTimeRange(s.start_time, s.end_time)} ({s.lecturer_name})
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void submitMaintenance(true)}
                      className="inline-flex min-h-10 w-full items-center justify-center rounded-xl px-4 py-2 text-xs font-bold text-white"
                      style={{ backgroundColor: "var(--rs-amber)" }}
                    >
                      Xác nhận vẫn tạo lịch bảo trì
                    </button>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white transition-all hover:brightness-110 disabled:opacity-60"
                  style={{ backgroundColor: "var(--rs-primary)", boxShadow: "var(--rs-primary-glow)" }}
                >
                  <Plus className="h-4 w-4" />
                  <span>{submitting ? "Đang kiểm tra..." : "Kiểm tra & Lưu lịch bảo trì"}</span>
                </button>
              </form>
            </section>

            <section className="rs-card rounded-2xl p-5 space-y-4 lg:col-span-7">
              <h2 className="text-base font-bold" style={{ color: "var(--rs-text)" }}>
                Danh sách lịch bảo trì ({maintenances.length})
              </h2>

              {maintenances.length === 0 ? (
                <div className="rounded-2xl border border-dashed p-10 text-center text-sm" style={{ borderColor: "var(--rs-border)", color: "var(--rs-text-muted)" }}>
                  Chưa có lịch bảo trì phòng nào đang áp dụng.
                </div>
              ) : (
                <div className="space-y-3">
                  {maintenances.map((m) => (
                    <div
                      key={m.id}
                      className="flex flex-col justify-between gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center"
                      style={{ backgroundColor: "var(--rs-surface-2)", borderColor: "var(--rs-border)" }}
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="rounded-md px-2 py-0.5 font-mono text-xs font-extrabold"
                            style={{ backgroundColor: "var(--rs-amber-soft)", color: "var(--rs-amber)" }}
                          >
                            {m.room_code}
                          </span>
                          <span className="text-xs font-semibold" style={{ color: "var(--rs-text-secondary)" }}>
                            {m.campus_name} — {m.building}, {m.floor}
                          </span>
                        </div>
                        <p className="text-sm font-medium" style={{ color: "var(--rs-text)" }}>
                          {m.reason}
                        </p>
                        <p className="font-mono text-[11px]" style={{ color: "var(--rs-text-muted)" }}>
                          {formatDateTime(m.start_time)} → {formatDateTime(m.end_time)} • Tạo bởi {m.created_by_name}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCancelMaintenance(m.id)}
                        className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold"
                        style={{
                          backgroundColor: "var(--rs-rose-soft)",
                          borderColor: "var(--rs-rose-border)",
                          color: "var(--rs-rose)",
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Hủy lịch</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      {/* Campus Create/Edit Drawer */}
      <SlideOverDrawer
        open={campusDrawerOpen}
        onClose={() => setCampusDrawerOpen(false)}
        title={editingCampus ? `Chỉnh sửa cơ sở` : "Thêm cơ sở mới"}
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCampusDrawerOpen(false)}
              className="min-h-10 rounded-xl border px-4 py-2 text-sm font-semibold"
              style={{ backgroundColor: "var(--rs-surface-2)", borderColor: "var(--rs-border)", color: "var(--rs-text-secondary)" }}
            >
              Hủy
            </button>
            <button
              type="submit"
              form="admin-campus-form"
              disabled={submitting}
              className="min-h-10 rounded-xl px-5 py-2 text-sm font-semibold text-white"
              style={{ backgroundColor: "var(--rs-primary)" }}
            >
              {submitting ? "Đang lưu..." : "Lưu cơ sở"}
            </button>
          </div>
        }
      >
        <form id="admin-campus-form" onSubmit={handleSaveCampus} className="space-y-4">
          <div>
            <label htmlFor="cmp-name" className="mb-1.5 block text-xs font-semibold uppercase" style={{ color: "var(--rs-text-secondary)" }}>
              Tên cơ sở *
            </label>
            <input
              id="cmp-name"
              required
              minLength={2}
              value={campusName}
              onChange={(e) => setCampusName(e.target.value)}
              placeholder="Ví dụ: Cơ sở 3 - Bình Thạnh"
              className="rs-input min-h-11 w-full rounded-xl px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="cmp-addr" className="mb-1.5 block text-xs font-semibold uppercase" style={{ color: "var(--rs-text-secondary)" }}>
              Địa chỉ *
            </label>
            <textarea
              id="cmp-addr"
              required
              minLength={3}
              rows={3}
              value={campusAddress}
              onChange={(e) => setCampusAddress(e.target.value)}
              placeholder="Nhập địa chỉ cụ thể..."
              className="rs-input w-full rounded-xl p-3 text-sm"
            />
          </div>
        </form>
      </SlideOverDrawer>

      {/* Room Create/Edit Drawer */}
      <SlideOverDrawer
        open={roomDrawerOpen}
        onClose={() => setRoomDrawerOpen(false)}
        title={editingRoom ? `Chỉnh sửa phòng ${editingRoom.code}` : "Thêm phòng học mới"}
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRoomDrawerOpen(false)}
              className="min-h-10 rounded-xl border px-4 py-2 text-sm font-semibold"
              style={{ backgroundColor: "var(--rs-surface-2)", borderColor: "var(--rs-border)", color: "var(--rs-text-secondary)" }}
            >
              Hủy
            </button>
            <button
              type="submit"
              form="admin-room-form"
              disabled={submitting}
              className="min-h-10 rounded-xl px-5 py-2 text-sm font-semibold text-white"
              style={{ backgroundColor: "var(--rs-primary)" }}
            >
              {submitting ? "Đang lưu..." : "Lưu phòng học"}
            </button>
          </div>
        }
      >
        <form id="admin-room-form" onSubmit={handleSaveRoom} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="rm-code" className="mb-1 block text-xs font-semibold uppercase" style={{ color: "var(--rs-text-secondary)" }}>
                Mã phòng *
              </label>
              <input
                id="rm-code"
                required
                minLength={2}
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value)}
                placeholder="VD: A1.205"
                className="rs-input min-h-11 w-full rounded-xl px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label htmlFor="rm-cap" className="mb-1 block text-xs font-semibold uppercase" style={{ color: "var(--rs-text-secondary)" }}>
                Sức chứa *
              </label>
              <input
                id="rm-cap"
                type="number"
                min={1}
                required
                value={roomCapacity}
                onChange={(e) => setRoomCapacity(e.target.value)}
                className="rs-input min-h-11 w-full rounded-xl px-3 py-2 font-mono text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="rm-cmp" className="mb-1 block text-xs font-semibold uppercase" style={{ color: "var(--rs-text-secondary)" }}>
              Cơ sở *
            </label>
            <select
              id="rm-cmp"
              required
              value={roomCampusId}
              onChange={(e) => setRoomCampusId(e.target.value)}
              className="rs-input min-h-11 w-full rounded-xl px-3 py-2 text-sm"
            >
              <option value="">-- Chọn cơ sở --</option>
              {campuses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="rm-bld" className="mb-1 block text-xs font-semibold uppercase" style={{ color: "var(--rs-text-secondary)" }}>
                Tòa nhà *
              </label>
              <input
                id="rm-bld"
                required
                value={roomBuilding}
                onChange={(e) => setRoomBuilding(e.target.value)}
                placeholder="VD: Tòa A1"
                className="rs-input min-h-11 w-full rounded-xl px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="rm-flr" className="mb-1 block text-xs font-semibold uppercase" style={{ color: "var(--rs-text-secondary)" }}>
                Tầng *
              </label>
              <input
                id="rm-flr"
                required
                value={roomFloor}
                onChange={(e) => setRoomFloor(e.target.value)}
                placeholder="VD: Tầng 2"
                className="rs-input min-h-11 w-full rounded-xl px-3 py-2 text-sm"
              />
            </div>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold uppercase" style={{ color: "var(--rs-text-secondary)" }}>
              Thiết bị trang bị
            </legend>
            <div className="grid grid-cols-2 gap-2">
              {FEATURE_OPTIONS.map((opt) => {
                const checked = roomFeatures.includes(opt.code);
                return (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => toggleRoomFeature(opt.code)}
                    className="flex min-h-10 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold"
                    style={{
                      backgroundColor: checked ? "var(--rs-primary-soft)" : "var(--rs-surface-2)",
                      borderColor: checked ? "var(--rs-primary-border)" : "var(--rs-border)",
                      color: checked ? "var(--rs-primary)" : "var(--rs-text-secondary)",
                    }}
                  >
                    {checked && <CheckCircle2 className="h-3.5 w-3.5" />}
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>
        </form>
      </SlideOverDrawer>
    </AppShell>
  );
}
