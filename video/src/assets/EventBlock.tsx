import React from "react";

export type EventHue = "blue" | "violet" | "emerald" | "amber" | "rose";

/** [400, 100, 500, 950] — the exact Tailwind v4 steps event-palette.ts resolves to. */
export const HUE_STEPS: Record<EventHue, [string, string, string, string]> = {
  blue: ["oklch(70.7% .165 254.624)", "oklch(93.2% .032 255.585)", "oklch(62.3% .214 259.815)", "oklch(28.2% .091 267.935)"],
  violet: ["oklch(70.2% .183 293.541)", "oklch(94.3% .029 294.588)", "oklch(60.6% .25 292.717)", "oklch(28.3% .141 291.089)"],
  emerald: ["oklch(76.5% .177 163.223)", "oklch(95% .052 163.051)", "oklch(69.6% .17 162.48)", "oklch(26.2% .051 172.552)"],
  amber: ["oklch(82.8% .189 84.429)", "oklch(96.2% .059 95.617)", "oklch(76.9% .188 70.08)", "oklch(27.9% .077 45.635)"],
  rose: ["oklch(71.2% .194 13.428)", "oklch(94.1% .03 12.58)", "oklch(64.5% .246 16.439)", "oklch(27.1% .105 12.094)"],
};

export const HUES = Object.keys(HUE_STEPS) as EventHue[];

/** The real event-block.tsx recipe: tint bg, 3px inset pill bar, oklab ink mixes. `s` scales the 1× CSS-px design. */
export const EventBlock: React.FC<{
  title: string;
  time?: string;
  hue?: EventHue;
  selected?: boolean;
  scheme?: "dark" | "light";
  fg?: string;
  bg?: string;
  s?: number;
  style?: React.CSSProperties;
}> = ({ title, time, hue = "violet", selected, scheme = "dark", fg = "#f2f2f5", bg = "#050507", s = 2, style }) => {
  const [c400, c100, c500, c950] = HUE_STEPS[hue];
  const dark = scheme === "dark";
  const c = dark ? c400 : c500;
  const ink = `color-mix(in oklab, ${dark ? c100 : c950} 70%, ${fg})`;
  return (
    <div
      style={{
        position: "relative",
        display: "flex",
        flexDirection: "column",
        gap: 2 * s,
        overflow: "hidden",
        borderRadius: 6 * s,
        padding: `${6 * s}px ${8 * s}px ${6 * s}px ${10 * s}px`,
        background: `color-mix(in oklab, ${c} ${dark ? 16 : 12}%, transparent)`,
        color: ink,
        boxShadow: selected
          ? `0 0 0 ${2 * s}px color-mix(in oklab, ${c} 70%, transparent), 0 ${14 * s}px ${40 * s}px rgba(0,0,0,0.45)`
          : undefined,
        ...style,
      }}
    >
      <span style={{ position: "absolute", top: 4 * s, bottom: 4 * s, left: 4 * s, width: 3 * s, borderRadius: 999, background: c }} />
      <span style={{ fontSize: 13 * s, fontWeight: 600, lineHeight: 1.25, whiteSpace: "nowrap" }}>{title}</span>
      {time ? (
        <span style={{ fontSize: 11 * s, lineHeight: 1.3, whiteSpace: "nowrap", color: `color-mix(in oklab, ${ink} 90%, ${bg})` }}>
          {time}
        </span>
      ) : null}
    </div>
  );
};

/** Faint week-grid silhouette so overlays sit over something calendar-shaped. */
export const WeekSil: React.FC<{ style?: React.CSSProperties }> = ({ style }) => (
  <div
    style={{
      position: "absolute",
      inset: 0,
      backgroundImage:
        "linear-gradient(90deg, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px)",
      backgroundSize: "calc(100%/7) 100%, 100% 12.5%",
      ...style,
    }}
  />
);
