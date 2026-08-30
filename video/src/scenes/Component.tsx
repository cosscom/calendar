import React from "react";
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Kinetic, Stage, Window, inLength } from "../kinetic/Kinetic";
import { MONO_STACK } from "../ui";

const CMD = "npx shadcn@latest add @kloq/kloq";
const FILES = [
  "calendar/use-drag-engine.ts",
  "calendar/week-grid.tsx",
  "calendar/month-view.tsx",
  "calendar/agenda-view.tsx",
  "calendar/event-panel.tsx",
  "calendar/kloq-command.tsx",
  "calendar/quick-add-input.tsx",
  "calendar/rrule-builder.tsx",
  "lib/drag-physics.ts",
  "lib/recurrence.ts",
  "lib/quick-add.ts",
  "lib/ics.ts",
  "design-mode/pins.ts",
  "design-mode/inspect.tsx",
  "styles/kloq.css",
];

const TYPE_STAGGER = 1.2;
export const TYPED = inLength(CMD, "type", TYPE_STAGGER);
const WINDOW = TYPED + 10;
const CARD2 = WINDOW + 10;

const Terminal: React.FC<{ at: number }> = ({ at }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const f = frame - at;
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      <div style={{ width: 1400, fontFamily: MONO_STACK, fontSize: 30, padding: "40px 56px", lineHeight: 1.7 }}>
        <div>
          <span style={{ color: "#6b7080" }}>$ </span>
          <span style={{ color: "#f4f4f8" }}>{CMD}</span>
        </div>
        <div style={{ color: "#9aa0b4" }}>
          {[
            ["✔", "Checking registry."],
            ["✔", "Installing dependencies."],
            ["✔", "Created 132 files:"],
          ].map(([g, t], i) =>
            f > i * 6 ? (
              <div key={t}>
                <span style={{ color: "#34d399" }}>{g}</span> {t}
              </div>
            ) : null,
          )}
          {FILES.map((file, i) => {
            const t = spring({ frame: f - (20 + i * 2), fps, config: { damping: 200 } });
            return f > 20 + i * 2 ? (
              <div key={file} style={{ opacity: t, transform: `translateX(${(1 - t) * 10}px)`, color: "#7c83a0", fontSize: 26, lineHeight: 1.45 }}>
                {"  "}components/kloq/{file}
              </div>
            ) : null;
          })}
          {f > 20 + FILES.length * 2 + 4 ? <div style={{ color: "#7c83a0", fontSize: 26 }}>{"  "}… and 117 more</div> : null}
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const Component: React.FC = () => (
  <Stage>
    <Window at={WINDOW}>
      <Terminal at={WINDOW} />
    </Window>
    <Kinetic text={CMD} mode="type" mono size={64} stagger={TYPE_STAGGER} hold={10} park until={CARD2} blink={false} />
    <Kinetic text={"*One command.*\nThe source lands in your repo."} mode="words" size={84} at={CARD2} hold={200} />
  </Stage>
);
