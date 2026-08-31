import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Keycap } from "../ui";

export type Chord = { keys: string[]; hint: string };

export const CHORDS: Chord[] = [
  { keys: ["C"], hint: "Create event" },
  { keys: ["1"], hint: "Recolor 1–5" },
  { keys: ["⌘", "↵"], hint: "Save" },
  { keys: ["⌘", "V"], hint: "Paste at the hovered slot" },
  { keys: ["⌥", "⇧", "↑"], hint: "Grow from the end" },
  { keys: ["⌘", "Z"], hint: "Undo — animated back into place" },
  { keys: ["⌥", "D"], hint: "Design mode" },
  { keys: ["?"], hint: "Keys you don't own — remap anything" },
];

/** Self-driven chord montage — no capture markers needed. */
export const ChordMontage: React.FC<{ at?: number; per?: number; chords?: Chord[]; bottom?: number; size?: number }> = ({
  at = 0,
  per = 20,
  chords = CHORDS,
  bottom = 220,
  size = 76,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const f = frame - at;
  const idx = Math.min(chords.length - 1, Math.floor(f / per));
  if (f < 0) return null;
  const c = chords[idx];
  const start = idx * per;
  const last = idx === chords.length - 1;
  const pop = spring({ frame: f - start, fps, config: { damping: 14, stiffness: 260, mass: 0.7 } });
  const out = last ? 1 : interpolate(f, [start + per - 5, start + per], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const pressed = f - start < 5;
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 18,
        opacity: out,
        transform: `scale(${0.85 + pop * 0.15}) translateY(${(1 - pop) * 16}px)`,
      }}
    >
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        {c.keys.map((k, i) => (
          <Keycap key={i} label={k} size={size} pressed={pressed} />
        ))}
      </div>
      <div
        style={{
          fontSize: 28,
          color: "#e6e7ef",
          fontWeight: 500,
          padding: "10px 22px",
          borderRadius: 14,
          background: "rgba(8,9,14,0.78)",
          border: "1px solid rgba(255,255,255,0.1)",
        }}
      >
        {c.hint}
      </div>
    </div>
  );
};

export const chordMontageFrames = (per = 20, chords = CHORDS) => chords.length * per;
