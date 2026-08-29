import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { CameraCapture, toScene } from "../Capture";
import markers from "../markers/cold-open.json";
import { MONO_STACK } from "../ui";

const RELEASE = markers.markers.find((m) => m.label === "release")!.frame;
export const COLD_FROM = RELEASE - 36;
const FROM = COLD_FROM;

/** damped spring, the shape the engine samples into CSS linear() */
const springPath = (w: number, h: number, stiffness = 380, damping = 30, mass = 1) => {
  const pts: string[] = [];
  const n = 80;
  const w0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  const wd = w0 * Math.sqrt(1 - zeta * zeta);
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * 0.55;
    const x = 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t));
    pts.push(`${(i / n) * w},${h - x * h * 0.8 - h * 0.1}`);
  }
  return "M" + pts.join(" L");
};

export const ColdOpen: React.FC = () => {
  const frame = useCurrentFrame();
  const release = toScene(RELEASE, FROM);
  const draw = interpolate(frame, [release, release + 40], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const fadeIn = interpolate(frame, [0, 10], [0, 1], { extrapolateRight: "clamp" });
  const fadeOut = interpolate(frame, [88, 100], [1, 0], { extrapolateLeft: "clamp" });
  const W = 420;
  const H = 150;
  return (
    <AbsoluteFill style={{ background: "#04050a", opacity: fadeIn * fadeOut }}>
      <CameraCapture name="cold-open" track={markers} from={FROM} zoom={1.55} smooth={0.08} />
      <AbsoluteFill style={{ background: "radial-gradient(70% 70% at 60% 50%, transparent 40%, rgba(4,5,10,0.55) 100%)" }} />
      <div
        style={{
          position: "absolute",
          left: 96,
          bottom: 96,
          opacity: draw,
          transform: `translateY(${(1 - draw) * 12}px)`,
          padding: "22px 26px",
          borderRadius: 18,
          background: "rgba(6,7,12,0.78)",
          border: "1px solid rgba(255,255,255,0.1)",
          backdropFilter: "blur(10px)",
        }}
      >
        <svg width={W} height={H} style={{ display: "block", overflow: "visible" }}>
          <line x1={0} y1={H * 0.1} x2={W} y2={H * 0.1} stroke="rgba(255,255,255,0.12)" strokeDasharray="4 6" />
          <path
            d={springPath(W, H)}
            fill="none"
            stroke="#818cf8"
            strokeWidth={3.5}
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray={1}
            strokeDashoffset={1 - draw}
          />
        </svg>
        <div style={{ fontFamily: MONO_STACK, color: "#aab0c2", fontSize: 20, marginTop: 14, display: "flex", gap: 22 }}>
          <span>settle</span>
          <span style={{ color: "#e6e7ef" }}>spring(380, 30)</span>
          <span>→ CSS linear()</span>
          <span style={{ color: "#6b7080" }}>533 ms</span>
        </div>
      </div>
    </AbsoluteFill>
  );
};
