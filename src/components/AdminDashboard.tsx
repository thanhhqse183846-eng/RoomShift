"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Building2,
  DoorOpen,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  Trash2,
  Wrench,
} from "lucide-react";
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

export function AdminDashboard() {
  const [tab, setTab] = useState<"facilities" | "maintenance">("facilities");
  const [campuses, setCampuses] = useState<AdminCampus[]>([]);
  const [rooms, setRooms] = useState<AdminRoom[]>([]);
  const [maintenances, setMaintenances] = useState<MaintenanceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "error" | "success"; text: string } | null>(null);

  const [filterCampus, setFilterCampus] = useState("");

  // Campus modal state
  const [editingCampus, setEditingCampus] = useState<AdminCampus | null>(null);
  const [campusName, setCampusName] = useState("");
  const [campusAddress, setCampusAddress] = useState("");
  const campusDialogRef = useRef<HTMLDialogElement>(null);

  // Room modal state
  const [editingRoom, setEditingRoom] = useState<AdminRoom | null>(null);
  const [roomCode, setRoomCode] = useState("");
  const [roomCampusId, setRoomCampusId] = useState("");
  const [roomBuilding, setRoomBuilding] = useState("");
  const [roomFloor, setRoomFloor] = useState("");
  const [roomCapacity, setRoomCapacity] = useState("40");
  const [roomFeatures, setRoomFeatures] = useState<string[]>(["PROJECTOR"]);
  const roomDialogRef = useRef<HTMLDialogElement>(null);

  // Maintenance form state (US-23)
  const [maintRoomId, setMaintRoomId] = useState("");
  const [maintStart, setMaintStart] = useState("2026-12-02T07:30");
  const [maintEnd, setMaintEnd] = useState("2026-12-02T09:30");
  const [maintReason, setMaintReason] = useState("");
  const [overlapWarning, setOverlapWarning] = useState<{
    message: string;
    affectedSessions: AffectedSession[];
  } | null>(null);

  const [submitting, setSubmitting] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cmpRes, rmRes, mntRes] = await Promise.all([
        fetch("/api/admin/campuses"),
        fetch("/api/admin/rooms"),
        fetch("/api/admin/maintenances"),
      ]);
      if (!cmpRes.ok || !rmRes.ok || !mntRes.ok) {
        throw new Error("Không thể tải dữ liệu quản trị phòng và lịch bảo trì");
      }
      const [cmpData, rmData, mntData] = await Promise.all([
        cmpRes.json(),
        rmRes.json(),
        mntRes.json(),
      ]);
      setCampuses(cmpData.campuses ?? []);
      setRooms(rmData.rooms ?? []);
      setMaintenances(mntData.maintenances ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đã xảy ra lỗi");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  function openCampusModal(campus?: AdminCampus) {
    setEditingCampus(campus ?? null);
    setCampusName(campus?.name ?? "");
    setCampusAddress(campus?.address ?? "");
    setFeedback(null);
    campusDialogRef.current?.showModal();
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
      campusDialogRef.current?.close();
      setFeedback({ type: "success", text: editingCampus ? "Đã cập nhật cơ sở." : "Đã thêm cơ sở mới." });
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
      text: campus.is_active === 1 ? `Đã vô hiệu hóa cơ sở ${campus.name}.` : `Đã kích hoạt lại cơ sở ${campus.name}.`,
    });
    await loadAll();
  }

  function openRoomModal(room?: AdminRoom) {
    setEditingRoom(room ?? null);
    setRoomCode(room?.code ?? "");
    setRoomCampusId(room?.campus_id ?? campuses.find((c) => c.is_active === 1)?.id ?? "");
    setRoomBuilding(room?.building ?? "");
    setRoomFloor(room?.floor ?? "");
    setRoomCapacity(String(room?.capacity ?? 40));
    setRoomFeatures(room ? room.features.map((f) => f.feature_code) : ["PROJECTOR"]);
    setFeedback(null);
    roomDialogRef.current?.showModal();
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
      roomDialogRef.current?.close();
      setFeedback({ type: "success", text: editingRoom ? "Đã cập nhật phòng học." : "Đã thêm phòng học mới." });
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
      text: room.is_active === 1 ? `Đã vô hiệu hóa phòng ${room.code}.` : `Đã kích hoạt lại phòng ${room.code}.`,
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
    setRoomFeatures((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));
  }

  const visibleRooms = filterCampus ? rooms.filter((r) => r.campus_id === filterCampus) : rooms;

  if (loading) {
    return (
      <div role="status" className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-600">
        Đang tải dữ liệu quản trị cơ sở vật chất...
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-rose-900">
        <p className="font-semibold">{error}</p>
        <button
          type="button"
          onClick={() => void loadAll()}
          className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg bg-rose-700 px-4 py-2 text-sm font-semibold text-white"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Thử lại
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab("facilities")}
            className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold ${
              tab === "facilities"
                ? "bg-blue-600 text-white"
                : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <Building2 className="h-4 w-4" aria-hidden="true" />
            Cơ sở, Phòng & Thiết bị
          </button>
          <button
            type="button"
            onClick={() => setTab("maintenance")}
            className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold ${
              tab === "maintenance"
                ? "bg-blue-600 text-white"
                : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <Wrench className="h-4 w-4" aria-hidden="true" />
            Lịch bảo trì phòng ({maintenances.length})
          </button>
        </div>

        <button
          type="button"
          onClick={() => void loadAll()}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Làm mới
        </button>
      </div>

      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`rounded-xl border p-3 text-sm font-medium ${
            feedback.type === "error"
              ? "border-rose-200 bg-rose-50 text-rose-900"
              : "border-emerald-200 bg-emerald-50 text-emerald-900"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {tab === "facilities" && (
        <div className="space-y-8">
          {/* Campuses */}
          <section aria-labelledby="adm-campuses-heading" className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 id="adm-campuses-heading" className="flex items-center gap-2 text-lg font-bold text-slate-900">
                <Building2 className="h-5 w-5 text-blue-600" aria-hidden="true" />
                Danh sách cơ sở ({campuses.length})
              </h2>
              <button
                type="button"
                onClick={() => openCampusModal()}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Thêm cơ sở
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {campuses.map((cmp) => (
                <article
                  key={cmp.id}
                  className={`rounded-xl border p-4 shadow-sm ${
                    cmp.is_active === 1 ? "border-slate-200 bg-white" : "border-slate-200 bg-slate-100 opacity-80"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-slate-900">{cmp.name}</h3>
                      <p className="text-xs text-slate-600">{cmp.address}</p>
                      <p className="mt-1 text-xs text-slate-500">
                        Phòng hoạt động: {cmp.active_room_count}/{cmp.total_room_count}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        cmp.is_active === 1
                          ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {cmp.is_active === 1 ? "Hoạt động" : "Đã vô hiệu hóa"}
                    </span>
                  </div>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      onClick={() => openCampusModal(cmp)}
                      className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      Sửa
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleCampusActive(cmp)}
                      className={`inline-flex min-h-9 items-center gap-1 rounded-lg border px-3 py-1 text-xs font-semibold ${
                        cmp.is_active === 1
                          ? "border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100"
                          : "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                      }`}
                    >
                      <Power className="h-3.5 w-3.5" aria-hidden="true" />
                      {cmp.is_active === 1 ? "Vô hiệu hóa" : "Kích hoạt lại"}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>

          {/* Rooms */}
          <section aria-labelledby="adm-rooms-heading" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="adm-rooms-heading" className="flex items-center gap-2 text-lg font-bold text-slate-900">
                <DoorOpen className="h-5 w-5 text-blue-600" aria-hidden="true" />
                Danh sách phòng học & thiết bị ({visibleRooms.length})
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Lọc phòng theo cơ sở"
                  value={filterCampus}
                  onChange={(e) => setFilterCampus(e.target.value)}
                  className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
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
                  onClick={() => openRoomModal()}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Thêm phòng
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {visibleRooms.map((room) => (
                <article
                  key={room.id}
                  className={`rounded-xl border p-4 shadow-sm ${
                    room.is_active === 1 ? "border-slate-200 bg-white" : "border-slate-200 bg-slate-100 opacity-80"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-slate-900">
                        {room.code} • {room.capacity} chỗ
                      </h3>
                      <p className="text-xs text-slate-600">
                        {room.campus_name} — {room.building}, {room.floor}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        room.is_active === 1
                          ? "border border-emerald-200 bg-emerald-50 text-emerald-800"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {room.is_active === 1 ? "Hoạt động" : "Vô hiệu hóa"}
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {room.features.length === 0 ? (
                      <span className="text-xs text-slate-400">Chưa gắn thiết bị</span>
                    ) : (
                      room.features.map((f) => (
                        <span
                          key={f.feature_code}
                          className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                        >
                          {f.feature_label}
                        </span>
                      ))
                    )}
                  </div>

                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      onClick={() => openRoomModal(room)}
                      className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      Sửa
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleRoomActive(room)}
                      className={`inline-flex min-h-9 items-center gap-1 rounded-lg border px-3 py-1 text-xs font-semibold ${
                        room.is_active === 1
                          ? "border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100"
                          : "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                      }`}
                    >
                      <Power className="h-3.5 w-3.5" aria-hidden="true" />
                      {room.is_active === 1 ? "Vô hiệu hóa" : "Kích hoạt lại"}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>
      )}

      {tab === "maintenance" && (
        <div className="space-y-6">
          <section aria-labelledby="adm-maint-create" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 id="adm-maint-create" className="mb-3 flex items-center gap-2 text-base font-bold text-slate-900">
              <Wrench className="h-4 w-4 text-blue-600" aria-hidden="true" />
              Tạo lịch bảo trì phòng
            </h2>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitMaintenance(false);
              }}
              className="grid grid-cols-1 gap-3 sm:grid-cols-2"
            >
              <div>
                <label htmlFor="mnt-room" className="mb-1 block text-xs font-medium text-slate-700">
                  Phòng học <span className="text-rose-600">*</span>
                </label>
                <select
                  id="mnt-room"
                  required
                  value={maintRoomId}
                  onChange={(e) => {
                    setMaintRoomId(e.target.value);
                    setOverlapWarning(null);
                  }}
                  className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Chọn phòng...</option>
                  {rooms
                    .filter((r) => r.is_active === 1)
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.code} ({r.campus_name} — {r.building}, {r.floor})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label htmlFor="mnt-reason" className="mb-1 block text-xs font-medium text-slate-700">
                  Lý do bảo trì <span className="text-rose-600">*</span>
                </label>
                <input
                  id="mnt-reason"
                  required
                  minLength={3}
                  value={maintReason}
                  onChange={(e) => setMaintReason(e.target.value)}
                  placeholder="VD: Bảo trì máy chiếu & hệ thống điều hòa"
                  className="min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label htmlFor="mnt-start" className="mb-1 block text-xs font-medium text-slate-700">
                  Bắt đầu <span className="text-rose-600">*</span>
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
                  className="min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label htmlFor="mnt-end" className="mb-1 block text-xs font-medium text-slate-700">
                  Kết thúc <span className="text-rose-600">*</span>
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
                  className="min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {submitting ? "Đang kiểm tra..." : "Tạo lịch bảo trì"}
                </button>
              </div>
            </form>

            {overlapWarning && (
              <div
                role="alert"
                className="mt-4 space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
                  <div>
                    <p className="font-bold">{overlapWarning.message}</p>
                    <p className="mt-1 text-xs text-amber-900">Danh sách buổi học bị ảnh hưởng:</p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs">
                      {overlapWarning.affectedSessions.map((ses) => (
                        <li key={ses.id}>
                          <strong>{ses.class_code}</strong> ({ses.class_name}) — GV: {ses.lecturer_name} •{" "}
                          {formatDate(ses.start_time)} ({formatTimeRange(ses.start_time, ses.end_time)})
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void submitMaintenance(true)}
                    className="min-h-10 rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
                  >
                    Vẫn lưu lịch bảo trì
                  </button>
                  <button
                    type="button"
                    onClick={() => setOverlapWarning(null)}
                    className="min-h-10 rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900"
                  >
                    Hủy để chọn khung giờ khác
                  </button>
                </div>
              </div>
            )}
          </section>

          <section aria-labelledby="adm-maint-list" className="space-y-3">
            <h2 id="adm-maint-list" className="text-base font-bold text-slate-900">
              Lịch bảo trì đang áp dụng ({maintenances.length})
            </h2>
            {maintenances.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
                Chưa có lịch bảo trì phòng nào.
              </div>
            ) : (
              <div className="space-y-2">
                {maintenances.map((m) => (
                  <div
                    key={m.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center"
                  >
                    <div className="space-y-0.5">
                      <p className="font-bold text-slate-900">
                        Phòng {m.room_code} • {m.campus_name} ({m.building}, {m.floor})
                      </p>
                      <p className="text-sm text-slate-700">
                        Thời gian: <strong>{formatDateTime(m.start_time)}</strong> →{" "}
                        <strong>{formatDateTime(m.end_time)}</strong>
                      </p>
                      <p className="text-xs text-slate-600">
                        Lý do: {m.reason} • Tạo bởi: {m.created_by_name}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCancelMaintenance(m.id)}
                      className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Hủy bảo trì
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Campus Create/Edit Dialog */}
      <dialog
        ref={campusDialogRef}
        aria-labelledby="adm-campus-dlg-title"
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <form onSubmit={handleSaveCampus} className="space-y-4">
          <h2 id="adm-campus-dlg-title" className="text-lg font-bold text-slate-900">
            {editingCampus ? "Cập nhật cơ sở" : "Thêm cơ sở mới"}
          </h2>
          <div>
            <label htmlFor="cmp-name" className="mb-1 block text-sm font-medium text-slate-700">
              Tên cơ sở <span className="text-rose-600">*</span>
            </label>
            <input
              id="cmp-name"
              required
              minLength={2}
              value={campusName}
              onChange={(e) => setCampusName(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="cmp-addr" className="mb-1 block text-sm font-medium text-slate-700">
              Địa chỉ <span className="text-rose-600">*</span>
            </label>
            <input
              id="cmp-addr"
              required
              minLength={3}
              value={campusAddress}
              onChange={(e) => setCampusAddress(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => campusDialogRef.current?.close()}
              className="min-h-10 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-10 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white"
            >
              Lưu
            </button>
          </div>
        </form>
      </dialog>

      {/* Room Create/Edit Dialog */}
      <dialog
        ref={roomDialogRef}
        aria-labelledby="adm-room-dlg-title"
        className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <form onSubmit={handleSaveRoom} className="space-y-4">
          <h2 id="adm-room-dlg-title" className="text-lg font-bold text-slate-900">
            {editingRoom ? "Cập nhật phòng học" : "Thêm phòng học mới"}
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="rm-code" className="mb-1 block text-xs font-medium text-slate-700">
                Mã phòng <span className="text-rose-600">*</span>
              </label>
              <input
                id="rm-code"
                required
                minLength={2}
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value)}
                placeholder="VD: A3.101"
                className="min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="rm-cap" className="mb-1 block text-xs font-medium text-slate-700">
                Sức chứa <span className="text-rose-600">*</span>
              </label>
              <input
                id="rm-cap"
                type="number"
                required
                min={1}
                max={2000}
                value={roomCapacity}
                onChange={(e) => setRoomCapacity(e.target.value)}
                className="min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="rm-campus" className="mb-1 block text-xs font-medium text-slate-700">
                Cơ sở <span className="text-rose-600">*</span>
              </label>
              <select
                id="rm-campus"
                required
                value={roomCampusId}
                onChange={(e) => setRoomCampusId(e.target.value)}
                className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Chọn cơ sở...</option>
                {campuses
                  .filter((c) => c.is_active === 1 || c.id === roomCampusId)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label htmlFor="rm-bldg" className="mb-1 block text-xs font-medium text-slate-700">
                Tòa nhà <span className="text-rose-600">*</span>
              </label>
              <input
                id="rm-bldg"
                required
                value={roomBuilding}
                onChange={(e) => setRoomBuilding(e.target.value)}
                placeholder="VD: Tòa A3"
                className="min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="rm-floor" className="mb-1 block text-xs font-medium text-slate-700">
                Tầng <span className="text-rose-600">*</span>
              </label>
              <input
                id="rm-floor"
                required
                value={roomFloor}
                onChange={(e) => setRoomFloor(e.target.value)}
                placeholder="VD: Tầng 1"
                className="min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <fieldset>
            <legend className="mb-1.5 text-xs font-medium text-slate-700">Thiết bị phòng học</legend>
            <div className="flex flex-wrap gap-2">
              {FEATURE_OPTIONS.map((opt) => (
                <label
                  key={opt.code}
                  className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                >
                  <input
                    type="checkbox"
                    checked={roomFeatures.includes(opt.code)}
                    onChange={() => toggleRoomFeature(opt.code)}
                  />
                  {opt.label}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => roomDialogRef.current?.close()}
              className="min-h-10 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-10 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white"
            >
              Lưu phòng
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}

