import React from "react";
import {
  AbsoluteFill,
  OffthreadVideo,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Keycap, MONO_STACK } from "./ui";

/** Caption cards are off: the footage and the voice carry it. Flip to bring them back. */
export const SHOW_CAPTIONS = false;

/** true while a scene with a voice-over file is rendering — captions step aside */
export const VoiceContext = React.createContext(false);

export type Marker = { frame: number; label: string; keys?: string[]; hint?: string; [k: string]: unknown };
export type Markers = {
  frames: number;
  markers: Marker[];
  viewport?: { width: number; height: number; dpr: number };
  /** per capture frame: [x, y, pressed] in the capture's CSS px */
  pointer?: number[][];
};

const GLYPH: Record<string, string> = {
  Meta: "⌘", Alt: "⌥", Shift: "⇧", Control: "⌃", Enter: "↵", Escape: "esc",
  ArrowDown: "↓", ArrowUp: "↑", ArrowLeft: "←", ArrowRight: "→", Backspace: "⌫",
};
/** Playwright chord names → keycap glyphs; "Shift+?" is just "?" */
export const glyphs = (keys: string[]) => {
  const out = keys.map((k) => GLYPH[k] ?? k.replace(/^Key/, "").toUpperCase().replace(/^([A-Z])$/, "$1"));
  const printable = out.filter((k) => k.length === 1 && !/[A-Z]/.test(k));
  return printable.length && out.includes("⇧") && printable.some((k) => "?!@#$%^&*".includes(k)) ? out.filter((k) => k !== "⇧") : out;
};

export const CAP_W = 1920;
export const CAP_H = 1080;

/** One capture, optionally zoomed toward a point and trimmed. `from`/`to` are capture frames. */
export const Capture: React.FC<{
  name: string;
  from?: number;
  to?: number;
  rate?: number;
  zoom?: number;
  origin?: [number, number];
  card?: boolean;
  style?: React.CSSProperties;
}> = ({ name, from = 0, to, rate = 1, zoom = 1, origin = [0.5, 0.5], card = false, style }) => {
  const video = (
    <OffthreadVideo
      src={staticFile(`captures/${name}.mp4`)}
      startFrom={from}
      endAt={to}
      playbackRate={rate}
      muted
      style={{
        width: CAP_W,
        height: CAP_H,
        transform: `scale(${zoom})`,
        transformOrigin: `${origin[0] * 100}% ${origin[1] * 100}%`,
      }}
    />
  );
  if (!card) return <AbsoluteFill style={{ overflow: "hidden", ...style }}>{video}</AbsoluteFill>;
  return (
    <div
      style={{
        position: "relative",
        width: CAP_W,
        height: CAP_H,
        overflow: "hidden",
        borderRadius: 24,
        border: "1px solid rgba(255,255,255,0.12)",
        boxShadow: "0 40px 120px rgba(0,0,0,0.6), 0 0 0 1px rgba(0,0,0,0.6)",
        ...style,
      }}
    >
      {video}
    </div>
  );
};

const Cursor: React.FC<{ x: number; y: number; down: boolean; scale: number }> = ({ x, y, down, scale }) => (
  <div style={{ position: "absolute", left: x, top: y, transform: `scale(${scale * (down ? 0.86 : 1)})`, transformOrigin: "4px 3px", pointerEvents: "none" }}>
    {down ? (
      <div style={{ position: "absolute", left: -18, top: -18, width: 44, height: 44, borderRadius: 22, background: "rgba(129,140,248,0.22)", border: "1.5px solid rgba(129,140,248,0.55)" }} />
    ) : null}
    <svg width="34" height="44" viewBox="0 0 34 44" style={{ display: "block", filter: "drop-shadow(0 2px 4px rgba(0,0,0,0.5))" }}>
      <path d="M4 3 L4 33 L12 25 L18 39 L24 36 L18 23 L29 22 Z" fill="#0b0d14" stroke="#ffffff" strokeWidth="2.2" strokeLinejoin="round" />
    </svg>
  </div>
);

/**
 * A capture with a camera. `camera="follow"` pans and zooms with the recorded
 * pointer (smoothed); a `[x, y]` fixes the zoom origin. The cursor is drawn in
 * post from the same pointer log, since headless captures have none.
 */
export const CameraCapture: React.FC<{
  name: string;
  track: Markers;
  from?: number;
  to?: number;
  rate?: number;
  zoom?: number;
  camera?: "follow" | [number, number];
  cursor?: boolean;
  smooth?: number;
}> = ({ name, track, from = 0, to, rate = 1, zoom = 1.8, camera = "follow", cursor = true, smooth = 0.14 }) => {
  const frame = useCurrentFrame();
  const vp = track.viewport ?? { width: 1280, height: 720, dpr: 1.5 };
  const k = CAP_W / vp.width; // capture CSS px → output px
  const pts = track.pointer ?? [];
  const at = (f: number) => pts[Math.max(0, Math.min(pts.length - 1, Math.round(from + f * rate)))] ?? [vp.width / 2, vp.height / 2, 0];
  // deterministic smoothing: replay the EMA from the segment's first frame
  let tx = at(0)[0];
  let ty = at(0)[1];
  for (let f = 1; f <= frame; f++) {
    const p = at(f);
    tx += (p[0] - tx) * smooth;
    ty += (p[1] - ty) * smooth;
  }
  const target = camera === "follow" ? [tx * k, ty * k] : [camera[0] * CAP_W, camera[1] * CAP_H];
  // keep the zoomed image covering the frame
  const cx = Math.max(CAP_W / 2 / zoom, Math.min(CAP_W - CAP_W / 2 / zoom, target[0]));
  const cy = Math.max(CAP_H / 2 / zoom, Math.min(CAP_H - CAP_H / 2 / zoom, target[1]));
  const p = at(frame);
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: CAP_W,
          height: CAP_H,
          transform: `translate(${CAP_W / 2 - cx * zoom}px, ${CAP_H / 2 - cy * zoom}px) scale(${zoom})`,
          transformOrigin: "0 0",
        }}
      >
        <OffthreadVideo src={staticFile(`captures/${name}.mp4`)} startFrom={from} endAt={to} playbackRate={rate} muted style={{ width: CAP_W, height: CAP_H, display: "block" }} />
        {cursor && pts.length ? <Cursor x={p[0] * k} y={p[1] * k} down={p[2] === 1} scale={1.1 / zoom} /> : null}
      </div>
    </AbsoluteFill>
  );
};

