import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { CalendarMock, MockEvent } from "../CalendarMock";
import { Scene, SceneTitle } from "../Scene";
import { MIDNIGHT } from "../theme";
import { FadeIn } from "../ui";

const HOUR_H = (640 - 52 - 64) / 11;

type Cue = { at: number; until: number; text: string; assertive?: boolean };
const CUES: Cue[] = [
  { at: 70, until: 135, text: "Design review moved to Thursday, 1:00 PM – 2:30 PM" },
  { at: 150, until: 200, text: "3 events selected" },
  { at: 218, until: 275, text: "Standup could not be saved and was put back", assertive: true },
];

export const ScreenReaderScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const move = spring({ frame: frame - 45, fps, config: { damping: 22, mass: 0.9 } });
  const moved = frame >= 45;
  const selectedAll = frame >= 150 && frame < 210;
  // revert: shake at 218
  const shakeT = Math.max(0, frame - 218);
  const shake = shakeT < 16 ? Math.sin(shakeT * 1.4) * 9 * (1 - shakeT / 16) : 0;
  const springBack = spring({ frame: frame - 214, fps, config: { damping: 15, mass: 0.7 } });
  const standupDy = frame >= 214 ? (1 - springBack) * HOUR_H * 1.5 : frame >= 200 ? HOUR_H * 1.5 : 0;

  const events: MockEvent[] = [
    {
      id: "standup",
      title: "Standup",
      day: 0,
      start: 9,
      duration: 0.5,
      color: "emerald",
      dy: standupDy,
      shake,
      selected: selectedAll,
    },
    moved
      ? { id: "review", title: "Design review", day: 3, start: 13, duration: 1.5, color: "blue", scale: 1 + (1 - Math.min(move, 1)) * 0.04, selected: selectedAll }
      : { id: "review", title: "Design review", day: 1, start: 10, duration: 1.5, color: "blue" },
    { id: "lunch", title: "Lunch", day: 4, start: 12.5, duration: 1, color: "amber", selected: selectedAll },
  ];

  const cue = CUES.find((c) => frame >= c.at && frame < c.until);
  const cueIn = cue ? interpolate(frame, [cue.at, cue.at + 8], [0, 1], { extrapolateRight: "clamp" }) : 0;
  const spoken = cue ? Math.floor((frame - cue.at) * 1.1) : 0;

  return (
    <Scene>
      <SceneTitle kicker="Heard" title="A calendar that speaks" />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "flex-start", paddingTop: 220 }}>
        <FadeIn delay={2} rise={30}>
          <CalendarMock palette={MIDNIGHT} events={events} width={1360} height={620} />
        </FadeIn>
      </AbsoluteFill>

      {/* VoiceOver-style caption */}
      {cue ? (
        <div
          style={{
            position: "absolute",
            bottom: 120,
            left: 0,
            right: 0,
            display: "flex",
            justifyContent: "center",
            opacity: cueIn,
            transform: `translateY(${(1 - cueIn) * 14}px)`,
          }}
        >
          <div
            style={{
              maxWidth: 1300,
              background: "rgba(10,10,14,0.92)",
              border: `2.5px solid ${cue.assertive ? "#f43f5e" : "#0a84ff"}`,
              borderRadius: 16,
              padding: "24px 36px",
              display: "flex",
              alignItems: "center",
              gap: 24,
              boxShadow: "0 30px 80px rgba(0,0,0,0.6)",
            }}
          >
            {/* waveform */}
            <div style={{ display: "flex", gap: 5, alignItems: "center", height: 44 }}>
              {Array.from({ length: 5 }, (_, i) => (
                <div
                  key={i}
                  style={{
                    width: 6,
                    borderRadius: 3,
                    background: cue.assertive ? "#f43f5e" : "#0a84ff",
                    height: 12 + Math.abs(Math.sin((frame + i * 7) * 0.55)) * 30,
                  }}
                />
              ))}
            </div>
            <div style={{ color: "#fff", fontSize: 34, fontWeight: 500 }}>
              {cue.text.slice(0, spoken)}
              <span style={{ opacity: 0.35 }}>{cue.text.slice(spoken)}</span>
            </div>
            {cue.assertive ? (
              <div
                style={{
                  color: "#f43f5e",
                  fontSize: 18,
                  fontWeight: 700,
                  letterSpacing: 2,
                  textTransform: "uppercase",
                  border: "1px solid rgba(244,63,94,0.5)",
                  borderRadius: 8,
                  padding: "5px 12px",
                }}
              >
                assertive
              </div>
            ) : null}
          </div>
        </div>
      ) : (
        frame > 30 && (
          <div
            style={{
              position: "absolute",
              bottom: 120,
              left: 0,
              right: 0,
              textAlign: "center",
              color: "#8b90a3",
              fontSize: 26,
            }}
          >
            Two live regions, one announce() funnel — say the result, not the gesture
          </div>
        )
      )}

      <FadeIn delay={16} style={{ position: "absolute", top: 158, left: 0, right: 0, textAlign: "center" }}>
        <span style={{ color: "#8b90a3", fontSize: 26 }}>
          Every commit is announced — and all 140 theme × color pairings clear AA contrast.
        </span>
      </FadeIn>
    </Scene>
  );
};
