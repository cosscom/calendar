import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { MONO_STACK } from "../ui";
import { EventBlock } from "./EventBlock";

/** [name, family, bg] from packages/kloq/src/lib/themes.ts swatches. */
const THEMES: [string, string, string][] = [
  ["Coss", "coss", "#ffffff"], ["Midnight", "coss", "#0a0f1e"], ["Paper", "coss", "#f7f2e9"],
  ["Forest", "coss", "#f4f7f4"], ["Ultraviolet", "coss", "#f5f1fe"], ["Terminal", "coss", "#0a0f0a"],
  ["Rosé", "coss", "#fdf4f6"], ["Dracula", "editor", "#282a36"], ["Nord", "editor", "#2e3440"],
  ["Tokyo Night", "editor", "#1a1b26"], ["Catppuccin", "editor", "#1e1e2e"], ["Gruvbox", "editor", "#282828"],
  ["Solarized", "editor", "#fdf6e3"], ["One", "editor", "#282c34"], ["Cal.com", "saas", "#ffffff"],
  ["Graphite", "saas", "#08090a"], ["Ember", "saas", "#07080a"], ["Geist", "saas", "#000000"],
  ["Ivory", "saas", "#f9f9f9"],
];

const lum = (h: string) => {
  const n = parseInt(h.slice(1), 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
};

export const THEME_PER = 9;
export const themeCycleFrames = (intro = 14, hold = 26) => intro + THEMES.length * THEME_PER + hold;

/** Rapid cycle through all 19 themes — surfaces change, the event palette holds. */
export const ThemeCycle: React.FC<{ at?: number; intro?: number }> = ({ at = 0, intro = 14 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const f = frame - at;
  const idx = Math.max(0, Math.min(THEMES.length - 1, Math.floor((f - intro) / THEME_PER)));
  const [name, family, bg] = THEMES[idx];
  const light = lum(bg) > 0.5;
  const fg = light ? "#14161c" : "#f4f5f9";
  const scheme = light ? "light" : "dark";
  const inT = spring({ frame: f, fps, config: { damping: 18, stiffness: 190 } });
  const segF = f - intro - idx * THEME_PER;
  const namePop = spring({ frame: segF, fps, config: { damping: 20, stiffness: 300 } });

  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 90, opacity: inT, transform: `translateY(${(1 - inT) * 20}px)` }}>
        <div
          style={{
            width: 560,
            borderRadius: 26,
            padding: 26,
            background: bg,
            border: `1px solid ${light ? "rgba(0,0,0,0.15)" : "rgba(255,255,255,0.14)"}`,
            boxShadow: "0 50px 130px rgba(0,0,0,0.55)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 11, marginBottom: 20 }}>
            {[0, 1, 2].map((i) => (
              <i key={i} style={{ width: 13, height: 13, borderRadius: "50%", background: light ? "rgba(0,0,0,0.2)" : "rgba(255,255,255,0.25)" }} />
            ))}
            <b style={{ fontSize: 24, fontWeight: 600, color: fg }}>October</b>
          </div>
          <div style={{ height: 13, width: "70%", borderRadius: 8, background: light ? "rgba(0,0,0,0.1)" : "rgba(255,255,255,0.12)", margin: "13px 0" }} />
          <EventBlock title="Standup" time="9:00 – 9:15" hue="blue" scheme={scheme} fg={fg} bg={bg} s={1.9} style={{ margin: "13px 0" }} />
          <EventBlock title="Design sync" time="11:30 – 12:15" hue="emerald" scheme={scheme} fg={fg} bg={bg} s={1.9} style={{ margin: "13px 0" }} />
          <EventBlock title="Focus block" time="14:00 – 16:00" hue="rose" scheme={scheme} fg={fg} bg={bg} s={1.9} style={{ margin: "13px 0" }} />
          <div style={{ height: 13, width: "45%", borderRadius: 8, background: light ? "rgba(0,0,0,0.1)" : "rgba(255,255,255,0.12)", margin: "13px 0 4px" }} />
        </div>
        <div style={{ width: 560 }}>
          <div
            style={{
              fontSize: 92,
              fontWeight: 800,
              letterSpacing: -2.5,
              color: "#f2f2f5",
              lineHeight: 1.05,
              transform: `translateY(${(1 - namePop) * 10}px)`,
              opacity: 0.4 + 0.6 * namePop,
            }}
          >
            {name}
          </div>
          <div style={{ fontFamily: MONO_STACK, fontSize: 24, color: "#8b90a3", marginTop: 16 }}>
            {family} family · light + dark
          </div>
          <div style={{ fontFamily: MONO_STACK, fontSize: 20, color: "#5d6274", marginTop: 10 }}>
            {idx + 1} / {THEMES.length} · 4.5:1 measured
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
