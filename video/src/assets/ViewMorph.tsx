import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { MONO_STACK } from "../ui";
import { EventBlock } from "./EventBlock";

type Rect = { x: number; y: number; w: number; h: number };
type View = { label: string; cols?: number; grid?: [number, number]; rows?: number; year?: boolean; block: Rect };

const VIEWS: View[] = [
  { label: "day", cols: 1, block: { x: 6, y: 22, w: 88, h: 16 } },
  { label: "3-day", cols: 3, block: { x: 35.3, y: 30, w: 27, h: 26 } },
  { label: "n-day", cols: 5, block: { x: 22.8, y: 26, w: 17, h: 30 } },
  { label: "week", cols: 7, block: { x: 30.4, y: 18, w: 12.3, h: 34 } },
  { label: "month", grid: [7, 5], block: { x: 14.7, y: 22, w: 13.5, h: 15 } },
  { label: "year", year: true, block: { x: 29, y: 42, w: 11, h: 8 } },
  { label: "agenda", rows: 6, block: { x: 6, y: 34, w: 88, h: 11 } },
];

const PILL_W = [88, 118, 118, 104, 118, 104, 132];
const PILL_GAP = 6;
const pillX = (i: number) => PILL_W.slice(0, i).reduce((a, w) => a + w + PILL_GAP, 0);

const Sil: React.FC<{ v: View; opacity: number }> = ({ v, opacity }) => {
  const line = "rgba(255,255,255,0.07)";
  const faint = "rgba(255,255,255,0.035)";
  let bg: React.CSSProperties = {};
  if (v.cols)
    bg = {
      backgroundImage: `linear-gradient(90deg, ${line} 1px, transparent 1px), linear-gradient(${faint} 1px, transparent 1px)`,
      backgroundSize: `calc(100%/${v.cols}) 100%, 100% 12.5%`,
    };
  else if (v.grid)
    bg = {
      backgroundImage: `linear-gradient(90deg, ${line} 1px, transparent 1px), linear-gradient(${line} 1px, transparent 1px)`,
      backgroundSize: `calc(100%/${v.grid[0]}) calc(100%/${v.grid[1]})`,
    };
  else if (v.rows)
    bg = { backgroundImage: `linear-gradient(${line} 1px, transparent 1px)`, backgroundSize: `100% calc(100%/${v.rows})` };
  return (
    <div style={{ position: "absolute", inset: 0, opacity, ...bg }}>
      {v.year
        ? Array.from({ length: 12 }, (_, i) => (
            <div
              key={i}
              style={{
                position: "absolute",
                left: `${(i % 4) * 25 + 1.5}%`,
                top: `${Math.floor(i / 4) * 33.4 + 2}%`,
                width: "22%",
                height: "28%",
                borderRadius: 10,
                background: "rgba(255,255,255,0.035)",
                border: "1px solid rgba(255,255,255,0.05)",
              }}
            />
          ))
        : null}
    </div>
  );
};

export const VIEW_MORPH_PER = 26;
export const viewMorphFrames = () => VIEWS.length * VIEW_MORPH_PER + 20;

/** One held, selected event FLIPs through all seven layouts on a settle spring. */
export const ViewMorph: React.FC<{ at?: number }> = ({ at = 0 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const f = frame - at;
  const seg = Math.max(0, Math.min(VIEWS.length - 1, Math.floor(f / VIEW_MORPH_PER)));
  const t = seg === 0 ? 1 : spring({ frame: f - seg * VIEW_MORPH_PER, fps, config: { damping: 17, stiffness: 170 } });
  const a = VIEWS[Math.max(0, seg - 1)].block;
  const b = VIEWS[seg].block;
  const r: Rect = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, w: a.w + (b.w - a.w) * t, h: a.h + (b.h - a.h) * t };
  const pillFrom = pillX(Math.max(0, seg - 1));
  const pillTo = pillX(seg);
  const pillWFrom = PILL_W[Math.max(0, seg - 1)];
  const pillWTo = PILL_W[seg];
  const fade = interpolate(f - seg * VIEW_MORPH_PER, [0, 7], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const barW = PILL_W.reduce((s, w) => s + w, 0) + PILL_GAP * (PILL_W.length - 1);

  return (
    <AbsoluteFill>
      <div
        style={{
          position: "absolute",
          top: 64,
          left: "50%",
          transform: "translateX(-50%)",
          display: "flex",
          gap: PILL_GAP,
          padding: 8,
          borderRadius: 999,
          background: "rgba(8,9,14,0.8)",
          border: "1px solid rgba(255,255,255,0.09)",
          width: barW + 16,
        }}
      >
        <div
          style={{
            position: "absolute",
            top: 8,
            left: 8 + pillFrom + (pillTo - pillFrom) * t,
            width: pillWFrom + (pillWTo - pillWFrom) * t,
            height: "calc(100% - 16px)",
            borderRadius: 999,
            background: "rgba(129,140,248,0.16)",
            border: "1px solid rgba(129,140,248,0.42)",
          }}
        />
        {VIEWS.map((v, i) => (
          <div
            key={v.label}
            style={{
              position: "relative",
              width: PILL_W[i],
              textAlign: "center",
              fontFamily: MONO_STACK,
              fontSize: 21,
              fontWeight: 600,
              padding: "10px 0",
              color: i === seg ? "#dfe3ff" : "#8b90a3",
            }}
          >
            {v.label}
          </div>
        ))}
      </div>
      <div style={{ position: "absolute", left: "6%", right: "6%", top: 160, bottom: 70 }}>
        {VIEWS.map((v, i) => (
          <Sil key={v.label} v={v} opacity={i === seg ? fade : i === seg - 1 ? 1 - fade : 0} />
        ))}
        <div style={{ position: "absolute", left: `${r.x}%`, top: `${r.y}%`, width: `${r.w}%`, height: `${r.h}%` }}>
          <EventBlock title="Design sync" time="9:30 – 10:15" hue="violet" selected s={1.8} style={{ height: "100%" }} />
        </div>
      </div>
    </AbsoluteFill>
  );
};
