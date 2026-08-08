import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { CalendarMock, MockEvent } from "../CalendarMock";
import { Scene, SceneTitle } from "../Scene";
import { MIDNIGHT } from "../theme";
import { AnimatedKeycap, FadeIn, MONO_STACK } from "../ui";

const INPUT = "lunch with sam@acme.com tomorrow 1pm at Padella";

type Seg = { text: string; kind?: "attendee" | "date" | "time" | "location" };
const SEGS: Seg[] = [
  { text: "lunch with " },
  { text: "sam@acme.com", kind: "attendee" },
  { text: " " },
  { text: "tomorrow", kind: "date" },
  { text: " " },
  { text: "1pm", kind: "time" },
  { text: " at " },
  { text: "Padella", kind: "location" },
];

const KIND_COLOR = {
  attendee: "#a78bfa",
  date: "#34d399",
  time: "#60a5fa",
  location: "#fbbf24",
} as const;

const TYPE_START = 70;
const CPS = 0.62; // chars per frame
const ENTER_AT = TYPE_START + INPUT.length / CPS + 25;

export const QuickAddScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const typed = Math.max(0, Math.floor((frame - TYPE_START) * CPS));
  const committed = frame >= ENTER_AT + 6;

  const paletteIn = spring({ frame: frame - 30, fps, config: { damping: 24, mass: 0.8 } });
  const paletteOut = committed
    ? 1 - spring({ frame: frame - (ENTER_AT + 6), fps, config: { damping: 200 } })
    : 1;

  // draft ghost appears once the time token is parsed
  const timeParsedAt = TYPE_START + INPUT.indexOf("1pm") / CPS + 3 / CPS;
  const draftVisible = frame >= timeParsedAt;
  const solid = spring({ frame: frame - (ENTER_AT + 6), fps, config: { damping: 18 } });

  const events: MockEvent[] = [
    { id: "standup", title: "Standup", day: 0, start: 9, duration: 0.5, color: "emerald" },
    { id: "review", title: "Design review", day: 1, start: 10, duration: 1.5, color: "blue" },
    { id: "retro", title: "Sprint retro", day: 4, start: 15, duration: 1, color: "rose" },
    ...(draftVisible
      ? [
          {
            id: "draft",
            title: "Lunch",
            day: 5, // tomorrow (today = Fri)
            start: 13,
            duration: 1,
            color: "amber",
            ghost: !committed,
            opacity: committed ? 1 : 0.9,
            scale: committed ? 1 + (1 - solid) * 0.06 : 1,
          } as MockEvent,
        ]
      : []),
  ];

  let acc = 0;

  return (
    <Scene>
      <SceneTitle kicker="Speak" title="Quick add, in plain English" />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "flex-end", paddingBottom: 40 }}>
        <FadeIn delay={2} rise={30}>
          <div style={{ position: "relative" }}>
            <CalendarMock palette={MIDNIGHT} events={events} width={1560} height={700} todayIndex={4} />
            {/* dim while palette is open */}
            <div
              style={{
                position: "absolute",
                inset: 0,
                borderRadius: 20,
                background: "rgba(4,5,10,0.45)",
                opacity: paletteIn * paletteOut,
              }}
            />
          </div>
        </FadeIn>
      </AbsoluteFill>

      {/* ⌘K hint */}
      <div
        style={{
          position: "absolute",
          top: 200,
          left: 0,
          right: 0,
          display: "flex",
          justifyContent: "center",
          gap: 12,
          opacity: interpolate(frame, [14, 24, 34, 44], [0, 1, 1, 0], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
        }}
      >
        <AnimatedKeycap label="⌘" pressAt={24} size={72} />
        <AnimatedKeycap label="K" pressAt={24} size={72} />
      </div>

      {/* command palette */}
      <div
        style={{
          position: "absolute",
          top: 280,
          left: 0,
          right: 0,
          display: "flex",
          justifyContent: "center",
          opacity: Math.min(paletteIn, paletteOut),
          transform: `translateY(${(1 - paletteIn) * 30 - (1 - paletteOut) * 20}px) scale(${
            0.96 + Math.min(paletteIn, paletteOut) * 0.04
          })`,
        }}
      >
        <div
          style={{
            width: 980,
            borderRadius: 18,
            background: "#141828",
            border: "1px solid rgba(255,255,255,0.12)",
            boxShadow: "0 50px 120px rgba(0,0,0,0.7)",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              padding: "26px 30px",
              fontFamily: MONO_STACK,
              fontSize: 30,
              color: "#e8e8ee",
              borderBottom: "1px solid rgba(255,255,255,0.08)",
              minHeight: 90,
              display: "flex",
              alignItems: "center",
            }}
          >
            <span style={{ color: "#565f7a", marginRight: 18 }}>›</span>
            <span>
              {SEGS.map((seg, i) => {
                const start = acc;
                acc += seg.text.length;
                const end = start + seg.text.length;
                if (typed <= start) return null;
                const shown = seg.text.slice(0, Math.min(typed, end) - start);
                const complete = typed >= end;
                const c = seg.kind ? KIND_COLOR[seg.kind] : undefined;
                return (
                  <span
                    key={i}
                    style={{
                      color: complete && c ? c : "#e8e8ee",
                      borderBottom: complete && c ? `3px solid ${c}` : "3px solid transparent",
                      paddingBottom: 2,
                      whiteSpace: "pre",
                    }}
                  >
                    {shown}
                  </span>
                );
              })}
              {!committed && <span style={{ opacity: Math.floor(frame / 14) % 2 === 0 ? 1 : 0 }}>▏</span>}
            </span>
          </div>
          {/* parsed chips */}
          <div style={{ padding: "20px 30px", display: "flex", gap: 14, minHeight: 76 }}>
            {(
              [
                ["date", "Sat 8 Aug", "tomorrow"],
                ["time", "1:00 – 2:00 PM", "1pm"],
                ["attendee", "sam@acme.com", "sam@acme.com"],
                ["location", "Padella", "Padella"],
              ] as const
            ).map(([kind, label, token]) => {
              const at = TYPE_START + (INPUT.indexOf(token) + token.length) / CPS;
              const on = frame >= at;
              return (
                <div
                  key={kind}
                  style={{
                    opacity: on ? 1 : 0,
                    transform: `translateY(${on ? 0 : 8}px)`,
                    padding: "8px 16px",
                    borderRadius: 10,
                    fontSize: 21,
                    fontWeight: 600,
                    color: KIND_COLOR[kind],
                    background: `color-mix(in srgb, ${KIND_COLOR[kind]} 14%, transparent)`,
                    border: `1px solid color-mix(in srgb, ${KIND_COLOR[kind]} 35%, transparent)`,
                  }}
                >
                  {label}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {frame > ENTER_AT - 12 && !committed && (
        <div style={{ position: "absolute", top: 640, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
          <AnimatedKeycap label="↵" pressAt={ENTER_AT} size={64} />
        </div>
      )}

      {committed && (
        <FadeIn
          delay={ENTER_AT + 14}
          style={{ position: "absolute", top: 158, left: 0, right: 0, textAlign: "center" }}
        >
          <span style={{ color: "#8b90a3", fontSize: 26 }}>
            Every phrase is understood as you type — and the draft previews live on the grid.
          </span>
        </FadeIn>
      )}
    </Scene>
  );
};
