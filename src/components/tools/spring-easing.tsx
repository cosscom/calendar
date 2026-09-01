"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Play } from "lucide-react";
import { springLinear, springSamples } from "kloq";
import { Button } from "@/components/ui/button";

/**
 * Spring → CSS linear().
 *
 * The whole tool is `springLinear(stiffness, damping, samples)` — kloq's own
 * sampler, imported, not re-implemented. Everything around it is a way to see
 * what the number means: the sampled curve as a graph, and a block that runs
 * the easing for real through WAAPI, which is exactly how the calendar's
 * settle and cancel springs run.
 */

const PRESETS = [
  { name: "drag settle", stiffness: 380, damping: 30 },
  { name: "resize", stiffness: 300, damping: 19 },
  { name: "keyboard", stiffness: 700, damping: 36 },
  { name: "loose", stiffness: 140, damping: 12 },
] as const;

function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (n: number) => void;
}) {
  return (
    <label className="flex flex-col gap-2">
      <span className="flex items-baseline justify-between font-mono text-xs text-muted-foreground">
        {label}
        <span className="text-foreground tabular-nums">{value}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-border accent-red-500 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/24"
      />
    </label>
  );
}

export function SpringEasing() {
  const [stiffness, setStiffness] = useState(380);
  const [damping, setDamping] = useState(30);
  const [samples, setSamples] = useState(40);
  const [duration, setDuration] = useState(420);
  const [copied, setCopied] = useState(false);
  const blockRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);

  const easing = useMemo(
    () => springLinear(stiffness, damping, samples),
    [stiffness, damping, samples],
  );
  // the graph reads the raw samples, so it can't disagree with the CSS above it
  const points = useMemo(() => springSamples(stiffness, damping), [stiffness, damping]);

  const css = `transition-timing-function: ${easing};`;

  const run = () => {
    const el = blockRef.current;
    const track = trackRef.current;
    if (!el || !track) return;
    el.getAnimations().forEach((a) => a.cancel());
    // measured, not `var(--throw)`: WAAPI keyframes are parsed without custom
    // property substitution, so a var() here animates against nothing at all
    const distance = track.clientWidth - el.offsetWidth;
    if (distance <= 0) return;
    el.animate(
      [{ transform: "translateX(0px)" }, { transform: `translateX(${distance}px)` }],
      { duration, easing, fill: "none" },
    );
  };

  // run once on mount and whenever the spring changes, so the block always
  // demonstrates the value currently on screen
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [easing, duration]);

  const copy = async () => {
    await navigator.clipboard.writeText(easing);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  // one polyline through the sampled progress values, y flipped for SVG.
  // The y axis is scaled to whatever the spring actually reaches, so a bouncy
  // setting overshoots visibly instead of running off the top of the box.
  const overshoot = Math.max(...points);
  const yScale = Math.max(1.35, overshoot);
  const y = (p: number) => 100 - (p / yScale) * 100;
  const path = points.map((p, i) => `${(i / (points.length - 1)) * 100},${y(p)}`).join(" ");
  const settled = y(1);

  return (
    <div className="grid gap-px overflow-hidden rounded-xl border bg-border lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
      <div className="flex flex-col gap-6 bg-card p-6">
        <Slider label="stiffness" value={stiffness} min={40} max={800} onChange={setStiffness} />
        <Slider label="damping" value={damping} min={6} max={80} onChange={setDamping} />
        <Slider label="samples" value={samples} min={8} max={120} onChange={setSamples} />
        <Slider label="duration (ms)" value={duration} min={120} max={1400} step={10} onChange={setDuration} />

        <div className="flex flex-col gap-2">
          <span className="font-mono text-xs text-muted-foreground">presets</span>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button
                key={p.name}
                type="button"
                onClick={() => {
                  setStiffness(p.stiffness);
                  setDamping(p.damping);
                }}
                className="rounded-md border px-2.5 py-1 font-mono text-[11px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/24"
              >
                {p.name}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            The first three are the springs kloq actually ships.
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-px bg-border">
        {/* the curve */}
        <div className="bg-card p-6">
          <div className="flex items-baseline justify-between">
            <span className="font-mono text-xs text-muted-foreground">the sampled curve</span>
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              overshoot {(overshoot * 100).toFixed(1)}%
            </span>
          </div>
          <svg
            viewBox="-2 -6 104 112"
            preserveAspectRatio="none"
            className="mt-4 h-40 w-full"
            role="img"
            aria-label={`Spring curve at stiffness ${stiffness}, damping ${damping}`}
          >
            <line x1="0" y1="100" x2="100" y2="100" stroke="currentColor" strokeWidth="0.4" className="text-border" />
            <line x1="0" y1={settled} x2="100" y2={settled} stroke="currentColor" strokeWidth="0.4" strokeDasharray="2 2" className="text-border" />
            <polyline
              points={path}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              className="text-red-500"
            />
          </svg>
          <p className="mt-1 flex justify-between font-mono text-[10px] text-muted-foreground">
            <span>0</span>
            <span>settled — the dashed line is 100%</span>
            <span>1</span>
          </p>
        </div>

        {/* the same easing, run for real */}
        <div className="bg-card p-6">
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs text-muted-foreground">run it</span>
            <Button size="sm" variant="ghost" onClick={run}>
              <Play className="size-3.5" aria-hidden />
              Replay
            </Button>
          </div>
          <div className="mt-4 overflow-hidden rounded-lg border bg-background p-4">
            {/* the track carries no padding of its own, so its clientWidth is
                exactly the distance the block has to travel */}
            <div ref={trackRef}>
              <div className="h-10 w-14 rounded-md bg-red-500" ref={blockRef} />
            </div>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Driven through WAAPI with the value below — no library, no per-frame JavaScript.
          </p>
        </div>

        {/* the payload */}
        <div className="bg-card p-6">
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs text-muted-foreground">paste this</span>
            <Button size="sm" variant="ghost" onClick={copy}>
              {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          <pre className="mt-3 overflow-x-auto rounded-lg border bg-background p-4 font-mono text-xs leading-relaxed">
            <code>{css}</code>
          </pre>
        </div>
      </div>
    </div>
  );
}
