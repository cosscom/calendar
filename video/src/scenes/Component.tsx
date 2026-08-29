import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Scene } from "../Scene";
import { FadeIn, MONO_STACK, Typewriter } from "../ui";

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

export const Component: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const typed = frame >= 8 + CMD.length / 1.1;
  const done = 62;
  return (
    <Scene>
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 64 }}>
        <FadeIn delay={2} rise={20}>
          <div
            style={{
              width: 900,
              borderRadius: 18,
              background: "#0b0d14",
              border: "1px solid rgba(255,255,255,0.1)",
              boxShadow: "0 30px 90px rgba(0,0,0,0.6)",
              fontFamily: MONO_STACK,
              fontSize: 26,
              overflow: "hidden",
            }}
          >
            <div style={{ display: "flex", gap: 8, padding: "14px 18px", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
              {["#ff5f57", "#febc2e", "#28c840"].map((c) => (
                <span key={c} style={{ width: 13, height: 13, borderRadius: 7, background: c, display: "inline-block" }} />
              ))}
            </div>
            <div style={{ padding: "26px 30px", lineHeight: 1.7, minHeight: 330 }}>
              <div>
                <span style={{ color: "#6b7080" }}>$ </span>
                <Typewriter text={CMD} startAt={8} charsPerFrame={1.1} style={{ color: "#f4f4f8" }} />
              </div>
              {typed && (
                <div style={{ color: "#9aa0b4" }}>
                  {[
                    ["✔", "Checking registry."],
                    ["✔", "Installing dependencies."],
                    ["✔", "Created 132 files:"],
                  ].map(([g, t], i) =>
                    frame > done - 24 + i * 8 ? (
                      <div key={t}>
                        <span style={{ color: "#34d399" }}>{g}</span> {t}
                      </div>
                    ) : null,
                  )}
                  {FILES.map((f, i) => {
                    const t = spring({ frame: frame - (done + i * 2), fps, config: { damping: 200 } });
                    return frame > done + i * 2 ? (
                      <div key={f} style={{ opacity: t, transform: `translateX(${(1 - t) * 10}px)`, color: "#7c83a0", fontSize: 22, lineHeight: 1.45 }}>
                        {"  "}components/kloq/{f}
                      </div>
                    ) : null;
                  })}
                  {frame > done + FILES.length * 2 + 4 ? <div style={{ color: "#7c83a0", fontSize: 22 }}>{"  "}… and 117 more</div> : null}
                </div>
              )}
            </div>
          </div>
        </FadeIn>
        <div style={{ width: 620 }}>
          <FadeIn delay={30} rise={18}>
            <div style={{ color: "#818cf8", fontSize: 22, fontWeight: 600, letterSpacing: 5, textTransform: "uppercase", marginBottom: 18 }}>
              It&apos;s a component
            </div>
          </FadeIn>
          <FadeIn delay={38} rise={18}>
            <div style={{ color: "#f4f4f8", fontSize: 64, fontWeight: 800, letterSpacing: -2, lineHeight: 1.05 }}>
              The source lands in your repo.
            </div>
          </FadeIn>
          <FadeIn delay={70} rise={14}>
            <div style={{ color: "#8b90a3", fontSize: 26, marginTop: 24, lineHeight: 1.45 }}>
              Not a black box on npm. Every spring, every keybinding, every theme token — yours to read and change.
            </div>
          </FadeIn>
        </div>
      </AbsoluteFill>
    </Scene>
  );
};
