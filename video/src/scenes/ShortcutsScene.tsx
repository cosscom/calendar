import React from "react";
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { CalendarMock, MockEvent } from "../CalendarMock";
import { Scene, SceneTitle } from "../Scene";
import { MIDNIGHT } from "../theme";
import { AnimatedKeycap, FadeIn } from "../ui";

const HOUR_H = (760 - 52 - 64) / 11;

const SELECT_AT = 45;
const NUDGE1 = 90;
const NUDGE2 = 108;
const RECOLOR = 150;
const UNDO = 200;

export const ShortcutsScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const n1 = spring({ frame: frame - NUDGE1, fps, config: { damping: 20, mass: 0.6 } });
  const n2 = spring({ frame: frame - NUDGE2, fps, config: { damping: 20, mass: 0.6 } });
  const undo = spring({ frame: frame - UNDO, fps, config: { damping: 20, mass: 0.6 } });
  const pulse = spring({ frame: frame - RECOLOR, fps, config: { damping: 12, mass: 0.5 } });

  const dy = (n1 + n2) * 0.25 * HOUR_H * (1 - undo);
  const selected = frame >= SELECT_AT;
  const recolored = frame >= RECOLOR && frame < UNDO;

  const events: MockEvent[] = [
    { id: "standup", title: "Standup", day: 0, start: 9, duration: 0.5, color: "emerald", selected: frame >= 20 && !selected },
    {
      id: "review",
      title: "Design review",
      day: 1,
      start: 10,
      duration: 1.5,
      color: recolored ? "emerald" : "blue",
      dy,
      labelStart:
        10 +
        (frame >= NUDGE1 && frame < UNDO ? 0.25 : 0) +
        (frame >= NUDGE2 && frame < UNDO ? 0.25 : 0),
      selected,
      scale: recolored ? 1 + Math.sin(Math.min(pulse, 1) * Math.PI) * 0.05 : 1,
    },
    { id: "lunch", title: "Lunch", day: 4, start: 12.5, duration: 1, color: "amber" },
    { id: "retro", title: "Sprint retro", day: 4, start: 15, duration: 1, color: "rose" },
  ];

  const steps: Array<{ keys: string[]; label: string; at: number; until: number }> = [
    { keys: ["→"], label: "Walk the selection between events", at: SELECT_AT, until: NUDGE1 },
    { keys: ["⌥", "↓"], label: "Nudge one snap step — no pointer needed", at: NUDGE1, until: RECOLOR },
    { keys: ["3"], label: "Recolor: 1–5 are the five tints", at: RECOLOR, until: UNDO },
    { keys: ["⌘", "Z"], label: "Undo — every gesture is one clean step", at: UNDO, until: 9999 },
  ];
  const active = steps.filter((s) => frame >= s.at - 18 && frame < s.until).pop();

  return (
    <Scene>
      <SceneTitle kicker="Fly" title="The keyboard reaches everything" />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "flex-end", paddingBottom: 150 }}>
        <FadeIn delay={2} rise={30}>
          <CalendarMock palette={MIDNIGHT} events={events} width={1460} height={700} />
        </FadeIn>
      </AbsoluteFill>

      {/* key strip */}
      <div
        style={{
          position: "absolute",
          bottom: 34,
          left: 0,
          right: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 24,
        }}
      >
        {active ? (
          <>
            <div style={{ display: "flex", gap: 10 }}>
              {active.keys.map((k) => (
                <AnimatedKeycap key={`${active.at}-${k}`} label={k} pressAt={active.at} holdFrames={10} size={68} />
              ))}
            </div>
            <div style={{ color: "#aab0c2", fontSize: 27, fontWeight: 500 }}>{active.label}</div>
          </>
        ) : null}
      </div>
    </Scene>
  );
};
