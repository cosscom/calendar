import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Scene } from "../Scene";
import { FadeIn, MONO_STACK } from "../ui";

const FEATURES = [
  "drag physics",
  "quick add",
  "⌘K everywhere",
  "screen-reader native",
  "14 themes",
  "undo everything",
];

export const Outro: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame: frame - 40, fps, config: { damping: 15, mass: 0.9 } });

  return (
    <Scene fade={16}>
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 44 }}>
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", justifyContent: "center", maxWidth: 1100 }}>
          {FEATURES.map((f, i) => {
            const t = interpolate(frame, [6 + i * 5, 16 + i * 5], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            });
            return (
              <div
                key={f}
                style={{
                  opacity: t,
                  transform: `translateY(${(1 - t) * 12}px)`,
                  padding: "10px 22px",
                  borderRadius: 999,
                  border: "1px solid rgba(255,255,255,0.12)",
                  background: "rgba(255,255,255,0.04)",
                  color: "#aab0c2",
                  fontSize: 24,
                  fontWeight: 500,
                }}
              >
                {f}
              </div>
            );
          })}
        </div>

        <div
          style={{
            opacity: interpolate(frame, [38, 50], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
            transform: `scale(${0.85 + pop * 0.15})`,
            color: "#f4f4f8",
            fontSize: 88,
            fontWeight: 800,
            letterSpacing: -2,
            textAlign: "center",
          }}
        >
          Put it on your calendar.
        </div>

        <FadeIn delay={70} rise={16}>
          <div
            style={{
              fontFamily: MONO_STACK,
              fontSize: 40,
              color: "#818cf8",
              fontWeight: 600,
              padding: "16px 40px",
              borderRadius: 16,
              border: "1px solid rgba(129,140,248,0.35)",
              background: "rgba(99,102,241,0.08)",
            }}
          >
            kloq.dev
          </div>
        </FadeIn>

        <FadeIn delay={95} rise={10}>
          <div style={{ fontFamily: MONO_STACK, fontSize: 24, color: "#565f7a" }}>
            npm install kloq
          </div>
        </FadeIn>
      </AbsoluteFill>
    </Scene>
  );
};