/** capture frame → scene frame for a trimmed / re-timed capture */
export const toScene = (captureFrame: number, from = 0, rate = 1) => Math.round((captureFrame - from) / rate);

/** Rapid-fire keycap chords: each marker pops at its frame and yields to the next. */
export const ChordOverlay: React.FC<{
  markers: Markers;
  from?: number;
  rate?: number;
  linger?: number;
  bottom?: number;
  size?: number;
}> = ({ markers, from = 0, rate = 1, linger = 42, bottom = 64, size = 72 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const list = markers.markers.filter((m) => m.keys?.length);
  let idx = -1;
  for (let i = 0; i < list.length; i++) if (toScene(list[i].frame, from, rate) <= frame) idx = i;
  if (idx < 0) return null;
  const m = list[idx];
  const start = toScene(m.frame, from, rate);
  const next = list[idx + 1] ? toScene(list[idx + 1].frame, from, rate) : Infinity;
  const end = Math.min(start + linger, next);
  const pop = spring({ frame: frame - start, fps, config: { damping: 14, stiffness: 260, mass: 0.7 } });
  const out = interpolate(frame, [end - 8, end], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const pressed = frame - start < 5;
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 14,
        opacity: out,
        transform: `scale(${0.85 + pop * 0.15}) translateY(${(1 - pop) * 16}px)`,
      }}
    >
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        {glyphs(m.keys!).map((k, i) => (
          <React.Fragment key={i}>
            <Keycap label={k} size={size} pressed={pressed} />
          </React.Fragment>
        ))}
      </div>
      {m.hint ? (
        <div
          style={{
            fontSize: 26,
            color: "#e6e7ef",
            fontWeight: 500,
            padding: "8px 18px",
            borderRadius: 12,
            background: "rgba(8,9,14,0.78)",
            border: "1px solid rgba(255,255,255,0.1)",
            backdropFilter: "blur(8px)",
          }}
        >
          {m.hint}
        </div>
      ) : null}
    </div>
  );
};

/** A caption pinned to a corner over a capture. */
export const Caption: React.FC<{
  kicker?: string;
  title: string;
  sub?: string;
  at?: number;
  until?: number;
  corner?: "tl" | "tr" | "bl" | "br";
  style?: React.CSSProperties;
}> = ({ kicker, title, sub, at = 0, until, corner = "tl", style }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const voiced = React.useContext(VoiceContext);
  const inS = spring({ frame: frame - at, fps, config: { damping: 18, stiffness: 180 } });
  if (voiced || !SHOW_CAPTIONS) return null;
  const outO = until === undefined ? 1 : interpolate(frame, [until - 8, until], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  if (frame < at) return null;
  const pos: React.CSSProperties = {
    position: "absolute",
    ...(corner.includes("t") ? { top: 48 } : { bottom: 48 }),
    ...(corner.includes("l") ? { left: 56 } : { right: 56 }),
    textAlign: corner.includes("l") ? "left" : "right",
  };
  return (
    <div
      style={{
        ...pos,
        opacity: inS * outO,
        transform: `translateY(${(1 - inS) * 14}px)`,
        display: "inline-flex",
        flexDirection: "column",
        alignItems: corner.includes("l") ? "flex-start" : "flex-end",
        gap: 10,
        maxWidth: 820,
        padding: "18px 26px 20px",
        borderRadius: 18,
        background: "rgba(6,7,12,0.78)",
        border: "1px solid rgba(255,255,255,0.1)",
        backdropFilter: "blur(12px)",
        ...style,
      }}
    >
      {kicker ? (
        <div style={{ color: "#818cf8", fontSize: 19, fontWeight: 600, letterSpacing: 4, textTransform: "uppercase" }}>{kicker}</div>
      ) : null}
      <div style={{ color: "#f4f4f8", fontSize: 44, fontWeight: 600, letterSpacing: -1, lineHeight: 1.1 }}>{title}</div>
      {sub ? (
        <div style={{ color: "#aab0c2", fontSize: 24, lineHeight: 1.35, fontFamily: sub.startsWith("$") ? MONO_STACK : undefined }}>{sub}</div>
      ) : null}
    </div>
  );
};

/** Soft vignette so captions read over a bright capture. */
export const Shade: React.FC<{ top?: boolean; bottom?: boolean }> = ({ top, bottom }) => (
  <AbsoluteFill
    style={{
      pointerEvents: "none",
      background: [
        top ? "linear-gradient(180deg, rgba(4,5,10,0.7) 0%, rgba(4,5,10,0) 28%)" : null,
        bottom ? "linear-gradient(0deg, rgba(4,5,10,0.75) 0%, rgba(4,5,10,0) 30%)" : null,
      ]
        .filter(Boolean)
        .join(", "),
    }}
  />
);
