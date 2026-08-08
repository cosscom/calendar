import React from "react";
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Scene } from "../Scene";
import { FadeIn } from "../ui";

const ClockO: React.FC<{ size: number }> = ({ size }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const sweep = spring({ frame: frame - 20, fps, config: { damping: 40, mass: 1.4 } });
  const minute = interpolate(sweep, [0, 1], [-160, 90]);
  const hour = interpolate(sweep, [0, 1], [-80, 315]);
  const r = size / 2;
  return (
    <span
      style={{
        display: "inline-block",
        width: size,
        height: size,
        borderRadius: r,
        border: `${size * 0.09}px solid #f4f4f8`,
        position: "relative",
        verticalAlign: "-6%",
        margin: "0 0.02em",
      }}
    >
      {[
        { deg: hour, len: 0.28, w: 0.075 },
        { deg: minute, len: 0.4, w: 0.075 },
      ].map((h, i) => (
        <span
          key={i}
          style={{
            position: "absolute",
            left: "50%",
            top: "50%",
            width: size * h.w,
            height: size * h.len,
            marginLeft: -(size * h.w) / 2,
            background: i === 0 ? "#f4f4f8" : "#818cf8",
            borderRadius: size * h.w,
            transformOrigin: "50% 0%",
            transform: `rotate(${h.deg + 180}deg)`,
          }}
        />
      ))}
      <span
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          width: size * 0.1,
          height: size * 0.1,
          margin: `-${size * 0.05}px 0 0 -${size * 0.05}px`,
          borderRadius: "50%",
          background: "#f4f4f8",
        }}
      />
    </span>
  );
};

export const Intro: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame: frame - 12, fps, config: { damping: 16, mass: 0.9 } });

  return (
    <Scene>
      <AbsoluteFill
        style={{
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "column",
          gap: 36,
        }}
      >
        <FadeIn delay={4} rise={14}>
          <div
            style={{
              color: "#818cf8",
              fontSize: 26,
              fontWeight: 600,
              letterSpacing: 6,
              textTransform: "uppercase",
            }}
          >
            It&apos;s about time.
          </div>
        </FadeIn>

        <div
          style={{
            transform: `scale(${0.7 + pop * 0.3})`,
            opacity: interpolate(frame, [10, 22], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
            color: "#f4f4f8",
            fontSize: 200,
            fontWeight: 800,
            letterSpacing: -8,
            lineHeight: 1,
            display: "flex",
            alignItems: "center",
          }}
        >
          kl
          <ClockO size={150} />q
        </div>

        <FadeIn delay={55} rise={20}>
          <div
            style={{
              color: "#c7c9d4",
              fontSize: 44,
              fontWeight: 500,
              letterSpacing: -0.5,
            }}
          >
            A calendar obsessed with micro-perfection.
          </div>
        </FadeIn>

        <FadeIn delay={85} rise={16}>
          <div style={{ color: "#6b7080", fontSize: 26, fontWeight: 400 }}>
            Hand-tuned drag physics · optimistic sync that reverts honestly ·
            a command palette that reaches everything
          </div>
        </FadeIn>
      </AbsoluteFill>
    </Scene>
  );
};
