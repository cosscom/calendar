import React from "react";
import {
  AbsoluteFill,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { FONT_STACK } from "./ui";

// Full-frame scene shell: dark stage, vignette, self fade in/out.
export const Scene: React.FC<{
  children: React.ReactNode;
  fade?: number;
}> = ({ children, fade = 12 }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const opacity = interpolate(
    frame,
    [0, fade, durationInFrames - fade, durationInFrames],
    [0, 1, 1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );
  return (
    <AbsoluteFill
      style={{
        background:
          "radial-gradient(120% 100% at 50% 0%, #10131f 0%, #070910 60%, #04050a 100%)",
        opacity,
        fontFamily: FONT_STACK,
      }}
    >
      <AbsoluteFill
        style={{
          background:
            "radial-gradient(60% 50% at 50% 42%, rgba(99,102,241,0.10) 0%, transparent 70%)",
        }}
      />
      {children}
    </AbsoluteFill>
  );
};

export const SceneTitle: React.FC<{
  kicker?: string;
  title: string;
  delay?: number;
}> = ({ kicker, title, delay = 6 }) => {
  const frame = useCurrentFrame();
  const t = interpolate(frame, [delay, delay + 14], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (
    <div
      style={{
        position: "absolute",
        top: 64,
        left: 0,
        right: 0,
        textAlign: "center",
        opacity: t,
        transform: `translateY(${(1 - t) * 18}px)`,
      }}
    >
      {kicker ? (
        <div
          style={{
            color: "#818cf8",
            fontSize: 22,
            fontWeight: 600,
            letterSpacing: 4,
            textTransform: "uppercase",
            marginBottom: 12,
          }}
        >
          {kicker}
        </div>
      ) : null}
      <div style={{ color: "#f4f4f8", fontSize: 52, fontWeight: 700, letterSpacing: -1 }}>
        {title}
      </div>
    </div>
  );
};
