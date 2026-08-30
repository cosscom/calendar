import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { FONT_STACK, MONO_STACK } from "../ui";

export const ACCENT = "#818cf8";

/** `*word*` = accent, `\n` = new line. */
type Token = { text: string; accent: boolean; line: number; word: number };
const tokenize = (text: string): Token[] => {
  const out: Token[] = [];
  text.split("\n").forEach((line, li) => {
    let accent = false;
    line.split(" ").forEach((w, wi) => {
      const chars = [...w];
      for (let ci = 0; ci < chars.length; ci++) {
        const c = chars[ci];
        if (c === "\\" && chars[ci + 1] === "*") {
          out.push({ text: "*", accent, line: li, word: wi });
          ci++;
          continue;
        }
        if (c === "*") {
          accent = !accent;
          continue;
        }
        out.push({ text: c, accent, line: li, word: wi });
      }
      if (wi < line.split(" ").length - 1) out.push({ text: " ", accent, line: li, word: wi });
    });
  });
  return out;
};

export type Mode = "chars" | "words" | "lines" | "type" | "slide" | "fade";

type Props = {
  text: string;
  mode?: Mode;
  /** frame the card starts */
  at?: number;
  /** frames fully on screen before it leaves or parks */
  hold?: number;
  /** shrink to the top-right corner instead of leaving */
  park?: boolean;
  size?: number;
  weight?: 400 | 600 | 800;
  mono?: boolean;
  caret?: "_" | "|";
  align?: "center" | "left";
  /** cursor blinks after typing finishes (type mode) */
  blink?: boolean;
  /** frame a parked card fades away */
  until?: number;
  /** vertical offset from centre, px */
  y?: number;
  /** frames between units; overrides the mode default */
  stagger?: number;
};

/** frames until the last unit has landed */
export const inLength = (text: string, mode: Mode = "words", stagger = STAGGER[mode]) => {
  const tokens = tokenize(text);
  const unit = (t: Token, i: number) =>
    mode === "chars" || mode === "slide" || mode === "type" ? i : mode === "words" ? t.line * 100 + t.word : t.line;
  const n = new Set(tokens.map(unit)).size;
  return (n - 1) * stagger + (mode === "fade" ? 30 : 14);
};

const STAGGER: Record<Mode, number> = { chars: 1.4, words: 5, lines: 7, type: 2.2, slide: 1, fade: 0 };

