"use client";

import { useMemo, useState } from "react";
import { ArrowRight, Compass, Footprints, Layers, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";

interface Point {
  x: number;
  y: number;
}

type Wing = "bottom" | "right" | "top" | "left";

interface RoomCoord {
  x: number;
  y: number;
  wing: Wing;
}

// Normalized coordinates in 1000 x 562 viewBox matching the 16:9 official FPTU HCMC floor plans
const ELEVATOR_HUB: Record<number, Point> = {
  1: { x: 455, y: 416 }, // Sảnh / Cầu thang Nam
  2: { x: 560, y: 416 },
  3: { x: 455, y: 416 },
  4: { x: 455, y: 416 },
  5: { x: 455, y: 416 },
  6: { x: 455, y: 416 },
};

const EXACT_ROOM_COORDS: Record<string, RoomCoord> = {
  // Floor 1 (fptu-floor-1.png)
  "101": { x: 105, y: 444, wing: "bottom" },
  "102": { x: 140, y: 444, wing: "bottom" },
  "103": { x: 175, y: 444, wing: "bottom" },
  "104": { x: 210, y: 444, wing: "bottom" },
  "105": { x: 256, y: 444, wing: "bottom" },
  "106": { x: 302, y: 444, wing: "bottom" },
  "107": { x: 346, y: 444, wing: "bottom" },
  "108": { x: 383, y: 444, wing: "bottom" },
  "109": { x: 430, y: 444, wing: "bottom" },
  "110": { x: 476, y: 444, wing: "bottom" },
  "111": { x: 521, y: 444, wing: "bottom" },
  "112": { x: 566, y: 444, wing: "bottom" },
  "113": { x: 640, y: 444, wing: "bottom" },
  "114": { x: 740, y: 444, wing: "bottom" },
  "115": { x: 834, y: 336, wing: "right" },
  "116": { x: 895, y: 250, wing: "right" },
  "117": { x: 834, y: 293, wing: "right" },
  "118": { x: 895, y: 205, wing: "right" },
  "119": { x: 834, y: 250, wing: "right" },
  "120": { x: 834, y: 205, wing: "right" },

  // Floor 2 (fptu-floor-2.jpg)
  "201": { x: 120, y: 444, wing: "bottom" },
  "202": { x: 155, y: 444, wing: "bottom" },
  "203": { x: 210, y: 444, wing: "bottom" },
  "204": { x: 256, y: 444, wing: "bottom" },
  "205": { x: 302, y: 444, wing: "bottom" },
  "206": { x: 346, y: 444, wing: "bottom" },
  "207": { x: 383, y: 444, wing: "bottom" },
  "208": { x: 435, y: 444, wing: "bottom" },
  "209": { x: 476, y: 444, wing: "bottom" },
  "210": { x: 560, y: 444, wing: "bottom" },
  "211": { x: 700, y: 444, wing: "bottom" },
  "212": { x: 746, y: 444, wing: "bottom" },
  "213": { x: 791, y: 444, wing: "bottom" },
  "214": { x: 836, y: 444, wing: "bottom" },
  "215": { x: 888, y: 444, wing: "bottom" },
  "216": { x: 895, y: 380, wing: "right" },
  "217": { x: 834, y: 380, wing: "right" },
  "218": { x: 895, y: 336, wing: "right" },
  "219": { x: 895, y: 336, wing: "right" },
  "220": { x: 834, y: 336, wing: "right" },

  // Floor 3 (fptu-floor-3.jpg)
  "301": { x: 611, y: 444, wing: "bottom" },
  "302": { x: 655, y: 444, wing: "bottom" },
  "303": { x: 700, y: 444, wing: "bottom" },
  "304": { x: 745, y: 444, wing: "bottom" },
  "305": { x: 790, y: 444, wing: "bottom" },
  "306": { x: 836, y: 444, wing: "bottom" },
  "307": { x: 880, y: 444, wing: "bottom" },
  "308": { x: 834, y: 380, wing: "right" },
  "309": { x: 895, y: 380, wing: "right" },
  "310": { x: 895, y: 336, wing: "right" },
  "311": { x: 834, y: 336, wing: "right" },
  "312": { x: 895, y: 293, wing: "right" },
  "313": { x: 834, y: 293, wing: "right" },
  "314": { x: 895, y: 250, wing: "right" },
  "315": { x: 895, y: 205, wing: "right" },
  "316": { x: 834, y: 250, wing: "right" },
  "317": { x: 834, y: 205, wing: "right" },
  "318": { x: 760, y: 140, wing: "top" },
  "319": { x: 680, y: 110, wing: "top" },
  "320": { x: 560, y: 120, wing: "top" },

  // Floor 4 (fptu-floor-4.jpg)
  "401": { x: 105, y: 260, wing: "left" },
  "402": { x: 105, y: 290, wing: "left" },
  "403": { x: 105, y: 315, wing: "left" },
  "404": { x: 105, y: 340, wing: "left" },
  "405": { x: 105, y: 360, wing: "left" },
  "406": { x: 105, y: 382, wing: "left" },
  "407": { x: 105, y: 444, wing: "bottom" },
  "408": { x: 158, y: 444, wing: "bottom" },
  "409": { x: 210, y: 444, wing: "bottom" },
  "410": { x: 256, y: 444, wing: "bottom" },
  "411": { x: 580, y: 444, wing: "bottom" },
  "412": { x: 655, y: 444, wing: "bottom" },
  "413": { x: 700, y: 444, wing: "bottom" },
  "414": { x: 745, y: 444, wing: "bottom" },
  "415": { x: 790, y: 444, wing: "bottom" },
  "416": { x: 836, y: 444, wing: "bottom" },
  "417": { x: 880, y: 444, wing: "bottom" },
  "418": { x: 895, y: 380, wing: "right" },
  "419": { x: 895, y: 336, wing: "right" },
  "420": { x: 834, y: 336, wing: "right" },

  // Floor 5 (fptu-floor-5.jpg)
  "501": { x: 655, y: 444, wing: "bottom" },
  "502": { x: 700, y: 444, wing: "bottom" },
  "503": { x: 745, y: 444, wing: "bottom" },
  "504": { x: 790, y: 444, wing: "bottom" },
  "505": { x: 835, y: 444, wing: "bottom" },
  "506": { x: 880, y: 444, wing: "bottom" },
  "507": { x: 834, y: 380, wing: "right" },
  "508": { x: 895, y: 380, wing: "right" },
  "509": { x: 895, y: 336, wing: "right" },
  "510": { x: 834, y: 336, wing: "right" },
  "511": { x: 895, y: 293, wing: "right" },
  "512": { x: 834, y: 293, wing: "right" },
  "513": { x: 895, y: 250, wing: "right" },
  "514": { x: 834, y: 250, wing: "right" },
  "515": { x: 895, y: 205, wing: "right" },
  "516": { x: 834, y: 205, wing: "right" },
  "517": { x: 740, y: 135, wing: "top" },
  "518": { x: 560, y: 120, wing: "top" },
  "519": { x: 420, y: 135, wing: "top" },
  "520": { x: 300, y: 145, wing: "top" },

  // Floor 6 (fptu-floor-6.jpg)
  "601": { x: 105, y: 444, wing: "bottom" },
  "602": { x: 158, y: 444, wing: "bottom" },
  "603": { x: 210, y: 444, wing: "bottom" },
  "604": { x: 256, y: 444, wing: "bottom" },
  "605": { x: 298, y: 444, wing: "bottom" },
  "606": { x: 336, y: 444, wing: "bottom" },
  "607": { x: 746, y: 444, wing: "bottom" },
  "608": { x: 791, y: 444, wing: "bottom" },
  "609": { x: 836, y: 444, wing: "bottom" },
  "610": { x: 888, y: 444, wing: "bottom" },
  "611": { x: 895, y: 380, wing: "right" },
  "612": { x: 895, y: 336, wing: "right" },
  "613": { x: 895, y: 293, wing: "right" },
  "614": { x: 895, y: 250, wing: "right" },
  "615": { x: 834, y: 293, wing: "right" },
  "616": { x: 195, y: 336, wing: "left" },
  "617": { x: 105, y: 293, wing: "left" },
  "618": { x: 105, y: 336, wing: "left" },
  "619": { x: 105, y: 380, wing: "left" },
  "620": { x: 195, y: 293, wing: "left" },
};

const FLOOR_MAP_IMAGES: Record<number, string> = {
  1: "/maps/fptu-floor-1.png",
  2: "/maps/fptu-floor-2.jpg",
  3: "/maps/fptu-floor-3.jpg",
  4: "/maps/fptu-floor-4.jpg",
  5: "/maps/fptu-floor-5.jpg",
  6: "/maps/fptu-floor-6.jpg",
};

function parseFloorNumber(roomCode: string | null | undefined, floorLabel?: string | null): number | null {
  if (roomCode) {
    const match = /^([1-6])\d{2}$/.exec(roomCode.trim());
    if (match) return Number(match[1]);
  }
  if (floorLabel) {
    const m = /([1-6])/.exec(floorLabel);
    if (m) return Number(m[1]);
  }
  return null;
}

function getRoomCoord(roomCode: string): RoomCoord {
  const clean = roomCode.trim();
  if (EXACT_ROOM_COORDS[clean]) return EXACT_ROOM_COORDS[clean];
  // Fallback deterministic projection onto bottom/right corridor
  const num = Number(clean.slice(-2)) || 5;
  if (num <= 12) {
    return { x: Math.min(860, 105 + (num - 1) * 65), y: 444, wing: "bottom" };
  }
  return { x: 834, y: Math.max(205, 380 - (num - 13) * 28), wing: "right" };
}

function corridorEntry(pt: RoomCoord): Point {
  if (pt.wing === "bottom") return { x: pt.x, y: 416 };
  if (pt.wing === "right") return { x: 865, y: pt.y };
  if (pt.wing === "left") return { x: 145, y: pt.y };
  return { x: pt.x, y: 175 };
}

/** Build a clean orthogonal polyline walking along FPTU HCMC hallways around Hồ Sen. */
function buildHallwayPath(from: RoomCoord, to: RoomCoord): Point[] {
  const start = { x: from.x, y: from.y };
  const end = { x: to.x, y: to.y };
  const cFrom = corridorEntry(from);
  const cTo = corridorEntry(to);

  const pts: Point[] = [start, cFrom];

  if (from.wing === to.wing) {
    pts.push(cTo, end);
    return pts;
  }

  // Corner junction waypoints of the hallway loop
  const BL = { x: 145, y: 416 };
  const BR = { x: 865, y: 416 };
  const TR = { x: 865, y: 175 };
  const TL = { x: 145, y: 175 };

  const pair = `${from.wing}->${to.wing}`;
  switch (pair) {
    case "bottom->right":
    case "right->bottom":
      pts.push(BR);
      break;
    case "bottom->left":
    case "left->bottom":
      pts.push(BL);
      break;
    case "right->top":
    case "top->right":
      pts.push(TR);
      break;
    case "left->top":
    case "top->left":
      pts.push(TL);
      break;
    case "bottom->top":
      pts.push(cFrom.x > 500 ? BR : BL, cFrom.x > 500 ? TR : TL);
      break;
    case "top->bottom":
      pts.push(cFrom.x > 500 ? TR : TL, cFrom.x > 500 ? BR : BL);
      break;
    case "left->right":
      pts.push(BL, BR);
      break;
    case "right->left":
      pts.push(BR, BL);
      break;
  }

  pts.push(cTo, end);
  return pts;
}

function toPathD(pts: Point[]): string {
  return pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
}

interface FptuWayfindingMapProps {
  currentRoomCode: string;
  currentFloor: string;
  currentMapUrl: string;
  building: string;
  oldRoomCode?: string | null;
  oldRoomFloor?: string | null;
}

export function FptuWayfindingMap({
  currentRoomCode,
  currentFloor,
  currentMapUrl,
  building,
  oldRoomCode,
  oldRoomFloor,
}: FptuWayfindingMapProps) {
  const [mapZoom, setMapZoom] = useState(1);

  const destFloor = parseFloorNumber(currentRoomCode, currentFloor);
  const srcFloor = oldRoomCode ? parseFloorNumber(oldRoomCode, oldRoomFloor) : null;
  const isChanged = Boolean(oldRoomCode && oldRoomCode !== currentRoomCode);
  const isCrossFloor = Boolean(isChanged && srcFloor && destFloor && srcFloor !== destFloor);

  // When changing across floors, let the student toggle between Step 1 (old floor -> stairs) and Step 2 (stairs -> new room)
  const [step, setStep] = useState<"origin" | "destination">("destination");
  const activeStep = isCrossFloor ? step : "destination";

  const activeFloor = activeStep === "origin" && srcFloor ? srcFloor : destFloor;
  const activeMapUrl =
    activeStep === "origin" && srcFloor && FLOOR_MAP_IMAGES[srcFloor]
      ? FLOOR_MAP_IMAGES[srcFloor]
      : currentMapUrl;

  const route = useMemo(() => {
    const destCoord = getRoomCoord(currentRoomCode);
    const hubPoint = ELEVATOR_HUB[activeFloor ?? 1] ?? { x: 455, y: 416 };
    const hubCoord: RoomCoord = { x: hubPoint.x, y: hubPoint.y, wing: "bottom" };

    if (!isChanged) {
      // No room change yet: route from main stairs/elevator to current room
      return {
        points: buildHallwayPath(hubCoord, destCoord),
        startPoint: hubPoint,
        startLabel: "Thang máy / Sảnh",
        startColor: "#3b82f6",
        endPoint: { x: destCoord.x, y: destCoord.y },
        endLabel: `Phòng ${currentRoomCode}`,
        endColor: "#10b981",
        summary: `Từ thang máy / sảnh Tầng ${destFloor ?? ""} đi theo hành lang tới phòng ${currentRoomCode}`,
      };
    }

    if (!isCrossFloor && oldRoomCode) {
      // Same floor: direct hallway route from OLD room -> NEW room
      const srcCoord = getRoomCoord(oldRoomCode);
      return {
        points: buildHallwayPath(srcCoord, destCoord),
        startPoint: { x: srcCoord.x, y: srcCoord.y },
        startLabel: `Phòng cũ ${oldRoomCode}`,
        startColor: "#f43f5e",
        endPoint: { x: destCoord.x, y: destCoord.y },
        endLabel: `Phòng mới ${currentRoomCode}`,
        endColor: "#10b981",
        summary: `Đi trực tiếp cùng tầng từ phòng cũ ${oldRoomCode} → phòng mới ${currentRoomCode}`,
      };
    }

    if (activeStep === "origin" && oldRoomCode) {
      const srcCoord = getRoomCoord(oldRoomCode);
      return {
        points: buildHallwayPath(srcCoord, hubCoord),
        startPoint: { x: srcCoord.x, y: srcCoord.y },
        startLabel: `Phòng cũ ${oldRoomCode}`,
        startColor: "#f43f5e",
        endPoint: hubPoint,
        endLabel: `Thang máy → Tầng ${destFloor}`,
        endColor: "#f59e0b",
        summary: `Chặng 1: Từ phòng cũ ${oldRoomCode} (Tầng ${srcFloor}) ra thang máy / cầu thang để di chuyển sang Tầng ${destFloor}`,
      };
    }

    return {
      points: buildHallwayPath(hubCoord, destCoord),
      startPoint: hubPoint,
      startLabel: `Thang máy (từ Tầng ${srcFloor})`,
      startColor: "#f59e0b",
      endPoint: { x: destCoord.x, y: destCoord.y },
      endLabel: `Phòng mới ${currentRoomCode}`,
      endColor: "#10b981",
      summary: `Chặng 2: Từ thang máy / cầu thang Tầng ${destFloor} đi theo mũi tên tới phòng mới ${currentRoomCode}`,
    };
  }, [activeFloor, activeStep, currentRoomCode, destFloor, isChanged, isCrossFloor, oldRoomCode, srcFloor]);

  const pathD = toPathD(route.points);

  // Smart label placement so pills never clip outside the 1000x562 viewBox
  const clampLabelX = (x: number, w: number) => Math.max(12, Math.min(1000 - w - 12, x - w / 2));
  const labelY = (y: number, preferAbove: boolean) =>
    preferAbove ? Math.max(16, y - 42) : Math.min(522, y + 18);

  const startPillW = Math.max(126, route.startLabel.length * 8.2 + 24);
  const endPillW = Math.max(126, route.endLabel.length * 8.2 + 24);
  const startLabelX = clampLabelX(route.startPoint.x, startPillW);
  const startLabelY = labelY(route.startPoint.y, route.startPoint.y > 220);
  const endLabelX = clampLabelX(route.endPoint.x, endPillW);
  // Offset end label vertically if very close to start label
  const tooClose =
    Math.abs(route.startPoint.x - route.endPoint.x) < 150 &&
    Math.abs(route.startPoint.y - route.endPoint.y) < 60;
  const endLabelY = labelY(route.endPoint.y, tooClose ? false : route.endPoint.y > 220);

  return (
    <div
      className="space-y-4 rounded-2xl border p-5"
      style={{ backgroundColor: "var(--rs-surface)", borderColor: "var(--rs-border)" }}
    >
      {/* Header + Zoom controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold" style={{ color: "var(--rs-text)" }}>
          <Compass className="h-4 w-4" style={{ color: "var(--rs-cyan)" }} />
          <span>
            Sơ đồ thực tế {building} — Tầng {activeFloor ?? currentFloor}
          </span>
        </h3>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setMapZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
            aria-label="Thu nhỏ sơ đồ"
            className="flex h-8 w-8 items-center justify-center rounded-lg border"
            style={{ backgroundColor: "var(--rs-surface-2)", borderColor: "var(--rs-border)", color: "var(--rs-text)" }}
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-11 text-center font-mono text-[11px]" style={{ color: "var(--rs-text-muted)" }}>
            {Math.round(mapZoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setMapZoom((z) => Math.min(2, Number((z + 0.25).toFixed(2))))}
            aria-label="Phóng to sơ đồ"
            className="flex h-8 w-8 items-center justify-center rounded-lg border"
            style={{ backgroundColor: "var(--rs-surface-2)", borderColor: "var(--rs-border)", color: "var(--rs-text)" }}
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setMapZoom(1)}
            aria-label="Đặt lại tỉ lệ"
            className="flex h-8 w-8 items-center justify-center rounded-lg border"
            style={{ backgroundColor: "var(--rs-surface-2)", borderColor: "var(--rs-border)", color: "var(--rs-text)" }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Cross-floor 2-step switcher when old room & new room are on different floors */}
      {isCrossFloor && oldRoomCode && (
        <div
          className="flex flex-wrap items-center gap-2 rounded-xl border p-2"
          style={{ backgroundColor: "var(--rs-surface-2)", borderColor: "var(--rs-border)" }}
        >
          <span className="inline-flex items-center gap-1 px-2 text-[11px] font-bold uppercase" style={{ color: "var(--rs-text-muted)" }}>
            <Layers className="h-3.5 w-3.5" />
            Lộ trình chuyển tầng:
          </span>
          <button
            type="button"
            onClick={() => setStep("origin")}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-all"
            style={
              activeStep === "origin"
                ? { backgroundColor: "var(--rs-rose)", color: "#ffffff" }
                : { backgroundColor: "var(--rs-surface)", color: "var(--rs-text-secondary)" }
            }
          >
            <span>Chặng 1: Tầng {srcFloor} ({oldRoomCode} → Thang máy)</span>
          </button>
          <ArrowRight className="h-3.5 w-3.5" style={{ color: "var(--rs-text-muted)" }} />
          <button
            type="button"
            onClick={() => setStep("destination")}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-all"
            style={
              activeStep === "destination"
                ? { backgroundColor: "var(--rs-emerald)", color: "#ffffff" }
                : { backgroundColor: "var(--rs-surface)", color: "var(--rs-text-secondary)" }
            }
          >
            <span>Chặng 2: Tầng {destFloor} (Thang máy → {currentRoomCode})</span>
          </button>
        </div>
      )}

      {/* Real Floor Plan + Animated SVG Wayfinding Overlay */}
      <div className="overflow-auto rounded-xl border bg-white" style={{ borderColor: "var(--rs-border-strong)" }}>
        <div
          className="relative w-full"
          style={{
            transform: `scale(${mapZoom})`,
            transformOrigin: "top left",
            transition: "transform 200ms cubic-bezier(0.16, 1, 0.3, 1)",
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={activeMapUrl}
            alt={`Sơ đồ thực tế ${building} Tầng ${activeFloor ?? currentFloor} đến phòng ${currentRoomCode}`}
            className="block w-full select-none"
          />

          <svg
            viewBox="0 0 1000 562"
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-label={route.summary}
          >
            <defs>
              <marker
                id="rs-arrow-end"
                viewBox="0 0 12 12"
                refX="9"
                refY="6"
                markerWidth="8"
                markerHeight="8"
                orient="auto-start-reverse"
              >
                <path d="M 1 1 L 11 6 L 1 11 z" fill={route.endColor} />
              </marker>
              <filter id="rs-route-glow" x="-20%" y="-20%" width="140%" height="140%">
                <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#0f172a" floodOpacity="0.45" />
              </filter>
            </defs>

            {/* Route Halo Underlay */}
            <path
              d={pathD}
              fill="none"
              stroke="#ffffff"
              strokeWidth="12"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.9"
            />

            {/* Animated Dashed Wayfinding Path */}
            <path
              d={pathD}
              fill="none"
              stroke={route.endColor}
              strokeWidth="6"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="14 10"
              className="rs-route-dash"
              markerEnd="url(#rs-arrow-end)"
              filter="url(#rs-route-glow)"
            />

            {/* Start Point Marker */}
            <circle cx={route.startPoint.x} cy={route.startPoint.y} r="14" fill={route.startColor} opacity="0.25" />
            <circle
              cx={route.startPoint.x}
              cy={route.startPoint.y}
              r="8"
              fill={route.startColor}
              stroke="#ffffff"
              strokeWidth="3"
            />

            {/* End Point Pulsing Beacon */}
            <circle cx={route.endPoint.x} cy={route.endPoint.y} r="18" fill={route.endColor} opacity="0.28" />
            <circle
              cx={route.endPoint.x}
              cy={route.endPoint.y}
              r="9.5"
              fill={route.endColor}
              stroke="#ffffff"
              strokeWidth="3"
            />

            {/* Start Pill Label */}
            <g filter="url(#rs-route-glow)">
              <rect
                x={startLabelX}
                y={startLabelY}
                width={startPillW}
                height="28"
                rx="14"
                fill={route.startColor}
                stroke="#ffffff"
                strokeWidth="2"
              />
              <text
                x={startLabelX + startPillW / 2}
                y={startLabelY + 18}
                textAnchor="middle"
                fill="#ffffff"
                fontSize="13"
                fontWeight="700"
                fontFamily="system-ui, -apple-system, sans-serif"
              >
                {route.startLabel}
              </text>
            </g>

            {/* End Pill Label */}
            <g filter="url(#rs-route-glow)">
              <rect
                x={endLabelX}
                y={endLabelY}
                width={endPillW}
                height="28"
                rx="14"
                fill={route.endColor}
                stroke="#ffffff"
                strokeWidth="2"
              />
              <text
                x={endLabelX + endPillW / 2}
                y={endLabelY + 18}
                textAnchor="middle"
                fill="#ffffff"
                fontSize="13"
                fontWeight="700"
                fontFamily="system-ui, -apple-system, sans-serif"
              >
                {route.endLabel}
              </text>
            </g>
          </svg>
        </div>
      </div>

      {/* Route Legend & Walking Summary */}
      <div
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs"
        style={{ backgroundColor: "var(--rs-surface-2)", borderColor: "var(--rs-border)" }}
      >
        <div className="flex items-center gap-2 font-medium" style={{ color: "var(--rs-text)" }}>
          <Footprints className="h-4 w-4 shrink-0" style={{ color: "var(--rs-emerald)" }} />
          <span>{route.summary}</span>
        </div>
        <div className="flex items-center gap-3 text-[11px] font-semibold" style={{ color: "var(--rs-text-secondary)" }}>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: route.startColor }} />
            Điểm xuất phát
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: route.endColor }} />
            Phòng đích
          </span>
        </div>
      </div>
    </div>
  );
}
