import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";

const TEXT = "Standup every weekday 9:30–9:45 at HQ #team";

const TOKENS: { find: string; color: string }[] = [
  { find: "every weekday", color: "#fbbf24" },
  { find: "9:30–9:45", color: "#4ade80" },
  { find: "at HQ", color: "#fb923c" },
  { find: "#team", color: "#f472b6" },
];

const colorAt = (i: number) => {
  for (const t of TOKENS) {
    const start = TEXT.indexOf(t.find);
    if (i >= start && i < start + t.find.length) return t.color;
  }
  return null;
};

export const QUICK_ADD_CPF = 0.75;
export const quickAddFrames = (hold = 40) => Math.ceil(TEXT.length / QUICK_ADD_CPF) + hold;

/** Quick add with live token underlines — the overlay the plan says is missing from the cut. */
export const QuickAdd: React.FC<{ at?: number }> = ({ at = 0 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const f = frame - at;
  const typed = Math.max(0, Math.floor(f * QUICK_ADD_CPF));
  const boxT = spring({ frame: f, fps, config: { damping: 18, stiffness: 190 } });
  const caret = Math.floor(f / 14) % 2 === 0 || typed < TEXT.length;

  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      <div
        style={{
          width: 1240,
          borderRadius: 22,
          background: "rgba(10,11,17,0.92)",
          border: "1px solid rgba(255,255,255,0.1)",
          boxShadow: "0 50px 130px rgba(0,0,0,0.6)",
          padding: "30px 38px",
          fontSize: 42,
          lineHeight: 1.5,
          color: "#f2f2f5",
          opacity: boxT,
          transform: `translateY(${(1 - boxT) * 20}px)`,
        }}
      >
        {[...TEXT].slice(0, typed).map((ch, i) => {
          const c = colorAt(i);
          return (
            <span
              key={i}
              style={
                c
                  ? { borderBottom: `4px solid ${c}`, background: `color-mix(in srgb, ${c} 11%, transparent)`, borderRadius: 3, paddingBottom: 2 }
                  : undefined
              }
            >
              {ch}
            </span>
          );
        })}
        <span style={{ color: "#818cf8", opacity: caret ? 1 : 0 }}>▏</span>
      </div>
      <div style={{ display: "flex", gap: 26, marginTop: 34, opacity: interpolate(f, [12, 26], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) }}>
        {[
          ["repeat", "#fbbf24"],
          ["time", "#4ade80"],
          ["place", "#fb923c"],
          ["tag", "#f472b6"],
        ].map(([label, c]) => (
          <span key={label} style={{ display: "inline-flex", alignItems: "center", gap: 10, fontSize: 22, color: "#8b90a3" }}>
            <i style={{ width: 26, height: 5, borderRadius: 3, background: c }} />
            {label}
          </span>
        ))}
      </div>
    </AbsoluteFill>
  );
};
