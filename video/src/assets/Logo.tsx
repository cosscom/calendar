import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";

/**
 * The lockup from src/components/kloq-wordmark.tsx — same paths, same HANDS geometry.
 * Both clocks read 4:04 (hour 122° from twelve, minute 24°), minute hand in now-line red.
 */
const RED = "#ef4444";
const RING_C = 2 * Math.PI * 7.6;

const eo3 = (t: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);

const K_PATH =
  "M376 352L376 667L417 667L820 1118L1125 1118L631 567L577 567ZM138 0L138 1490L398 1490L398 0ZM839 0L473 509L649 693L1151 0Z";
const L_PATH = "M398 1490L398 0L138 0L138 1490Z";
const Q_PATH =
  "M1141 -418L881 -418L881 177L870 177Q850 137 811.5 91Q773 45 710 12.5Q647 -20 550 -20Q418 -20 313.5 47.5Q209 115 149 244Q89 373 89 557Q89 743 150.5 871.5Q212 1000 316.5 1066Q421 1132 549 1132Q649 1132 712.5 1098.5Q776 1065 813.5 1019Q851 973 870 933L886 933L886 1118L1141 1118ZM621 194Q706 194 765 239.5Q824 285 855 367Q886 449 886 558Q886 667 855.5 747.5Q825 828 765.5 873Q706 918 621 918Q533 918 474 871.5Q415 825 385 743.5Q355 662 355 558Q355 454 385 371.5Q415 289 474.5 241.5Q534 194 621 194Z";

export const Mark: React.FC<{
  size: number;
  /** 0..1 progress of the reveal; 1 = at rest reading 4:04 */
  t?: { pop: number; ring: number; hour: number; minute: number; opacity: number };
}> = ({ size, t }) => {
  const p = t ?? { pop: 1, ring: 1, hour: 1, minute: 1, opacity: 1 };
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} style={{ opacity: p.opacity, display: "block" }}>
      <g transform={`translate(16 16) scale(${0.6 + 0.4 * p.pop}) translate(-16 -16)`}>
        <rect width="32" height="32" rx="7" fill="#f2f2f5" />
        <g fill="none" strokeLinecap="round">
          <circle
            cx="16"
            cy="16"
            r="7.6"
            stroke="#050507"
            strokeWidth="2.8"
            strokeDasharray={RING_C}
            strokeDashoffset={RING_C * (1 - p.ring)}
          />
          <g transform={`rotate(${122 * p.hour} 16 16)`}>
            <path d="M16 16L16 11.7" stroke="#050507" strokeWidth="2.6" />
          </g>
          <g transform={`rotate(${384 * p.minute} 16 16)`}>
            <path d="M16 16L16 10" stroke={RED} strokeWidth="2.6" />
          </g>
        </g>
      </g>
    </svg>
  );
};

/** Tile pops, ring draws, hour eases to 122°, minute takes a full lap and springs into 4:04. */
export const MarkReveal: React.FC<{ at?: number; size?: number }> = ({ at = 0, size = 340 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const f = frame - at;
  const t = {
    opacity: interpolate(f, [0, 5], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
    pop: spring({ frame: f, fps, config: { damping: 14, stiffness: 260, mass: 0.7 } }),
    ring: eo3((f - 3) / 16),
    hour: eo3((f - 6) / 22),
    minute: spring({ frame: f - 9, fps, config: { damping: 13, stiffness: 120 } }),
  };
  return <Mark size={size} t={t} />;
};

const Word: React.FC<{ height: number; unit: (i: number) => { opacity: number; y: number; blur: number }; hands: number }> = ({
  height,
  unit,
  hands,
}) => (
  <svg viewBox="0 22 205.21 101" height={height} fill="currentColor" style={{ overflow: "visible", display: "block" }}>
    <g transform="translate(0 5)">
      {[K_PATH, L_PATH].map((d, i) => {
        const u = unit(i);
        return (
          <g key={i} opacity={u.opacity} transform={`translate(0 ${u.y})`} filter={u.blur ? `blur(${u.blur}px)` : undefined}>
            <path transform={`translate(${i === 0 ? 0 : 56.25} 99.2) scale(0.05 -0.05)`} d={d} />
          </g>
        );
      })}
      {(() => {
        const u = unit(2);
        return (
          <g opacity={u.opacity} transform={`translate(0 ${u.y})`} filter={u.blur ? `blur(${u.blur}px)` : undefined}>
            <g fill="none" strokeLinecap="round">
              <circle cx="112.15" cy="71.5" r="23.3" stroke="currentColor" strokeWidth="11" />
              <g transform={`rotate(${-160 * (1 - hands)} 112.15 71.5)`}>
                <path d="M112.15 71.5L121.5 77.3" stroke="currentColor" strokeWidth="8" />
                <path d="M112.15 71.5L118.5 57.3" stroke={RED} strokeWidth="8" />
              </g>
            </g>
          </g>
        );
      })()}
      {(() => {
        const u = unit(3);
        return (
          <g opacity={u.opacity} transform={`translate(0 ${u.y})`} filter={u.blur ? `blur(${u.blur}px)` : undefined}>
            <path transform="translate(141.31 99.2) scale(0.05 -0.05)" d={Q_PATH} />
          </g>
        );
      })()}
    </g>
  </svg>
);

/** Tile pops in, then k · l · o · q stagger up through a blur, and the o's hands wind into 4:04 last. */
export const LockupReveal: React.FC<{ at?: number; size?: number; color?: string }> = ({ at = 0, size = 220, color = "#f2f2f5" }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const f = frame - at;
  const pop = spring({ frame: f, fps, config: { damping: 14, stiffness: 260, mass: 0.7 } });
  const unit = (i: number) => {
    const p = eo3((f - 6 - i * 4) / 13);
    return { opacity: p, y: (1 - p) * 13, blur: (1 - p) * 5 };
  };
  const hands = spring({ frame: f - 24, fps, config: { damping: 12, stiffness: 150 } });
  return (
    <div style={{ display: "flex", alignItems: "center", gap: size * 0.09, color }}>
      <div style={{ opacity: interpolate(f, [0, 5], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }), transform: `scale(${0.7 + 0.3 * pop})` }}>
        <Mark size={size} t={{ pop: 1, ring: 1, hour: 1, minute: 1, opacity: 1 }} />
      </div>
      <Word height={size * 0.8} unit={unit} hands={hands} />
    </div>
  );
};

export const Lockup: React.FC<{ size?: number; color?: string; style?: React.CSSProperties }> = ({ size = 120, color = "#f2f2f5", style }) => (
  <div style={{ display: "flex", alignItems: "center", gap: size * 0.09, color, ...style }}>
    <Mark size={size} />
    <Word height={size * 0.8} unit={() => ({ opacity: 1, y: 0, blur: 0 })} hands={1} />
  </div>
);
