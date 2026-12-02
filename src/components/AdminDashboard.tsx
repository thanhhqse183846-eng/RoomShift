"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Building2,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  Unlock,
  Upload,
  Users,
  Wrench,
} from "lucide-react";
import type { Role } from "@/lib/schemas";
import type { CsvEntityType } from "@/lib/admin-schemas";
import { FEATURE_OPTIONS, formatDate, formatTimeRange } from "@/lib/format";
import { AppShell } from "./AppShell";
import type { AuthUser } from "./LoginView";

export type AdminTabKey = "infrastructure" | "academics" | "users" | "analytics";

export interface CampusItem {
  id: string;
  name: string;
  address: string;
}

export interface BuildingItem {
  id: string;
  campus_id: string;
  code: string;
  name: string;
  campus_name?: string;
}

export interface FloorItem {
  id: string;
  building_id: string;
  name: string;
  floor_number: number;
  building_code?: string;
  campus_id?: string;
}

export interface RoomItem {
  id: string;
  code: string;
  campus_id: string;
  building: string;
  floor: string;
  capacity: number;
  is_active: number;
  campus_name?: string;
  features: Array<{ id: string; feature_code: string; feature_label: string }>;
}

export interface MaintenanceItem {
  id: string;
  room_id: string;
  start_time: string;
  end_time: string;
  reason: string;
  created_by: string;
  created_at: string;
  room_code?: string;
  building?: string;
  floor?: string;
  campus_name?: string;
  created_by_name?: string;
}

export interface ConflictingSessionItem {
  id: string;
  class_code: string;
  class_name: string;
  lecturer_name: string;
  start_time: string;
  end_time: string;
}

export interface SemesterItem {
  id: string;
  code: string;
  name: string;
  start_date: string;
  end_date: string;
  is_active: number;
}

export interface SubjectItem {
  id: string;
  code: string;
  name: string;
  credits: number;
}

export interface ClassItem {
  id: string;
  code: string;
  name: string;
  student_count?: number;
}

export interface EnrollmentItem {
  id: string;
  class_id: string;
  student_id: string;
  class_code?: string;
  class_name?: string;
  student_name?: string;
  student_email?: string;
}

export interface SessionAdminItem {
  id: string;
  class_id: string;
  lecturer_id: string;
  room_id: string;
  start_time: string;
  end_time: string;
  class_code?: string;
  class_name?: string;
  lecturer_name?: string;
  room_code?: string;
  campus_name?: string;
}

export interface AdminUserItem {
  id: string;
  name: string;
  email: string;
  role: Role;
  is_active: number;
}

export interface SystemSettingsState {
  allowReject: boolean;
  minLeadHours: number;
  rankingWeights: {
    capacityFit: number;
    sameBuilding: number;
    featureMatch: number;
  };
}

export interface AnalyticsSummaryState {
  totalRequests: number;
  byStatus: {
    PENDING: number;
    NEEDS_REVISION: number;
    APPROVED: number;
  };
  avgProcessingMinutes: number;
  topRooms: Array<{
    roomId: string;
    roomCode: string;
    building: string;
    count: number;
  }>;
}

export interface AuditLogItem {
  id: string;
  actor_id: string;
  actor_name: string;
  actor_email: string;
  action: string;
  target_type: string;
  target_id: string;
  detail_json: string;
  created_at: string;
}

export interface OutboxJobItem {
  id: string;
  room_change_id: string;
  status: "PENDING" | "SENT" | "FAILED";
  attempts: number;
  last_error: string | null;
  next_retry_at: string | null;
  created_at: string;
  class_code: string | null;
  old_room_code: string | null;
  new_room_code: string | null;
}

export interface CsvPreviewState {
  entityType: CsvEntityType;
  totalRows: number;
  validRows: Array<Record<string, unknown>>;
  errors: Array<{ rowNumber: number; message: string }>;
  duplicateRows: Array<{ rowNumber: number; key: string; message: string }>;
}

export interface CsvCommitState {
  entityType: CsvEntityType;
  totalRows: number;
  inserted: number;
  skipped: number;
  errors: Array<{ rowNumber: number; message: string }>;
}

export interface AdminDashboardDatasets {
  infrastructure: {
    campuses: CampusItem[];
    buildings: BuildingItem[];
    floors: FloorItem[];
    rooms: RoomItem[];
  };
  maintenance: MaintenanceItem[];
  academics: {
    semesters: SemesterItem[];
    subjects: SubjectItem[];
    classes: ClassItem[];
    enrollments: EnrollmentItem[];
    sessions: SessionAdminItem[];
  };
  users: AdminUserItem[];
  settings: SystemSettingsState;
  analytics: AnalyticsSummaryState;
  auditLogs: AuditLogItem[];
  outboxJobs: OutboxJobItem[];
}

const DEFAULT_SETTINGS: SystemSettingsState = {
  allowReject: false,
  minLeadHours: 2,
  rankingWeights: {
    capacityFit: 50,
    sameBuilding: 30,
    featureMatch: 20,
  },
};

const DEFAULT_ANALYTICS: AnalyticsSummaryState = {
  totalRequests: 0,
  byStatus: { PENDING: 0, NEEDS_REVISION: 0, APPROVED: 0 },
  avgProcessingMinutes: 0,
  topRooms: [],
};

const ADMIN_TABS: Array<{ key: AdminTabKey; label: string; Icon: typeof Building2 }> = [
  { key: "infrastructure", label: "Cơ sở & Phòng", Icon: Building2 },
  { key: "academics", label: "Học vụ & Import", Icon: FileSpreadsheet },
  { key: "users", label: "Người dùng & Cấu hình", Icon: Users },
  { key: "analytics", label: "Thống kê & Nhật ký", Icon: BarChart3 },
];

const ROLE_OPTIONS: Array<{ value: Role; label: string }> = [
  { value: "LECTURER", label: "Giảng viên (LECTURER)" },
  { value: "COORDINATOR", label: "Điều phối viên (COORDINATOR)" },
  { value: "STUDENT", label: "Sinh viên (STUDENT)" },
  { value: "ADMIN", label: "Quản trị viên (ADMIN)" },
];

/** Converts a `<input type="datetime-local">` value into an ISO-8601 UTC string (`...Z`). */
export function toIsoTimestamp(datetimeLocal: string): string {
  const trimmed = datetimeLocal.trim();
  if (!trimmed) {
    throw new Error("Vui lòng chọn đầy đủ thời gian bắt đầu và kết thúc");
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error("Định dạng thời gian không hợp lệ");
  }
  return parsed.toISOString();
}

