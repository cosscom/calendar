import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Scene } from "../Scene";
import { FadeIn, MONO_STACK } from "../ui";

export const Outro: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame: frame - 44, fps, config: { damping: 15, mass: 0.9 } });
  const live = interpolate(frame, [6, 20], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <Scene fade={16}>
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 40 }}>
        <div
          style={{
            opacity: live,
            transform: `translateY(${(1 - live) * 10}px)`,
            display: "flex",
            alignItems: "center",
            gap: 16,
            padding: "12px 24px",
            borderRadius: 999,
            border: "1px solid rgba(255,255,255,0.12)",
            background: "rgba(255,255,255,0.04)",
            fontFamily: MONO_STACK,
            fontSize: 24,
            color: "#aab0c2",
          }}
        >
          <span style={{ color: "#6b7080" }}>aria-live</span>
          <span style={{ color: "#e6e7ef" }}>“Design review moved to Thursday, 2 PM – 3 PM”</span>
          <span style={{ color: "#6b7080" }}>· announced once, on drop</span>
        </div>

        <div
          style={{
            opacity: interpolate(frame, [40, 52], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
            transform: `scale(${0.88 + pop * 0.12})`,
            color: "#f4f4f8",
            fontSize: 96,
            fontWeight: 800,
            letterSpacing: -3,
            textAlign: "center",
            lineHeight: 1,
          }}
        >
          Put it on your calendar.
        </div>

        <FadeIn delay={72} rise={16}>
          <div
            style={{
              fontFamily: MONO_STACK,
              fontSize: 38,
              color: "#e6e7ef",
              fontWeight: 600,
              padding: "18px 40px",
              borderRadius: 16,
              border: "1px solid rgba(129,140,248,0.35)",
              background: "rgba(99,102,241,0.10)",
            }}
          >
            <span style={{ color: "#6b7080" }}>$ </span>npx shadcn@latest add @kloq/kloq
          </div>
        </FadeIn>

        <FadeIn delay={96} rise={10}>
          <div style={{ fontSize: 34, color: "#818cf8", fontWeight: 600 }}>kloq.dev</div>
        </FadeIn>
        <FadeIn delay={120} rise={8}>
          <div style={{ fontSize: 20, color: "#565f7a" }}>MIT · built on coss ui · every interaction hand-tuned</div>
        </FadeIn>
      </AbsoluteFill>
    </Scene>
  );
};
