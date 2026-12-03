export function formatDate(iso: string): string {
  return iso.slice(0, 10);
}

export function formatTimeRange(startIso: string, endIso: string): string {
  return `${startIso.slice(11, 16)} – ${endIso.slice(11, 16)}`;
}

export function formatDateTime(iso: string): string {
  if (!iso || iso.length < 16) return iso;
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;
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