/** Fetches all Admin Control Center datasets in parallel without sequential waterfalls. */
export async function fetchAdminDashboardData(
  fetchImpl: typeof fetch = fetch
): Promise<AdminDashboardDatasets> {
  const responses = await Promise.all([
    fetchImpl("/api/admin/infrastructure"),
    fetchImpl("/api/admin/maintenance"),
    fetchImpl("/api/admin/academics"),
    fetchImpl("/api/admin/users"),
    fetchImpl("/api/admin/settings"),
    fetchImpl("/api/admin/analytics"),
    fetchImpl("/api/admin/audit-logs"),
    fetchImpl("/api/admin/outbox"),
  ]);

  if (responses.some((res) => !res.ok)) {
    throw new Error("Không thể tải dữ liệu quản trị hệ thống");
  }

  const [
    infraData,
    maintData,
    acadData,
    usersData,
    settingsData,
    analyticsData,
    auditData,
    outboxData,
  ] = await Promise.all(responses.map((res) => res.json()));

  return {
    infrastructure: {
      campuses: infraData.campuses ?? [],
      buildings: infraData.buildings ?? [],
      floors: infraData.floors ?? [],
      rooms: infraData.rooms ?? [],
    },
    maintenance: maintData.maintenance ?? [],
    academics: {
      semesters: acadData.semesters ?? [],
      subjects: acadData.subjects ?? [],
      classes: acadData.classes ?? [],
      enrollments: acadData.enrollments ?? [],
      sessions: acadData.sessions ?? [],
    },
    users: usersData.users ?? [],
    settings: settingsData.settings ?? DEFAULT_SETTINGS,
    analytics: analyticsData.summary ?? DEFAULT_ANALYTICS,
    auditLogs: auditData.auditLogs ?? [],
    outboxJobs: outboxData.jobs ?? [],
  };
}

async function sendAdminRequest<T>(
  url: string,
  body?: unknown,
  method: "POST" | "PUT" | "PATCH" = "POST"
): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error ?? "Thao tác thất bại");
  }
  return data as T;
}

