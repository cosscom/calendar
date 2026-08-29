import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { CalendarMock, MockEvent } from "../CalendarMock";
import { Scene, SceneTitle } from "../Scene";
import { DRACULA, MIDNIGHT, NORD, Palette, SOLARIZED, TOKYO } from "../theme";
import { FadeIn } from "../ui";

const THEMES: Palette[] = [MIDNIGHT, DRACULA, NORD, TOKYO, SOLARIZED];
const HOLD = 40;
const XFADE = 10;

const EVENTS: MockEvent[] = [
  { id: "standup", title: "Standup", day: 0, start: 9, duration: 0.5, color: "emerald" },
  { id: "review", title: "Design review", day: 1, start: 10, duration: 1.5, color: "blue" },
  { id: "lunch", title: "Lunch at Padella", day: 5, start: 13, duration: 1, color: "amber" },
  { id: "1on1", title: "1:1 with Priya", day: 2, start: 9.5, duration: 1, color: "violet" },
  { id: "retro", title: "Sprint retro", day: 4, start: 15, duration: 1, color: "rose" },
];

export const ThemesScene: React.FC = () => {
  const frame = useCurrentFrame();
  const idx = Math.min(Math.floor(frame / HOLD), THEMES.length - 1);
  const local = frame - idx * HOLD;
  const fadeIn = idx === 0 ? 1 : interpolate(local, [0, XFADE], [0, 1], { extrapolateRight: "clamp" });
  const prev = THEMES[Math.max(idx - 1, 0)];
  const cur = THEMES[idx];

  return (
    <Scene>
      <SceneTitle kicker="Yours" title="14 themes, each tuned light and dark" />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "flex-end", paddingBottom: 110 }}>
        <FadeIn delay={2} rise={30}>
          <div style={{ position: "relative", width: 1500, height: 700 }}>
            {idx > 0 && fadeIn < 1 ? (
              <div style={{ position: "absolute", inset: 0 }}>
                <CalendarMock palette={prev} events={EVENTS} width={1500} height={700} title={`kloq — ${prev.name}`} />
              </div>
            ) : null}
            <div style={{ position: "absolute", inset: 0, opacity: fadeIn }}>
              <CalendarMock palette={cur} events={EVENTS} width={1500} height={700} title={`kloq — ${cur.name}`} />
            </div>
          </div>
        </FadeIn>
      </AbsoluteFill>

      {/* theme pills */}
      <div
        style={{
          position: "absolute",
          bottom: 36,
          left: 0,
          right: 0,
          display: "flex",
          justifyContent: "center",
          gap: 16,
        }}
      >
        {THEMES.map((t, i) => (
          <div
            key={t.name}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "10px 20px",
              borderRadius: 999,
              background: i === idx ? "rgba(255,255,255,0.1)" : "rgba(255,255,255,0.03)",
              border: `1px solid ${i === idx ? "rgba(255,255,255,0.25)" : "rgba(255,255,255,0.07)"}`,
              color: i === idx ? "#f4f4f8" : "#6b7080",
              fontSize: 22,
              fontWeight: 600,
            }}
          >
            <span
              style={{
                width: 18,
                height: 18,
                borderRadius: 9,
                background: t.primary,
                border: "1px solid rgba(255,255,255,0.3)",
              }}
            />
            {t.name}
          </div>
        ))}
      </div>
    </Scene>
  );
};
