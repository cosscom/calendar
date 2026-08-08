import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";

export const FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif';
export const MONO_STACK =
  '"SF Mono", "JetBrains Mono", "Fira Code", ui-monospace, monospace';

export const useSpringIn = (delay = 0, damping = 200) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: { damping } });
};

export const FadeIn: React.FC<{
  delay?: number;
  duration?: number;
  rise?: number;
  children: React.ReactNode;
  style?: React.CSSProperties;
}> = ({ delay = 0, duration = 15, rise = 24, children, style }) => {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [delay, delay + duration], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const y = interpolate(frame, [delay, delay + duration], [rise, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: (t) => 1 - Math.pow(1 - t, 3),
  });
  return (
    <div style={{ opacity, transform: `translateY(${y}px)`, ...style }}>
      {children}
    </div>
  );
};

export const Keycap: React.FC<{
  label: string;
  pressed?: boolean;
  size?: number;
}> = ({ label, pressed = false, size = 64 }) => {
  const wide = label.length > 1;
  return (
    <div
      style={{
        minWidth: size,
        height: size,
        padding: wide ? `0 ${size * 0.3}px` : 0,
        borderRadius: size * 0.2,
        background: pressed
          ? "linear-gradient(180deg, #2a2a33 0%, #1c1c22 100%)"
          : "linear-gradient(180deg, #3a3a44 0%, #26262e 100%)",
        border: "1px solid #4a4a55",
        borderBottomWidth: pressed ? 1 : 4,
        borderBottomColor: "#15151a",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        transform: pressed ? "translateY(3px)" : "translateY(0)",
        boxShadow: pressed
          ? "0 1px 4px rgba(0,0,0,0.5)"
          : "0 6px 16px rgba(0,0,0,0.45)",
        color: "#e8e8ee",
        fontFamily: MONO_STACK,
        fontSize: size * (wide ? 0.32 : 0.42),
        fontWeight: 600,
      }}
    >
      {label}
    </div>
  );
};

// Simulated keypress: pressed during [pressAt, pressAt + holdFrames]
export const AnimatedKeycap: React.FC<{
  label: string;
  pressAt: number;
  holdFrames?: number;
  size?: number;
}> = ({ label, pressAt, holdFrames = 8, size = 64 }) => {
  const frame = useCurrentFrame();
  const pressed = frame >= pressAt && frame < pressAt + holdFrames;
  return <Keycap label={label} pressed={pressed} size={size} />;
};

export const Typewriter: React.FC<{
  text: string;
  startAt?: number;
  charsPerFrame?: number;
  style?: React.CSSProperties;
  cursor?: boolean;
}> = ({ text, startAt = 0, charsPerFrame = 0.9, style, cursor = true }) => {
  const frame = useCurrentFrame();
  const chars = Math.max(0, Math.floor((frame - startAt) * charsPerFrame));
  const shown = text.slice(0, chars);
  const done = chars >= text.length;
  const blink = Math.floor(frame / 16) % 2 === 0;
  return (
    <span style={style}>
      {shown}
      {cursor && (!done || blink) && frame >= startAt ? (
        <span style={{ opacity: done && !blink ? 0 : 1 }}>▏</span>
      ) : null}
    </span>
  );
};