export function AdminDashboard({
  user,
  onLogout,
}: {
  user?: AuthUser;
  onLogout?: () => void;
} = {}) {
  const [activeTab, setActiveTab] = useState<AdminTabKey>("infrastructure");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [campuses, setCampuses] = useState<CampusItem[]>([]);
  const [buildings, setBuildings] = useState<BuildingItem[]>([]);
  const [floors, setFloors] = useState<FloorItem[]>([]);
  const [rooms, setRooms] = useState<RoomItem[]>([]);
  const [maintenance, setMaintenance] = useState<MaintenanceItem[]>([]);
  const [conflictingSessions, setConflictingSessions] = useState<ConflictingSessionItem[]>([]);

  const [semesters, setSemesters] = useState<SemesterItem[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [sessions, setSessions] = useState<SessionAdminItem[]>([]);

  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [settings, setSettings] = useState<SystemSettingsState>(DEFAULT_SETTINGS);
  const [analytics, setAnalytics] = useState<AnalyticsSummaryState>(DEFAULT_ANALYTICS);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [outboxJobs, setOutboxJobs] = useState<OutboxJobItem[]>([]);

  // Infrastructure create forms
  const [campusName, setCampusName] = useState("");
  const [campusAddress, setCampusAddress] = useState("");
  const [buildingCampusId, setBuildingCampusId] = useState("");
  const [buildingCode, setBuildingCode] = useState("");
  const [buildingName, setBuildingName] = useState("");
  const [floorBuildingId, setFloorBuildingId] = useState("");
  const [floorName, setFloorName] = useState("");
  const [floorNumber, setFloorNumber] = useState("1");

  const [roomCode, setRoomCode] = useState("");
  const [roomCampusId, setRoomCampusId] = useState("");
  const [roomBuilding, setRoomBuilding] = useState("");
  const [roomFloor, setRoomFloor] = useState("");
  const [roomCapacity, setRoomCapacity] = useState("40");
  const [roomFeatures, setRoomFeatures] = useState<string[]>(["PROJECTOR"]);

  // Maintenance form
  const [maintRoomId, setMaintRoomId] = useState("");
  const [maintStart, setMaintStart] = useState("");
  const [maintEnd, setMaintEnd] = useState("");
  const [maintReason, setMaintReason] = useState("");

  // Academics quick create + CSV import
  const [semCode, setSemCode] = useState("");
  const [semName, setSemName] = useState("");
  const [semStart, setSemStart] = useState("");
  const [semEnd, setSemEnd] = useState("");
  const [subCode, setSubCode] = useState("");
  const [subName, setSubName] = useState("");
  const [subCredits, setSubCredits] = useState("3");
  const [clsCode, setClsCode] = useState("");
  const [clsName, setClsName] = useState("");

  const [csvEntityType, setCsvEntityType] = useState<CsvEntityType>("rooms");
  const [csvText, setCsvText] = useState("");
  const [csvPreview, setCsvPreview] = useState<CsvPreviewState | null>(null);
  const [csvCommit, setCsvCommit] = useState<CsvCommitState | null>(null);

  // User create form
  const [newUserName, setNewUserName] = useState("");
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserPassword, setNewUserPassword] = useState("RoomShift@2026");
  const [newUserRole, setNewUserRole] = useState<Role>("LECTURER");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAdminDashboardData();
      setCampuses(data.infrastructure.campuses);
      setBuildings(data.infrastructure.buildings);
      setFloors(data.infrastructure.floors);
      setRooms(data.infrastructure.rooms);
      setMaintenance(data.maintenance);
      setSemesters(data.academics.semesters);
      setSubjects(data.academics.subjects);
      setClasses(data.academics.classes);
      setSessions(data.academics.sessions);
      setUsers(data.users);
      setSettings(data.settings);
      setAnalytics(data.analytics);
      setAuditLogs(data.auditLogs);
      setOutboxJobs(data.outboxJobs);

      const firstCampusId = data.infrastructure.campuses[0]?.id ?? "";
      const firstBuildingId = data.infrastructure.buildings[0]?.id ?? "";
      const firstRoomId = data.infrastructure.rooms[0]?.id ?? "";
      setBuildingCampusId((prev) => prev || firstCampusId);
      setRoomCampusId((prev) => prev || firstCampusId);
      setFloorBuildingId((prev) => prev || firstBuildingId);
      setMaintRoomId((prev) => prev || firstRoomId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đã xảy ra lỗi khi tải dữ liệu");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function runAction(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Thao tác thất bại");
    } finally {
      setBusy(false);
    }
  }

  function handleTabChange(tab: AdminTabKey) {
    setActiveTab(tab);
    setError(null);
    setNotice(null);
  }

  async function handleToggleRoom(room: RoomItem) {
    const nextActive = room.is_active !== 1;
    await runAction(async () => {
      await sendAdminRequest("/api/admin/infrastructure", {
        action: "toggleRoom",
        data: { roomId: room.id, isActive: nextActive },
      });
      setNotice(
        nextActive
          ? `Đã kích hoạt lại phòng ${room.code}`
          : `Đã ngừng sử dụng phòng ${room.code}`
      );
      await loadData();
    });
  }

  async function handleCreateCampus(e: React.FormEvent) {
    e.preventDefault();
    await runAction(async () => {
      await sendAdminRequest("/api/admin/infrastructure", {
        action: "campus",
        data: { name: campusName, address: campusAddress },
      });
      setCampusName("");
      setCampusAddress("");
      setNotice("Đã thêm cơ sở mới");
      await loadData();
    });
  }

  async function handleCreateBuilding(e: React.FormEvent) {
    e.preventDefault();
    await runAction(async () => {
      await sendAdminRequest("/api/admin/infrastructure", {
        action: "building",
        data: { campusId: buildingCampusId, code: buildingCode, name: buildingName },
      });
      setBuildingCode("");
      setBuildingName("");
      setNotice("Đã thêm tòa nhà mới");
      await loadData();
    });
  }

  async function handleCreateFloor(e: React.FormEvent) {
    e.preventDefault();
    await runAction(async () => {
      await sendAdminRequest("/api/admin/infrastructure", {
        action: "floor",
        data: {
          buildingId: floorBuildingId,
          name: floorName,
          floorNumber: Number(floorNumber),
        },
      });
      setFloorName("");
      setNotice("Đã thêm tầng mới");
      await loadData();
    });
  }

  async function handleCreateRoom(e: React.FormEvent) {
    e.preventDefault();
    await runAction(async () => {
      await sendAdminRequest("/api/admin/infrastructure", {
        action: "room",
        data: {
          code: roomCode,
          campusId: roomCampusId,
          building: roomBuilding,
          floor: roomFloor,
          capacity: Number(roomCapacity),
          features: roomFeatures,
        },
      });
      setRoomCode("");
      setRoomBuilding("");
      setRoomFloor("");
      setNotice("Đã thêm phòng học mới");
      await loadData();
    });
  }

  async function handleCreateMaintenance(e: React.FormEvent) {
    e.preventDefault();
    await runAction(async () => {
      const startTime = toIsoTimestamp(maintStart);
      const endTime = toIsoTimestamp(maintEnd);
      const data = await sendAdminRequest<{
        maintenance: MaintenanceItem;
        conflictingSessions: ConflictingSessionItem[];
      }>("/api/admin/maintenance", {
        roomId: maintRoomId,
        startTime,
        endTime,
        reason: maintReason,
      });
      setConflictingSessions(data.conflictingSessions ?? []);
      setMaintReason("");
      setNotice("Đã lên lịch bảo trì phòng học");
      await loadData();
    });
  }

  async function handleCreateSemester(e: React.FormEvent) {
    e.preventDefault();
    await runAction(async () => {
      await sendAdminRequest("/api/admin/academics", {
        action: "semester",
        data: { code: semCode, name: semName, startDate: semStart, endDate: semEnd },
      });
      setSemCode("");
      setSemName("");
      setSemStart("");
      setSemEnd("");
      setNotice("Đã tạo học kỳ mới");
      await loadData();
    });
  }

  async function handleCreateSubject(e: React.FormEvent) {
    e.preventDefault();
    await runAction(async () => {
      await sendAdminRequest("/api/admin/academics", {
        action: "subject",
        data: { code: subCode, name: subName, credits: Number(subCredits) },
      });
      setSubCode("");
      setSubName("");
      setNotice("Đã tạo môn học mới");
      await loadData();
    });
  }

  async function handleCreateClass(e: React.FormEvent) {
    e.preventDefault();
    await runAction(async () => {
      await sendAdminRequest("/api/admin/academics", {
        action: "class",
        data: { code: clsCode, name: clsName },
      });
      setClsCode("");
      setClsName("");
      setNotice("Đã tạo lớp học mới");
      await loadData();
    });
  }

  async function handleCsvFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
    setCsvPreview(null);
    setCsvCommit(null);
  }

  async function handleCsvPreview() {
    await runAction(async () => {
      const preview = await sendAdminRequest<CsvPreviewState>("/api/admin/import", {
        entityType: csvEntityType,
        csvText,
        mode: "preview",
      });
      setCsvPreview(preview);
      setCsvCommit(null);
    });
  }

  async function handleCsvCommit() {
    await runAction(async () => {
      const result = await sendAdminRequest<CsvCommitState>("/api/admin/import", {
        entityType: csvEntityType,
        csvText,
        mode: "commit",
      });
      setCsvCommit(result);
      setNotice(
        `Đã nhập ${result.inserted}/${result.totalRows} dòng hợp lệ (bỏ qua ${result.skipped} dòng)`
      );
      await loadData();
    });
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    await runAction(async () => {
      await sendAdminRequest("/api/admin/users", {
        action: "create",
        data: {
          name: newUserName,
          email: newUserEmail,
          password: newUserPassword,
          role: newUserRole,
        },
      });
      setNewUserName("");
      setNewUserEmail("");
      setNotice("Đã tạo tài khoản người dùng mới");
      await loadData();
    });
  }

  async function handleChangeUserRole(userId: string, role: Role) {
    await runAction(async () => {
      await sendAdminRequest("/api/admin/users", {
        action: "role",
        data: { userId, role },
      });
      setNotice("Đã cập nhật vai trò người dùng");
      await loadData();
    });
  }

  async function handleToggleUserActive(user: AdminUserItem) {
    const nextActive = user.is_active !== 1;
    await runAction(async () => {
      await sendAdminRequest("/api/admin/users", {
        action: "toggleActive",
        data: { userId: user.id, isActive: nextActive },
      });
      setNotice(nextActive ? `Đã mở khóa ${user.email}` : `Đã khóa tài khoản ${user.email}`);
      await loadData();
    });
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    await runAction(async () => {
      const data = await sendAdminRequest<{ settings: SystemSettingsState }>(
        "/api/admin/settings",
        settings
      );
      setSettings(data.settings);
      setNotice("Đã lưu cấu hình hệ thống");
      await loadData();
    });
  }

  async function handleRetryOutbox() {
    await runAction(async () => {
      const result = await sendAdminRequest<{ processed: number; failed: number }>(
        "/api/admin/outbox/retry"
      );
      setNotice(
        `Đã chạy thử lại Outbox: xử lý ${result.processed} job, lỗi ${result.failed} job`
      );
      await loadData();
    });
  }

  const content = (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Bảng điều khiển Quản trị viên</h2>
          <p className="text-sm text-slate-600">
            Quản lý cơ sở vật chất, học vụ, tài khoản, cấu hình và giám sát hệ thống
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading || busy}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
          Làm mới
        </button>
      </div>

      <nav
        role="tablist"
        aria-label="Khu vực quản trị"
        className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-sm"
      >
        {ADMIN_TABS.map(({ key, label, Icon }) => {
          const selected = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => handleTabChange(key)}
              className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                selected
                  ? "bg-blue-600 text-white"
                  : "text-slate-700 hover:bg-slate-100"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {error && (
        <div
          role="alert"
          aria-live="polite"
          className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {loading && (
        <div role="status" className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
          Đang tải dữ liệu quản trị...
        </div>
      )}

      {activeTab === "infrastructure" && (
        <div className="space-y-6">
          <section className="grid gap-4 md:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="text-sm font-bold text-slate-900">Cơ sở ({campuses.length})</h3>
              <ul className="mt-2 space-y-1.5 text-xs text-slate-700">
                {campuses.map((c) => (
                  <li key={c.id} className="rounded-lg bg-slate-50 px-2.5 py-1.5">
                    <span className="font-semibold text-slate-900">{c.name}</span>
                    <p className="text-slate-500">{c.address}</p>
                  </li>
                ))}
              </ul>
              <form onSubmit={(e) => void handleCreateCampus(e)} className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                <input
                  type="text"
                  required
                  placeholder="Tên cơ sở mới"
                  value={campusName}
                  onChange={(e) => setCampusName(e.target.value)}
                  className="min-h-9 w-full rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                />
                <input
                  type="text"
                  required
                  placeholder="Địa chỉ cơ sở"
                  value={campusAddress}
                  onChange={(e) => setCampusAddress(e.target.value)}
                  className="min-h-9 w-full rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex min-h-9 w-full items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Thêm cơ sở
                </button>
              </form>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="text-sm font-bold text-slate-900">Tòa nhà ({buildings.length})</h3>
              <ul className="mt-2 max-h-40 space-y-1.5 overflow-y-auto text-xs text-slate-700">
                {buildings.length === 0 ? (
                  <li className="text-slate-500">Chưa có bản ghi tòa nhà riêng.</li>
                ) : (
                  buildings.map((b) => (
                    <li key={b.id} className="rounded-lg bg-slate-50 px-2.5 py-1.5">
                      <span className="font-semibold text-slate-900">{b.code}</span> – {b.name}
                      {b.campus_name && <p className="text-slate-500">{b.campus_name}</p>}
                    </li>
                  ))
                )}
              </ul>
              <form onSubmit={(e) => void handleCreateBuilding(e)} className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                <select
                  value={buildingCampusId}
                  onChange={(e) => setBuildingCampusId(e.target.value)}
                  className="min-h-9 w-full rounded-lg border border-slate-300 px-2 py-1 text-xs"
                >
                  {campuses.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    placeholder="Mã tòa (A1)"
                    value={buildingCode}
                    onChange={(e) => setBuildingCode(e.target.value)}
                    className="min-h-9 rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Tên tòa"
                    value={buildingName}
                    onChange={(e) => setBuildingName(e.target.value)}
                    className="min-h-9 rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy || campuses.length === 0}
                  className="inline-flex min-h-9 w-full items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Thêm tòa nhà
                </button>
              </form>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="text-sm font-bold text-slate-900">Tầng ({floors.length})</h3>
              <ul className="mt-2 max-h-40 space-y-1.5 overflow-y-auto text-xs text-slate-700">
                {floors.length === 0 ? (
                  <li className="text-slate-500">Chưa có bản ghi tầng riêng.</li>
                ) : (
                  floors.map((f) => (
                    <li key={f.id} className="rounded-lg bg-slate-50 px-2.5 py-1.5">
                      <span className="font-semibold text-slate-900">{f.name}</span> (Số {f.floor_number})
                      {f.building_code && <span className="text-slate-500"> • {f.building_code}</span>}
                    </li>
                  ))
                )}
              </ul>
              <form onSubmit={(e) => void handleCreateFloor(e)} className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                <select
                  value={floorBuildingId}
                  onChange={(e) => setFloorBuildingId(e.target.value)}
                  className="min-h-9 w-full rounded-lg border border-slate-300 px-2 py-1 text-xs"
                >
                  {buildings.length === 0 ? (
                    <option value="">-- Tạo tòa nhà trước --</option>
                  ) : (
                    buildings.map((b) => (
                      <option key={b.id} value={b.id}>{b.code} - {b.name}</option>
                    ))
                  )}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    placeholder="Tên tầng (Tầng 1)"
                    value={floorName}
                    onChange={(e) => setFloorName(e.target.value)}
                    className="min-h-9 rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                  />
                  <input
                    type="number"
                    required
                    placeholder="Số tầng"
                    value={floorNumber}
                    onChange={(e) => setFloorNumber(e.target.value)}
                    className="min-h-9 rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy || buildings.length === 0}
                  className="inline-flex min-h-9 w-full items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Thêm tầng
                </button>
              </form>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900">Danh sách phòng học ({rooms.length})</h3>
            </div>

            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-semibold">Mã phòng</th>
                    <th className="py-2 pr-3 font-semibold">Cơ sở / Vị trí</th>
                    <th className="py-2 pr-3 font-semibold">Sức chứa</th>
                    <th className="py-2 pr-3 font-semibold">Thiết bị</th>
                    <th className="py-2 pr-3 font-semibold">Trạng thái</th>
                    <th className="py-2 text-right font-semibold">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rooms.map((r) => {
                    const active = r.is_active === 1;
                    return (
                      <tr key={r.id}>
                        <td className="py-2.5 pr-3 font-semibold text-slate-900">{r.code}</td>
                        <td className="py-2.5 pr-3 text-slate-700">
                          <div>{r.campus_name ?? r.campus_id}</div>
                          <div className="text-slate-500">{r.building} • {r.floor}</div>
                        </td>
                        <td className="py-2.5 pr-3 text-slate-700">{r.capacity} chỗ</td>
                        <td className="py-2.5 pr-3">
                          <div className="flex flex-wrap gap-1">
                            {r.features.length === 0 ? (
                              <span className="text-slate-400">Không có</span>
                            ) : (
                              r.features.map((f) => (
                                <span
                                  key={f.id}
                                  className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700"
                                >
                                  {f.feature_label}
                                </span>
                              ))
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                              active
                                ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                                : "border-slate-300 bg-slate-100 text-slate-700"
                            }`}
                          >
                            {active ? "Đang hoạt động" : "Ngừng hoạt động"}
                          </span>
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleToggleRoom(r)}
                            className={`inline-flex min-h-8 items-center rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                              active
                                ? "border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100"
                                : "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                            } disabled:opacity-60`}
                          >
                            {active ? "Ngừng sử dụng" : "Kích hoạt lại"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <form
              onSubmit={(e) => void handleCreateRoom(e)}
              className="mt-4 grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-6"
            >
              <input
                type="text"
                required
                placeholder="Mã phòng (A1.305)"
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value)}
                className="min-h-9 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
              />
              <select
                value={roomCampusId}
                onChange={(e) => setRoomCampusId(e.target.value)}
                className="min-h-9 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
              >
                {campuses.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <input
                type="text"
                required
                placeholder="Tòa nhà (Tòa A1)"
                value={roomBuilding}
                onChange={(e) => setRoomBuilding(e.target.value)}
                className="min-h-9 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
              />
              <input
                type="text"
                required
                placeholder="Tầng (Tầng 3)"
                value={roomFloor}
                onChange={(e) => setRoomFloor(e.target.value)}
                className="min-h-9 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
              />
              <input
                type="number"
                min={1}
                max={2000}
                required
                placeholder="Sức chứa"
                value={roomCapacity}
                onChange={(e) => setRoomCapacity(e.target.value)}
                className="min-h-9 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
              />
              <button
                type="submit"
                disabled={busy || campuses.length === 0}
                className="inline-flex min-h-9 items-center justify-center gap-1 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Thêm phòng
              </button>
              <div className="flex flex-wrap items-center gap-3 sm:col-span-6">
                <span className="text-xs font-medium text-slate-700">Thiết bị:</span>
                {FEATURE_OPTIONS.map((opt) => {
                  const checked = roomFeatures.includes(opt.code);
                  return (
                    <label key={opt.code} className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setRoomFeatures((prev) =>
                            checked ? prev.filter((f) => f !== opt.code) : [...prev, opt.code]
                          )
                        }
                      />
                      <span>{opt.label}</span>
                    </label>
                  );
                })}
              </div>
            </form>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2">
              <Wrench className="h-4 w-4 text-amber-600" aria-hidden="true" />
              <h3 className="text-base font-bold text-slate-900">Lịch bảo trì phòng học (US-23)</h3>
            </div>

            {conflictingSessions.length > 0 && (
              <div
                role="alert"
                className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900"
              >
                <p className="font-semibold">
                  Cảnh báo: Có {conflictingSessions.length} buổi học trùng lịch với khung giờ bảo trì vừa tạo:
                </p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                  {conflictingSessions.map((s) => (
                    <li key={s.id}>
                      {s.class_code} ({s.class_name}) – GV: {s.lecturer_name} • {formatDate(s.start_time)}{" "}
                      {formatTimeRange(s.start_time, s.end_time)}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <form
              onSubmit={(e) => void handleCreateMaintenance(e)}
              className="mt-3 grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-4"
            >
              <div>
                <label htmlFor="maint-room" className="mb-1 block text-xs font-medium text-slate-700">
                  Phòng học
                </label>
                <select
                  id="maint-room"
                  value={maintRoomId}
                  onChange={(e) => setMaintRoomId(e.target.value)}
                  className="min-h-9 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                >
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.code} ({r.building})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="maint-start" className="mb-1 block text-xs font-medium text-slate-700">
                  Bắt đầu
                </label>
                <input
                  id="maint-start"
                  type="datetime-local"
                  required
                  value={maintStart}
                  onChange={(e) => setMaintStart(e.target.value)}
                  className="min-h-9 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                />
              </div>
              <div>
                <label htmlFor="maint-end" className="mb-1 block text-xs font-medium text-slate-700">
                  Kết thúc
                </label>
                <input
                  id="maint-end"
                  type="datetime-local"
                  required
                  value={maintEnd}
                  onChange={(e) => setMaintEnd(e.target.value)}
                  className="min-h-9 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                />
              </div>
              <div>
                <label htmlFor="maint-reason" className="mb-1 block text-xs font-medium text-slate-700">
                  Lý do bảo trì
                </label>
                <input
                  id="maint-reason"
                  type="text"
                  required
                  placeholder="Bảo trì điều hòa / máy chiếu..."
                  value={maintReason}
                  onChange={(e) => setMaintReason(e.target.value)}
                  className="min-h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
                />
              </div>
              <div className="sm:col-span-4">
                <button
                  type="submit"
                  disabled={busy || !maintRoomId}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                  Tạo lịch bảo trì
                </button>
              </div>
            </form>

            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-semibold">Phòng</th>
                    <th className="py-2 pr-3 font-semibold">Thời gian</th>
                    <th className="py-2 pr-3 font-semibold">Lý do</th>
                    <th className="py-2 font-semibold">Người tạo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {maintenance.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-3 text-slate-500">
                        Chưa có lịch bảo trì nào được tạo.
                      </td>
                    </tr>
                  ) : (
                    maintenance.map((m) => (
                      <tr key={m.id}>
                        <td className="py-2 pr-3 font-semibold text-slate-900">
                          {m.room_code ?? m.room_id}
                        </td>
                        <td className="py-2 pr-3 text-slate-700">
                          {formatDate(m.start_time)} • {formatTimeRange(m.start_time, m.end_time)}
                        </td>
                        <td className="py-2 pr-3 text-slate-700">{m.reason}</td>
                        <td className="py-2 text-slate-600">{m.created_by_name ?? m.created_by}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {activeTab === "academics" && (
        <div className="space-y-6">
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: "Học kỳ", count: semesters.length },
              { label: "Môn học", count: subjects.length },
              { label: "Lớp học", count: classes.length },
              { label: "Buổi học", count: sessions.length },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <p className="text-xs font-medium text-slate-500">{item.label}</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">{item.count}</p>
              </div>
            ))}
          </section>

          <section className="grid gap-4 md:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="text-sm font-bold text-slate-900">Học kỳ</h3>
              <ul className="mt-2 max-h-36 space-y-1 overflow-y-auto text-xs text-slate-700">
                {semesters.length === 0 ? (
                  <li className="text-slate-500">Chưa có học kỳ.</li>
                ) : (
                  semesters.map((s) => (
                    <li key={s.id} className="rounded bg-slate-50 px-2 py-1">
                      <span className="font-semibold">{s.code}</span> – {s.name} ({s.start_date} → {s.end_date})
                    </li>
                  ))
                )}
              </ul>
              <form onSubmit={(e) => void handleCreateSemester(e)} className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                <input
                  type="text"
                  required
                  placeholder="Mã học kỳ (FALL2026)"
                  value={semCode}
                  onChange={(e) => setSemCode(e.target.value)}
                  className="min-h-9 w-full rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                />
                <input
                  type="text"
                  required
                  placeholder="Tên học kỳ"
                  value={semName}
                  onChange={(e) => setSemName(e.target.value)}
                  className="min-h-9 w-full rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    required
                    value={semStart}
                    onChange={(e) => setSemStart(e.target.value)}
                    className="min-h-9 rounded-lg border border-slate-300 px-2 py-1 text-xs"
                  />
                  <input
                    type="date"
                    required
                    value={semEnd}
                    onChange={(e) => setSemEnd(e.target.value)}
                    className="min-h-9 rounded-lg border border-slate-300 px-2 py-1 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex min-h-9 w-full items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Thêm học kỳ
                </button>
              </form>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="text-sm font-bold text-slate-900">Môn học</h3>
              <ul className="mt-2 max-h-36 space-y-1 overflow-y-auto text-xs text-slate-700">
                {subjects.length === 0 ? (
                  <li className="text-slate-500">Chưa có môn học.</li>
                ) : (
                  subjects.map((sub) => (
                    <li key={sub.id} className="rounded bg-slate-50 px-2 py-1">
                      <span className="font-semibold">{sub.code}</span> – {sub.name} ({sub.credits} TC)
                    </li>
                  ))
                )}
              </ul>
              <form onSubmit={(e) => void handleCreateSubject(e)} className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                <input
                  type="text"
                  required
                  placeholder="Mã môn (SWE301)"
                  value={subCode}
                  onChange={(e) => setSubCode(e.target.value)}
                  className="min-h-9 w-full rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                />
                <input
                  type="text"
                  required
                  placeholder="Tên môn học"
                  value={subName}
                  onChange={(e) => setSubName(e.target.value)}
                  className="min-h-9 w-full rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                />
                <input
                  type="number"
                  min={1}
                  max={20}
                  required
                  placeholder="Số tín chỉ"
                  value={subCredits}
                  onChange={(e) => setSubCredits(e.target.value)}
                  className="min-h-9 w-full rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex min-h-9 w-full items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Thêm môn học
                </button>
              </form>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="text-sm font-bold text-slate-900">Lớp học</h3>
              <ul className="mt-2 max-h-36 space-y-1 overflow-y-auto text-xs text-slate-700">
                {classes.map((c) => (
                  <li key={c.id} className="rounded bg-slate-50 px-2 py-1">
                    <span className="font-semibold">{c.code}</span> – {c.name} ({c.student_count ?? 0} SV)
                  </li>
                ))}
              </ul>
              <form onSubmit={(e) => void handleCreateClass(e)} className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                <input
                  type="text"
                  required
                  placeholder="Mã lớp (SE1803)"
                  value={clsCode}
                  onChange={(e) => setClsCode(e.target.value)}
                  className="min-h-9 w-full rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                />
                <input
                  type="text"
                  required
                  placeholder="Tên lớp học"
                  value={clsName}
                  onChange={(e) => setClsName(e.target.value)}
                  className="min-h-9 w-full rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex min-h-9 w-full items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Thêm lớp học
                </button>
              </form>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-base font-bold text-slate-900">Danh sách buổi học ({sessions.length})</h3>
            <div className="mt-3 max-h-60 overflow-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-semibold">Lớp</th>
                    <th className="py-2 pr-3 font-semibold">Giảng viên</th>
                    <th className="py-2 pr-3 font-semibold">Phòng</th>
                    <th className="py-2 font-semibold">Thời gian</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sessions.map((s) => (
                    <tr key={s.id}>
                      <td className="py-2 pr-3 font-semibold text-slate-900">
                        {s.class_code ?? s.class_id}
                      </td>
                      <td className="py-2 pr-3 text-slate-700">{s.lecturer_name ?? s.lecturer_id}</td>
                      <td className="py-2 pr-3 text-slate-700">{s.room_code ?? s.room_id}</td>
                      <td className="py-2 text-slate-700">
                        {formatDate(s.start_time)} • {formatTimeRange(s.start_time, s.end_time)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2">
              <Upload className="h-4 w-4 text-blue-600" aria-hidden="true" />
              <h3 className="text-base font-bold text-slate-900">Nhập dữ liệu CSV (US-25)</h3>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              {csvEntityType === "rooms"
                ? "Cột mẫu (rooms): code,campusId,building,floor,capacity,isActive,features"
                : "Cột mẫu (sessions): classCode,lecturerEmail,roomCode,startTime,endTime"}
            </p>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="csv-entity-type" className="mb-1 block text-xs font-medium text-slate-700">
                  Loại dữ liệu
                </label>
                <select
                  id="csv-entity-type"
                  value={csvEntityType}
                  onChange={(e) => {
                    setCsvEntityType(e.target.value as CsvEntityType);
                    setCsvPreview(null);
                    setCsvCommit(null);
                  }}
                  className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                >
                  <option value="rooms">Phòng học (rooms)</option>
                  <option value="sessions">Buổi học (sessions)</option>
                </select>
              </div>
              <div>
                <label htmlFor="csv-file-input" className="mb-1 block text-xs font-medium text-slate-700">
                  Chọn tệp CSV (tùy chọn)
                </label>
                <input
                  id="csv-file-input"
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(e) => void handleCsvFileChange(e)}
                  className="block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
                />
              </div>
            </div>

            <div className="mt-3">
              <label htmlFor="csv-textarea" className="mb-1 block text-xs font-medium text-slate-700">
                Nội dung CSV
              </label>
              <textarea
                id="csv-textarea"
                rows={5}
                value={csvText}
                onChange={(e) => {
                  setCsvText(e.target.value);
                  setCsvPreview(null);
                  setCsvCommit(null);
                }}
                placeholder={
                  csvEntityType === "rooms"
                    ? "code,campusId,building,floor,capacity,isActive,features\nB2.101,c-1,Tòa B2,Tầng 1,45,true,PROJECTOR|AUDIO"
                    : "classCode,lecturerEmail,roomCode,startTime,endTime\nSE1801,lecturer1@roomshift.edu.vn,A1.201,2026-12-10T07:30:00+07:00,2026-12-10T09:30:00+07:00"
                }
                className="w-full rounded-lg border border-slate-300 p-2.5 font-mono text-xs text-slate-900"
              />
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy || !csvText.trim()}
                onClick={() => void handleCsvPreview()}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
              >
                Xem trước (Preview)
              </button>
              <button
                type="button"
                disabled={busy || !csvText.trim()}
                onClick={() => void handleCsvCommit()}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                Xác nhận nhập (Commit)
              </button>
            </div>

            {csvPreview && (
              <div className="mt-4 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <div className="flex flex-wrap gap-4 font-semibold text-slate-800">
                  <span>Tổng số dòng: {csvPreview.totalRows}</span>
                  <span className="text-emerald-700">Hợp lệ: {csvPreview.validRows.length}</span>
                  <span className="text-amber-700">Trùng lặp: {csvPreview.duplicateRows.length}</span>
                  <span className="text-rose-700">Lỗi: {csvPreview.errors.length}</span>
                </div>
                {csvPreview.errors.length > 0 && (
                  <ul className="list-disc space-y-0.5 pl-4 text-rose-700">
                    {csvPreview.errors.map((err, i) => (
                      <li key={`${err.rowNumber}-${i}`}>
                        Dòng {err.rowNumber}: {err.message}
                      </li>
                    ))}
                  </ul>
                )}
                {csvPreview.duplicateRows.length > 0 && (
                  <ul className="list-disc space-y-0.5 pl-4 text-amber-800">
                    {csvPreview.duplicateRows.map((dup, i) => (
                      <li key={`${dup.rowNumber}-${i}`}>
                        Dòng {dup.rowNumber} ({dup.key}): {dup.message}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {csvCommit && (
              <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                <p className="font-semibold">
                  Kết quả nhập: Đã thêm {csvCommit.inserted} / {csvCommit.totalRows} dòng (bỏ qua{" "}
                  {csvCommit.skipped} dòng).
                </p>
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === "users" && (
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-base font-bold text-slate-900">Quản lý người dùng (US-26)</h3>

            <form
              onSubmit={(e) => void handleCreateUser(e)}
              className="mt-3 grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-5"
            >
              <input
                type="text"
                required
                placeholder="Họ và tên"
                value={newUserName}
                onChange={(e) => setNewUserName(e.target.value)}
                className="min-h-9 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
              />
              <input
                type="email"
                required
                placeholder="Email"
                value={newUserEmail}
                onChange={(e) => setNewUserEmail(e.target.value)}
                className="min-h-9 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
              />
              <input
                type="password"
                required
                minLength={6}
                placeholder="Mật khẩu (>=6 ký tự)"
                value={newUserPassword}
                onChange={(e) => setNewUserPassword(e.target.value)}
                className="min-h-9 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
              />
              <select
                value={newUserRole}
                onChange={(e) => setNewUserRole(e.target.value as Role)}
                className="min-h-9 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
              >
                {ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.value}</option>
                ))}
              </select>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex min-h-9 items-center justify-center gap-1 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Tạo tài khoản
              </button>
            </form>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-semibold">Họ tên</th>
                    <th className="py-2 pr-3 font-semibold">Email</th>
                    <th className="py-2 pr-3 font-semibold">Vai trò</th>
                    <th className="py-2 pr-3 font-semibold">Trạng thái</th>
                    <th className="py-2 text-right font-semibold">Khóa / Mở khóa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => {
                    const active = u.is_active === 1;
                    return (
                      <tr key={u.id}>
                        <td className="py-2.5 pr-3 font-semibold text-slate-900">{u.name}</td>
                        <td className="py-2.5 pr-3 text-slate-700">{u.email}</td>
                        <td className="py-2.5 pr-3">
                          <select
                            aria-label={`Vai trò của ${u.email}`}
                            disabled={busy}
                            value={u.role}
                            onChange={(e) => void handleChangeUserRole(u.id, e.target.value as Role)}
                            className="min-h-8 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800"
                          >
                            {ROLE_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>{opt.value}</option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                              active
                                ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                                : "border-rose-300 bg-rose-50 text-rose-900"
                            }`}
                          >
                            {active ? "Đang hoạt động" : "Đã khóa"}
                          </span>
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleToggleUserActive(u)}
                            className={`inline-flex min-h-8 items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                              active
                                ? "border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100"
                                : "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                            } disabled:opacity-60`}
                          >
                            {active ? (
                              <>
                                <Lock className="h-3 w-3" aria-hidden="true" />
                                <span>Khóa</span>
                              </>
                            ) : (
                              <>
                                <Unlock className="h-3 w-3" aria-hidden="true" />
                                <span>Mở khóa</span>
                              </>
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2">
              <Settings className="h-4 w-4 text-blue-600" aria-hidden="true" />
              <h3 className="text-base font-bold text-slate-900">Cấu hình hệ thống (US-27)</h3>
            </div>

            <form onSubmit={(e) => void handleSaveSettings(e)} className="mt-4 space-y-4">
              <label className="flex items-center gap-2 text-sm text-slate-800">
                <input
                  type="checkbox"
                  checked={settings.allowReject}
                  onChange={(e) =>
                    setSettings((prev) => ({ ...prev, allowReject: e.target.checked }))
                  }
                />
                <span>Cho phép điều phối viên từ chối yêu cầu đổi phòng (allowReject)</span>
              </label>

              <div className="grid gap-4 sm:grid-cols-4">
                <div>
                  <label htmlFor="set-lead-hours" className="mb-1 block text-xs font-medium text-slate-700">
                    Số giờ báo trước tối thiểu
                  </label>
                  <input
                    id="set-lead-hours"
                    type="number"
                    min={0}
                    max={720}
                    required
                    value={settings.minLeadHours}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        minLeadHours: Number(e.target.value),
                      }))
                    }
                    className="min-h-10 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="set-weight-cap" className="mb-1 block text-xs font-medium text-slate-700">
                    Trọng số sức chứa (capacityFit)
                  </label>
                  <input
                    id="set-weight-cap"
                    type="number"
                    min={0}
                    max={100}
                    required
                    value={settings.rankingWeights.capacityFit}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        rankingWeights: {
                          ...prev.rankingWeights,
                          capacityFit: Number(e.target.value),
                        },
                      }))
                    }
                    className="min-h-10 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="set-weight-bldg" className="mb-1 block text-xs font-medium text-slate-700">
                    Trọng số cùng tòa (sameBuilding)
                  </label>
                  <input
                    id="set-weight-bldg"
                    type="number"
                    min={0}
                    max={100}
                    required
                    value={settings.rankingWeights.sameBuilding}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        rankingWeights: {
                          ...prev.rankingWeights,
                          sameBuilding: Number(e.target.value),
                        },
                      }))
                    }
                    className="min-h-10 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="set-weight-feat" className="mb-1 block text-xs font-medium text-slate-700">
                    Trọng số thiết bị (featureMatch)
                  </label>
                  <input
                    id="set-weight-feat"
                    type="number"
                    min={0}
                    max={100}
                    required
                    value={settings.rankingWeights.featureMatch}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        rankingWeights: {
                          ...prev.rankingWeights,
                          featureMatch: Number(e.target.value),
                        },
                      }))
                    }
                    className="min-h-10 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                Lưu cấu hình
              </button>
            </form>
          </section>
        </div>
      )}

      {activeTab === "analytics" && (
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-base font-bold text-slate-900">Thống kê vận hành (US-28)</h3>
              <a
                href="/api/admin/analytics?format=csv"
                download="roomshift-analytics.csv"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Xuất CSV
              </a>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs text-slate-500">Tổng yêu cầu</p>
                <p className="mt-1 text-xl font-bold text-slate-900">{analytics.totalRequests}</p>
              </div>
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                <p className="text-xs text-amber-800">Đang chờ</p>
                <p className="mt-1 text-xl font-bold text-amber-900">{analytics.byStatus.PENDING}</p>
              </div>
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-3">
                <p className="text-xs text-rose-800">Cần bổ sung</p>
                <p className="mt-1 text-xl font-bold text-rose-900">{analytics.byStatus.NEEDS_REVISION}</p>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                <p className="text-xs text-emerald-800">Đã duyệt</p>
                <p className="mt-1 text-xl font-bold text-emerald-900">{analytics.byStatus.APPROVED}</p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs text-slate-500">Xử lý TB (phút)</p>
                <p className="mt-1 text-xl font-bold text-slate-900">{analytics.avgProcessingMinutes}</p>
              </div>
            </div>

            <div className="mt-4">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Top phòng được điều phối nhiều nhất
              </h4>
              {analytics.topRooms.length === 0 ? (
                <p className="mt-1 text-xs text-slate-500">Chưa có dữ liệu đổi phòng.</p>
              ) : (
                <ul className="mt-2 grid gap-2 sm:grid-cols-3">
                  {analytics.topRooms.map((tr) => (
                    <li
                      key={tr.roomId}
                      className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                    >
                      <span className="font-semibold text-slate-900">
                        {tr.roomCode} ({tr.building})
                      </span>
                      <span className="rounded bg-blue-100 px-2 py-0.5 font-semibold text-blue-800">
                        {tr.count} lượt
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-base font-bold text-slate-900">Hàng đợi thông báo Outbox ({outboxJobs.length})</h3>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRetryOutbox()}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Thử gửi lại (Retry)
              </button>
            </div>

            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-semibold">Mã job</th>
                    <th className="py-2 pr-3 font-semibold">Lớp / Đổi phòng</th>
                    <th className="py-2 pr-3 font-semibold">Trạng thái</th>
                    <th className="py-2 pr-3 font-semibold">Số lần thử</th>
                    <th className="py-2 font-semibold">Lỗi gần nhất</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {outboxJobs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-3 text-slate-500">
                        Hàng đợi Outbox hiện đang trống.
                      </td>
                    </tr>
                  ) : (
                    outboxJobs.map((job) => (
                      <tr key={job.id}>
                        <td className="py-2 pr-3 font-mono text-[11px] text-slate-700">{job.id}</td>
                        <td className="py-2 pr-3 text-slate-800">
                          {job.class_code ?? "—"} ({job.old_room_code ?? "?"} → {job.new_room_code ?? "?"})
                        </td>
                        <td className="py-2 pr-3">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                              job.status === "SENT"
                                ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                                : job.status === "FAILED"
                                  ? "border-rose-300 bg-rose-50 text-rose-900"
                                  : "border-amber-300 bg-amber-50 text-amber-900"
                            }`}
                          >
                            {job.status}
                          </span>
                        </td>
                        <td className="py-2 pr-3 text-slate-700">{job.attempts}</td>
                        <td className="py-2 text-rose-700">{job.last_error ?? "—"}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-base font-bold text-slate-900">Nhật ký kiểm toán (Audit Logs - {auditLogs.length})</h3>
            <div className="mt-3 max-h-80 overflow-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-semibold">Thời gian</th>
                    <th className="py-2 pr-3 font-semibold">Người thực hiện</th>
                    <th className="py-2 pr-3 font-semibold">Hành động</th>
                    <th className="py-2 pr-3 font-semibold">Đối tượng</th>
                    <th className="py-2 font-semibold">Chi tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-3 text-slate-500">
                        Chưa có nhật ký kiểm toán nào.
                      </td>
                    </tr>
                  ) : (
                    auditLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="py-2 pr-3 whitespace-nowrap text-slate-600">
                          {formatDate(log.created_at)} {log.created_at.slice(11, 19)}
                        </td>
                        <td className="py-2 pr-3 text-slate-800">
                          <div className="font-semibold">{log.actor_name}</div>
                          <div className="text-[11px] text-slate-500">{log.actor_email}</div>
                        </td>
                        <td className="py-2 pr-3 font-mono text-[11px] font-semibold text-blue-700">
                          {log.action}
                        </td>
                        <td className="py-2 pr-3 text-slate-700">
                          {log.target_type}:{log.target_id}
                        </td>
                        <td className="py-2 font-mono text-[11px] text-slate-600">{log.detail_json}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );

  if (user && onLogout) {
    return (
      <AppShell
        user={user}
        navItems={ADMIN_TABS.map(({ key, label, Icon }) => ({ id: key, label, icon: Icon }))}
        activeNav={activeTab}
        onSelectNav={(id) => setActiveTab(id as AdminTabKey)}
        pageTitle="Bảng điều khiển Quản trị viên"
        pageSubtitle="Quản lý cơ sở vật chất, học vụ, tài khoản, cấu hình và giám sát hệ thống"
        onRefresh={() => void loadData()}
        refreshing={loading || busy}
        onLogout={onLogout}
      >
        {content}
      </AppShell>
    );
  }

  return content;
}
