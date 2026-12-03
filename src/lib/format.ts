const vietnamDateTime = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function localParts(iso: string) {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = Object.fromEntries(vietnamDateTime.formatToParts(date).map((part) => [part.type, part.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

export function formatDate(iso: string): string {
  return localParts(iso)?.date ?? iso.slice(0, 10);
}

export function formatTimeRange(startIso: string, endIso: string): string {
  return `${localParts(startIso)?.time ?? startIso.slice(11, 16)} – ${localParts(endIso)?.time ?? endIso.slice(11, 16)}`;
}

export function formatDateTime(iso: string): string {
  if (!iso || iso.length < 16) return iso;
  const parts = localParts(iso);
  return parts ? `${parts.date} ${parts.time}` : iso;
}

export const FEATURE_OPTIONS = [
  { code: "PROJECTOR", label: "Máy chiếu" },
  { code: "AUDIO", label: "Âm thanh" },
  { code: "COMPUTER_LAB", label: "Phòng máy tính" },
  { code: "AIR_CONDITIONER", label: "Điều hòa" },
  { code: "WHITEBOARD", label: "Bảng trắng" },
] as const;

export function getFeatureLabel(code: string): string {
  return FEATURE_OPTIONS.find((f) => f.code === code)?.label ?? code;
}
