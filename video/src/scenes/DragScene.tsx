import React from "react";
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { CalendarMock, MockEvent } from "../CalendarMock";
import { Scene, SceneTitle } from "../Scene";
import { MIDNIGHT } from "../theme";
import { FadeIn } from "../ui";

const CAL_W = 1560;
const CAL_H = 760;
const COL_W = (CAL_W - 72) / 7;
const HOUR_H = (CAL_H - 52 - 64) / 11;

export const DragScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // pointer path: pick up at 40, carry until 130, drop
  const pickup = spring({ frame: frame - 40, fps, config: { damping: 200 } });
  const carry = interpolate(frame, [55, 130], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: (t) => t * t * (3 - 2 * t),
  });
  const settle = spring({ frame: frame - 132, fps, config: { damping: 14, mass: 0.8 } });
  const dropped = frame >= 132;

  // raw target: from (Tue, 10:00) to (Thu, 13:30)
  const rawDay = carry * 2;
  const rawHour = carry * 3.5;
  // magnetic snap: quarter-hour steps, eased toward
  const snappedHour = Math.round(rawHour * 4) / 4;
  const magnetHour = rawHour + (snappedHour - rawHour) * 0.75;
  const snapDay = Math.round(rawDay);

  const dragging = frame >= 40 && !dropped;
  const dxFinal = (snapDay + (rawDay - snapDay) * 0.3) * COL_W;
  const dyFinal = magnetHour * HOUR_H;
  const scale = dropped ? 1 + (1 - settle) * 0.04 : 1 + pickup * 0.04;

  const events: MockEvent[] = [
    { id: "standup", title: "Standup", day: 0, start: 9, duration: 0.5, color: "emerald" },
    { id: "1on1", title: "1:1 with Priya", day: 2, start: 9.5, duration: 1, color: "violet" },
    { id: "lunch", title: "Lunch", day: 4, start: 12.5, duration: 1, color: "amber" },
    { id: "retro", title: "Sprint retro", day: 4, start: 15, duration: 1, color: "rose" },
    // origin ghost while dragging
    ...(dragging
      ? [
          {
            id: "ghost",
            title: "Design review",
            day: 1,
            start: 10,
            duration: 1.5,
            color: "blue",
            ghost: true,
            opacity: 0.55,
          } as MockEvent,
        ]
      : []),
    dropped
      ? {
          id: "review",
          title: "Design review",
          day: 3,
          start: 13.5,
          duration: 1.5,
          color: "blue",
          scale,
        }
      : {
          id: "review",
          title: "Design review",
          day: 1,
          start: 10,
          duration: 1.5,
          color: "blue",
          dx: dragging ? dxFinal : 0,
          dy: dragging ? dyFinal : 0,
          scale,
        },
  ];

  return (
    <Scene>
      <SceneTitle kicker="Feel" title="Hand-tuned drag physics" />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "flex-end", paddingBottom: 40 }}>
        <FadeIn delay={2} rise={30}>
          <CalendarMock palette={MIDNIGHT} events={events} width={CAL_W} height={CAL_H} />
        </FadeIn>
      </AbsoluteFill>
      {frame > 150 && (
        <FadeIn
          delay={152}
          style={{ position: "absolute", top: 158, left: 0, right: 0, textAlign: "center" }}
        >
          <span style={{ color: "#8b90a3", fontSize: 26 }}>
            One rAF loop, 15-minute magnetism, and a settle spring you can inspect.
            React sees nothing until drop.
          </span>
        </FadeIn>
      )}
    </Scene>
  );
};
