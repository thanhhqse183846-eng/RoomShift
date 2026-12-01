export function formatDate(iso: string): string {
  return iso.slice(0, 10);
}

export function formatTimeRange(startIso: string, endIso: string): string {
  return `${startIso.slice(11, 16)} – ${endIso.slice(11, 16)}`;
}

export const FEATURE_OPTIONS = [
  { code: "PROJECTOR", label: "Máy chiếu" },
  { code: "AUDIO", label: "Âm thanh" },
  { code: "COMPUTER_LAB", label: "Phòng máy tính" },
] as const;