export const Kinetic: React.FC<Props> = ({
  text,
  mode = "words",
  at = 0,
  hold = 45,
  park = false,
  size = 120,
  weight = 800,
  mono = false,
  caret = "_",
  align = "center",
  blink = true,
  until,
  y = 0,
  stagger: staggerProp,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const f = frame - at;
  const tokens = tokenize(text);
  const nLines = tokens[tokens.length - 1]?.line + 1 || 1;

  const unit = (t: Token, i: number) =>
    mode === "chars" || mode === "slide" || mode === "type" ? i : mode === "words" ? t.line * 100 + t.word : t.line;
  const units = [...new Set(tokens.map(unit))];
  const stagger = staggerProp ?? STAGGER[mode];
  const inDur = mode === "fade" ? 30 : 14;
  const total = (units.length - 1) * stagger + inDur;
  const outAt = total + hold;

  // park: whole card scales into the corner and stays
  const parkT = park
    ? spring({ frame: f - outAt, fps, config: { damping: 22, stiffness: 120 }, durationInFrames: 24 })
    : 0;
  const scale = 1 - parkT * 0.7;
  const tx = parkT * 700;
  const ty = parkT * -420 + y * (1 - parkT);
  const gone = until === undefined ? 1 : interpolate(f, [until - at, until - at + 8], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  const glyph = (t: Token, i: number) => {
    const u = units.indexOf(unit(t, i));
    const inF = f - u * stagger;
    const outF = f - outAt - (units.length - 1 - u) * stagger * 0.6;

    if (mode === "type") {
      const typed = inF >= 0;
      const erased = !park && outF >= 0;
      return typed && !erased ? t.text : "";
    }

    const enter = mode === "fade" ? interpolate(inF, [0, inDur], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
      : spring({ frame: inF, fps, config: { damping: 200 }, durationInFrames: inDur });
    const leave = park ? 1 : interpolate(outF, [0, 10], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
    const p = enter * leave;
    const style: React.CSSProperties = {
      display: "inline-block",
      whiteSpace: "pre",
      color: t.accent ? ACCENT : "#f2f2f5",
      opacity: p,
      filter: mode === "slide" ? undefined : `blur(${(1 - p) * 10}px)`,
      transform:
        mode === "slide" ? `translateY(${(1 - enter) * 100 + (1 - leave) * -100}%)`
        : mode === "lines" ? `translateY(${(1 - enter) * 40}px)`
        : `translateY(${(1 - enter) * 16 - (1 - leave) * 16}px)`,
    };
    return <span style={style}>{t.text}</span>;
  };

  const typedCount = mode === "type" ? tokens.filter((t, i) => glyph(t, i) !== "").length : 0;
  const typing = mode === "type" && f >= 0 && (typedCount < tokens.length || (f >= outAt && typedCount > 0 && !park));
  const showCaret = mode === "type" && f >= 0 && (typing || !blink || Math.floor(f / 14) % 2 === 0);

  const lines = Array.from({ length: nLines }, (_, li) => {
    const inLine = tokens.map((t, i) => [t, i] as const).filter(([t]) => t.line === li);
    const words: (readonly [Token, number])[][] = [];
    inLine.forEach((p) => {
      if (p[0].text === " " || !words.length || words[words.length - 1][0][0].word !== p[0].word) words.push([]);
      words[words.length - 1].push(p);
    });
    return words;
  });

  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: align === "center" ? "center" : "flex-start",
        padding: "0 160px",
        transform: `translate(${tx}px, ${ty}px) scale(${scale})`,
        transformOrigin: "center",
        opacity: gone,
      }}
    >
      <div
        style={{
          fontFamily: mono ? MONO_STACK : FONT_STACK,
          fontWeight: mono ? 600 : weight,
          fontSize: size,
          lineHeight: 1.02,
          letterSpacing: mono ? 0 : -size * 0.03,
          textAlign: align,
          overflow: mode === "slide" ? "hidden" : undefined,
        }}
      >
        {lines.map((line, li) => (
          <div key={li} style={{ display: "block" }}>
            {line.map((word, wi) => (
              <span key={wi} style={{ display: "inline-block", whiteSpace: "pre" }}>
                {word.map(([t, i]) => (mode === "type" ? <span key={i} style={{ whiteSpace: "pre", color: t.accent ? ACCENT : "#f2f2f5" }}>{glyph(t, i)}</span> : <React.Fragment key={i}>{glyph(t, i)}</React.Fragment>))}
              </span>
            ))}
            {mode === "type" && li === nLines - 1 ? (
              <span style={{ color: ACCENT, opacity: showCaret ? 1 : 0, fontWeight: 400 }}>{caret === "_" ? "_" : "▏"}</span>
            ) : null}
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
};

/** The kit's stage: near-black, fine grid, a few blurred colour pools, vignette. */
export const Stage: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <AbsoluteFill style={{ background: "#050507" }}>
    <AbsoluteFill
      style={{
        backgroundImage:
          "linear-gradient(rgba(255,255,255,0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.045) 1px, transparent 1px)",
        backgroundSize: "24px 24px",
      }}
    />
    <AbsoluteFill style={{ filter: "blur(140px)", opacity: 0.5 }}>
      {[
        ["#c2410c", 22, 40, 700],
        ["#1d4ed8", 70, 28, 640],
        ["#15803d", 46, 74, 560],
        ["#be123c", 82, 72, 520],
        ["#7c3aed", 16, 80, 480],
      ].map(([c, x, y, r], i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            left: `calc(${x}% - ${Number(r) / 2}px)`,
            top: `calc(${y}% - ${Number(r) / 2}px)`,
            width: r,
            height: r,
            borderRadius: "50%",
            background: c as string,
            opacity: 0.35,
          }}
        />
      ))}
    </AbsoluteFill>
    <AbsoluteFill style={{ background: "radial-gradient(80% 70% at 50% 50%, transparent 30%, rgba(5,5,7,0.85) 100%)" }} />
    {children}
  </AbsoluteFill>
);

/** A capture floating on the stage: 80%, rounded, shadowed, fading up at `at`. */
export const Window: React.FC<{ at?: number; scale?: number; children: React.ReactNode }> = ({ at = 0, scale = 0.8, children }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = spring({ frame: frame - at, fps, config: { damping: 200 }, durationInFrames: 20 });
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center" }}>
      <div
        style={{
          position: "relative",
          width: 1920,
          height: 1080,
          transform: `scale(${scale * (0.97 + 0.03 * t)})`,
          opacity: t,
          borderRadius: 20,
          overflow: "hidden",
          border: "1px solid rgba(255,255,255,0.12)",
          boxShadow: "0 40px 120px rgba(0,0,0,0.7)",
          background: "#04050a",
        }}
      >
        {children}
      </div>
    </AbsoluteFill>
  );
};
