"use client";

import { useEffect, useMemo, useRef } from "react";
import { MOTION_DEFAULTS, springLinear, springSamples, type SpringSpec } from "kloq";
import { MiniEvent, type MiniEventColor } from "./mini-event";

const SPRINGS: { id: string; name: string; spec: SpringSpec; color: MiniEventColor; what: string }[] = [
  {
    id: "drag",
    name: "Drag settle",
    spec: MOTION_DEFAULTS.drag,
    color: "violet",
    what: "Let go of a block and it lands. No overshoot, no lerp.",
  },
  {
    id: "resize",
    name: "Resize overshoot",
    spec: MOTION_DEFAULTS.resize,
    color: "blue",
    what: "An edge released stretches a hair past the slot and comes back.",
  },
  {
    id: "keyboard",
    name: "Keyboard nudge",
    spec: MOTION_DEFAULTS.keyboard,
    color: "emerald",
    what: "⌥↑ moves a block fifteen minutes. Stiff, quick, done.",
  },
];

const W = 320;
const H = 112;
const PAD = 10;

function reducedMotion() {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function SpringCard({ name, spec, color, what }: (typeof SPRINGS)[number]) {
  const samples = useMemo(() => springSamples(spec.stiffness, spec.damping), [spec]);
  const { d, targetY, peak } = useMemo(() => {
    const max = Math.max(1, ...samples);
    const top = PAD + 6;
    const x = (i: number) => PAD + (i / Math.max(1, samples.length - 1)) * (W - PAD * 2);
    const y = (v: number) => H - PAD - (v / max) * (H - PAD - top);
    return {
      d: samples.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" "),
      targetY: y(1),
      peak: max,
    };
  }, [samples]);

  const block = useRef<HTMLDivElement>(null);
  const sweep = useRef<SVGLineElement>(null);
  const root = useRef<HTMLButtonElement>(null);

  const play = () => {
    if (reducedMotion()) return;
    const easing = springLinear(spec.stiffness, spec.damping);
    block.current?.animate(
      [{ translate: "0 -40px" }, { translate: "0 0" }],
      { duration: spec.ms, easing, fill: "both" },
    );
    sweep.current?.animate(
      [{ transform: `translateX(${PAD}px)` }, { transform: `translateX(${W - PAD}px)` }],
      { duration: spec.ms, easing: "linear", fill: "both" },
    );
  };

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        play();
        io.disconnect();
      },
      { threshold: 0.7 },
    );
    io.observe(el);
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <button
      ref={root}
      type="button"
      onClick={play}
      onPointerEnter={play}
      className="group flex flex-col rounded-xl border bg-card p-5 text-left shadow-xs transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      {/* the verb lives in the content, not an aria-label: an overriding label
          would drop the card's own text from the accessible name */}
      <span className="sr-only">Play the </span>
      <div className="flex items-baseline justify-between gap-4">
        <h3 className="font-medium">{name}</h3>
        <span className="font-mono text-xs text-muted-foreground tabular-nums">
          k {spec.stiffness} · c {spec.damping} · {spec.ms} ms
        </span>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{what}</p>

      <div className="mt-4 grid grid-cols-[1fr_5.5rem] gap-3">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full overflow-visible text-foreground" aria-hidden>
          <line x1={PAD} x2={W - PAD} y1={targetY} y2={targetY} className="stroke-border" strokeDasharray="2 4" />
          <line x1={PAD} x2={W - PAD} y1={H - PAD} y2={H - PAD} className="stroke-border" />
          <path d={d} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
          <line ref={sweep} x1="0" x2="0" y1={PAD} y2={H - PAD} className="stroke-red-500" strokeWidth="1" />
          <text x={W - PAD} y={targetY - 4} textAnchor="end" className="fill-muted-foreground font-mono text-[9px]">
            1.0
          </text>
        </svg>
        <div aria-hidden className="relative overflow-hidden rounded-md border bg-background">
          <div className="absolute inset-x-0 top-1/3 border-t" />
          <div className="absolute inset-x-0 top-2/3 border-t" />
          <MiniEvent ref={block} color={color} title="" className="absolute inset-x-2 top-[calc(66%-0.75rem)] h-6" />
        </div>
      </div>

      <p className="mt-3 font-mono text-xs text-muted-foreground tabular-nums">
        {samples.length} frames sampled · peak {peak.toFixed(3)} · {peak > 1.02 ? "overshoots" : "settles clean"} · plays as CSS linear()
      </p>
    </button>
  );
}

export function SpringLab() {
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {SPRINGS.map((s) => (
        <SpringCard key={s.id} {...s} />
      ))}
    </div>
  );
}
