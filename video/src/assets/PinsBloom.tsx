import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { MONO_STACK } from "../ui";
import { WeekSil } from "./EventBlock";

export const PIN_NAMES = [
  "4px of intent", "Visible magnetism", "The weld", "Origin ghost", "Ramped auto-scroll",
  "Mid-gesture promotion", "Forgiving handles", "Failure has physics", "Magnetic alignment",
  "The keyboard spring", "Preview on the real thing", "Menus grow from the pointer",
  "Chrome on demand", "Duration that keeps up", "Keys you don't own",
];

const POS: [number, number][] = [
  [16, 24], [34, 18], [52, 30], [70, 20], [86, 32],
  [12, 52], [28, 44], [46, 56], [63, 46], [80, 58],
  [20, 76], [38, 68], [56, 80], [73, 72], [89, 82],
];

/** [pin index, frame the tooltip shows] */
const CALLOUTS: [number, number][] = [
  [2, 62],
  [7, 92],
  [14, 122],
];

export const pinsBloomFrames = () => 160;

/** ⌥D flips design mode and the 15 pins bloom in a stagger; three names get their moment. */
export const PinsBloom: React.FC<{ at?: number }> = ({ at = 0 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const f = frame - at;
  return (
    <AbsoluteFill>
      <div style={{ position: "absolute", inset: "10% 6% 8%", borderRadius: 20, border: "1px solid rgba(255,255,255,0.07)", overflow: "visible" }}>
        <WeekSil style={{ borderRadius: 20, overflow: "hidden" }} />
        {POS.map(([x, y], i) => {
          const t = spring({ frame: f - 8 - i * 2.2, fps, config: { damping: 14, stiffness: 260, mass: 0.7 } });
          const callout = CALLOUTS.find(([p]) => p === i);
          const tipT = callout
            ? spring({ frame: f - callout[1], fps, config: { damping: 16, stiffness: 220 } }) *
              interpolate(f, [callout[1] + 26, callout[1] + 32], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
            : 0;
          const hot = tipT > 0.05;
          return (
            <div key={i} style={{ position: "absolute", left: `${x}%`, top: `${y}%` }}>
              <div
                style={{
                  position: "absolute",
                  width: 44,
                  height: 44,
                  margin: -22,
                  borderRadius: "50%",
                  background: "#818cf8",
                  color: "#0b0d1e",
                  fontFamily: MONO_STACK,
                  fontSize: 19,
                  fontWeight: 700,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  transform: `scale(${t * (hot ? 1.18 : 1)})`,
                  opacity: Math.min(1, t * 1.5),
                  boxShadow: hot
                    ? "0 0 0 9px rgba(129,140,248,0.3), 0 8px 30px rgba(129,140,248,0.7)"
                    : "0 8px 26px rgba(129,140,248,0.5)",
                }}
              >
                {i + 1}
              </div>
              {callout ? (
                <div
                  style={{
                    position: "absolute",
                    transform: `translate(-50%, ${-74 - (1 - tipT) * 10}px)`,
                    opacity: tipT,
                    padding: "10px 20px",
                    borderRadius: 13,
                    background: "rgba(8,9,14,0.92)",
                    border: "1px solid rgba(129,140,248,0.42)",
                    fontSize: 26,
                    fontWeight: 500,
                    color: "#e6e7ef",
                    whiteSpace: "nowrap",
                  }}
                >
                  {PIN_NAMES[i]}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
