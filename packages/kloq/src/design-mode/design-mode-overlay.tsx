"use client";

import * as React from "react";
import { Card } from "../ui/card";
import { Label } from "../ui/label";
import { Switch } from "../ui/switch";
import { type CraftEvent, craftBus } from "../lib/craft-bus";
import {
  getScheme,
  getTheme,
  setScheme,
  setTheme,
  THEMES,
  type KloqScheme,
} from "../lib/themes";
import { Slider } from "../ui/slider";
import { getNetworkSim, subscribeNetworkSim } from "./network-sim";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "../ui/tooltip";
import { formatDaySpan, formatRange } from "../lib/calendar-types";
import { cn } from "../lib/utils";
import { PIN_ORDER, PINS } from "./pins";
import { useDesignMode } from "./design-mode-provider";
import { prefersReducedMotion } from "../lib/springs";

/* ────────────────────────────────────────────────────────────────────
   Annotation pins
   ──────────────────────────────────────────────────────────────────── */

interface PlacedPin {
  id: string;
  num: number;
  x: number;
  y: number;
  label?: string;
}

function scanPins(): PlacedPin[] {
  const placed: PlacedPin[] = [];
  for (const id of PIN_ORDER) {
    const el = document.querySelector<HTMLElement>(`[data-craft="${id}"]`);
    if (!el) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;
    placed.push({
      id,
      num: placed.length + 1,
      // anchor: top-right corner, nudged inward
      x: rect.right - 4,
      y: rect.top + 4,
      label: el.dataset.craftLabel,
    });
  }
  return placed;
}

function Pins(): React.ReactElement {
  const [pins, setPins] = React.useState<PlacedPin[]>([]);
  const [hovered, setHovered] = React.useState<string | null>(null);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const didAnimate = React.useRef(false);

  // Scan on mount, on DOM mutations, and on scroll/resize (rAF-coalesced).
  // During a drag, pins retreat entirely (they can't track per-frame
  // transforms without lying about position) and return — rescanned to the
  // settled layout — once the drag ends.
  React.useEffect(() => {
    let raf = 0;
    let dragging = false;
    let settleTimer: ReturnType<typeof setTimeout> | undefined;
    const rescan = () => {
      if (dragging) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setPins(scanPins()));
    };
    rescan();
    const unsub = craftBus.subscribe((e: CraftEvent) => {
      if (e.type === "drag:start") {
        dragging = true;
        containerRef.current?.setAttribute("data-dragging", "true");
      } else if (e.type === "drag:end") {
        dragging = false;
        // wait out the settle spring before pins land back
        clearTimeout(settleTimer);
        settleTimer = setTimeout(() => {
          containerRef.current?.removeAttribute("data-dragging");
          rescan();
        }, 250);
      }
    });
    const mo = new MutationObserver(rescan);
    mo.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-craft", "data-craft-label", "style", "class"],
    });
    window.addEventListener("scroll", rescan, { capture: true, passive: true });
    window.addEventListener("resize", rescan, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(settleTimer);
      unsub();
      mo.disconnect();
      window.removeEventListener("scroll", rescan, { capture: true });
      window.removeEventListener("resize", rescan);
    };
  }, []);

  // Stagger pins in once, via WAAPI.
  React.useEffect(() => {
    if (didAnimate.current || pins.length === 0 || !containerRef.current)
      return;
    didAnimate.current = true;
    if (prefersReducedMotion()) return;
    const dots =
      containerRef.current.querySelectorAll<HTMLElement>("[data-dm-pin]");
    dots.forEach((dot, i) => {
      dot.animate(
        [
          { opacity: 0, transform: "scale(0.4)" },
          { opacity: 1, transform: "scale(1)" },
        ],
        {
          duration: 240,
          delay: i * 60,
          easing: "cubic-bezier(0.2, 0.9, 0.3, 1.3)",
          fill: "backwards",
        },
      );
    });
  }, [pins]);

  const hoveredPin = pins.find((p) => p.id === hovered);
  const hoveredNote = hoveredPin ? PINS[hoveredPin.id] : null;

  return (
    <div ref={containerRef} aria-hidden>
      {pins.map((pin) => (
        <div
          key={pin.id}
          className="dm-pin"
          data-dm-pin
          style={{ left: pin.x, top: pin.y }}
          onMouseEnter={() => setHovered(pin.id)}
          onMouseLeave={() =>
            setHovered((h) => (h === pin.id ? null : h))
          }
        >
          {pin.num}
        </div>
      ))}
      {hoveredPin && hoveredNote ? (
        <Card
          className="dm-pin-card gap-1 px-3.5 py-3"
          style={{
            left: Math.min(hoveredPin.x + 14, window.innerWidth - 288),
            top: Math.min(hoveredPin.y - 6, window.innerHeight - 160),
          }}
        >
          <div className="font-semibold text-sm">
            <span className="mr-1.5 text-red-500 tabular-nums">
              {hoveredPin.num}
            </span>
            {hoveredNote.title}
          </div>
          <div className="text-muted-foreground text-xs leading-relaxed">
            {hoveredNote.note}
          </div>
        </Card>
      ) : null}
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────
   Hover inspect — imperative; nothing re-renders on mousemove.
   ──────────────────────────────────────────────────────────────────── */

/** Rounds a px string ("12.5px" → "12.5", "0px" → "0"). */
const px = (v: string) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? String(Math.round(n * 10) / 10) : "0";
};

/** Condenses a 4-side box value into CSS shorthand ("8 8 8 8" → "8"). */
function shorthand(t: string, r: string, b: string, l: string): string {
  const [T, R, B, L] = [px(t), px(r), px(b), px(l)];
  if (T === R && R === B && B === L) return T;
  if (T === B && R === L) return `${T} ${R}`;
  return `${T} ${R} ${B} ${L}`;
}

/**
 * Multi-line readout for the inspect badge: size, radius, padding, type,
 * flex/grid gap — everything read off live computed styles, nothing guessed.
 */
function describeElement(target: HTMLElement, rect: DOMRect): string {
  const cs = getComputedStyle(target);
  const lines = [`${Math.round(rect.width)} × ${Math.round(rect.height)}`];

  const radius = shorthand(
    cs.borderTopLeftRadius,
    cs.borderTopRightRadius,
    cs.borderBottomRightRadius,
    cs.borderBottomLeftRadius,
  );
  if (radius !== "0") lines.push(`r ${radius}`);

  const pad = shorthand(
    cs.paddingTop,
    cs.paddingRight,
    cs.paddingBottom,
    cs.paddingLeft,
  );
  if (pad !== "0") lines.push(`p ${pad}`);

  if (target.textContent?.trim())
    lines.push(`${px(cs.fontSize)}/${px(cs.lineHeight)} · ${cs.fontWeight}`);

  if (/^(flex|grid|inline-flex|inline-grid)$/.test(cs.display)) {
    const gap =
      cs.columnGap === cs.rowGap
        ? px(cs.rowGap)
        : `${px(cs.rowGap)} ${px(cs.columnGap)}`;
    lines.push(`${cs.display}${gap !== "0" ? ` · gap ${gap}` : ""}`);
  }

  const bw = px(cs.borderTopWidth);
  if (bw !== "0") lines.push(`border ${bw}`);

  return lines.join("\n");
}

function HoverInspect(): React.ReactElement {
  const outlineRef = React.useRef<HTMLDivElement>(null);
  const badgeRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const outline = outlineRef.current;
    const badge = badgeRef.current;
    if (!outline || !badge) return;

    let raf = 0;
    const onMove = (e: MouseEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const hit = document.elementFromPoint(e.clientX, e.clientY);
        const target =
          hit && !hit.closest("[data-design-overlay]")
            ? (hit as HTMLElement)
            : null;
        if (!target || target === document.documentElement || target === document.body) {
          outline.style.visibility = "hidden";
          return;
        }
        const rect = target.getBoundingClientRect();
        outline.style.visibility = "visible";
        outline.style.transform = `translate(${rect.left}px, ${rect.top}px)`;
        outline.style.width = `${rect.width}px`;
        outline.style.height = `${rect.height}px`;
        badge.textContent = describeElement(target, rect);
      });
    };
    const onLeave = () => {
      outline.style.visibility = "hidden";
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    document.documentElement.addEventListener("mouseleave", onLeave);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("mousemove", onMove);
      document.documentElement.removeEventListener("mouseleave", onLeave);
    };
  }, []);

  return (
    <div ref={outlineRef} className="dm-inspect-outline left-0 top-0" aria-hidden>
      <div ref={badgeRef} className="dm-inspect-badge" />
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────
   Live inspector panel — craft-bus readouts written straight to DOM.
   ──────────────────────────────────────────────────────────────────── */

/** Normalizes velocity for the live bar (1500 px/s pegs it). */
const velNorm = (velocity: number) =>
  Math.min(Math.max(velocity / 1500, 0), 1);

function InspectorPanel({
  dim,
  onDimChange,
}: {
  dim: boolean;
  onDimChange: (dim: boolean) => void;
}): React.ReactElement {
  const kindRef = React.useRef<HTMLSpanElement>(null);
  const rangeRef = React.useRef<HTMLSpanElement>(null);
  const velRef = React.useRef<HTMLSpanElement>(null);
  const velBarRef = React.useRef<HTMLDivElement>(null);
  const [showGrid, setShowGrid] = React.useState(false);

  React.useEffect(() => {
    const idle = () => {
      if (kindRef.current) kindRef.current.textContent = "idle — drag something";
      if (rangeRef.current) rangeRef.current.textContent = "—";
      if (velRef.current) velRef.current.textContent = "0 px/s";
      if (velBarRef.current) velBarRef.current.style.transform = "scaleX(0)";
    };
    idle();
    const unsub = craftBus.subscribe((e: CraftEvent) => {
      if (e.type === "design-mode") return;
      if (e.type === "drag:end") {
        idle();
        return;
      }
      const f = e.frame;
      if (kindRef.current) kindRef.current.textContent = f.kind;
      if (rangeRef.current)
        rangeRef.current.textContent =
          f.endDayIndex != null
            ? `${formatDaySpan(f.dayIndex, f.endDayIndex)} · all day`
            : formatRange(f.startMin, f.endMin);
      if (velRef.current)
        velRef.current.textContent = `${Math.round(f.velocity)} px/s`;
      if (velBarRef.current)
        velBarRef.current.style.transform = `scaleX(${velNorm(f.velocity)})`;
    });
    return unsub;
  }, []);

  return (
    <>
      {showGrid ? <div className="dm-grid" /> : null}
      <Card className="pointer-events-auto fixed right-4 bottom-4 w-64 gap-2.5 px-3.5 py-3 font-mono text-xs">
        <div className="flex items-center justify-between">
          <span className="font-sans font-semibold text-[0.8125rem]">
            Inspector
          </span>
          <span className="text-muted-foreground">craft-bus</span>
        </div>
        <Row label="state">
          <span ref={kindRef} />
        </Row>
        <Row label="time">
          <span ref={rangeRef} className="tabular-nums" />
        </Row>
        <Row label="velocity">
          <span ref={velRef} className="tabular-nums" />
        </Row>
        <div className="h-1 overflow-hidden rounded-full bg-muted">
          <div
            ref={velBarRef}
            className="h-full w-full origin-left rounded-full bg-red-500"
            style={{ transform: "scaleX(0)" }}
          />
        </div>
        <div className="mt-1 flex items-center justify-between border-t pt-2.5">
          <Label className="font-sans text-xs" htmlFor="dm-8pt">
            8pt grid
          </Label>
          <Switch
            id="dm-8pt"
            checked={showGrid}
            onCheckedChange={setShowGrid}
          />
        </div>
        <div className="flex items-center justify-between">
          <Label className="font-sans text-xs" htmlFor="dm-dim">
            Dim page
          </Label>
          <Switch
            id="dm-dim"
            checked={dim}
            onCheckedChange={onDimChange}
          />
        </div>
        <NetworkSection />
        <ThemeSection />
      </Card>
    </>
  );
}

/* ────────────────────────────────────────────────────────────────────
   Network section — appears only when the app registers a network sim
   (see network-sim.ts). Latency + failure knobs write straight to the
   handle; stats stream back imperatively.
   ──────────────────────────────────────────────────────────────────── */

const FAILURE_STEPS = [0, 0.25, 0.5] as const;

function NetworkSection(): React.ReactElement | null {
  const [, force] = React.useReducer((n: number) => n + 1, 0);
  const sim = getNetworkSim();
  const inFlightRef = React.useRef<HTMLSpanElement>(null);
  const lastRef = React.useRef<HTMLSpanElement>(null);

  // re-render on register/unregister and knob changes; per-request stat
  // ticks write straight to the DOM
  React.useEffect(() => {
    const wire = () => {
      const s = getNetworkSim();
      if (!s) return undefined;
      let latency = s.getLatency();
      let failureRate = s.getFailureRate();
      let enabled = s.getEnabled?.() ?? true;
      return s.subscribe(() => {
        if (inFlightRef.current)
          inFlightRef.current.textContent = String(s.getInFlight());
        if (lastRef.current) {
          const last = s.getLastResult();
          lastRef.current.textContent = last ?? "—";
          lastRef.current.style.color =
            last === "fail" ? "var(--color-red-500)" : "";
        }
        const nextLatency = s.getLatency();
        const nextFailureRate = s.getFailureRate();
        const nextEnabled = s.getEnabled?.() ?? true;
        if (
          nextLatency !== latency ||
          nextFailureRate !== failureRate ||
          nextEnabled !== enabled
        ) {
          latency = nextLatency;
          failureRate = nextFailureRate;
          enabled = nextEnabled;
          force();
        }
      });
    };
    let unsubStats = wire();
    const unsubReg = subscribeNetworkSim(() => {
      unsubStats?.();
      unsubStats = wire();
      force();
    });
    return () => {
      unsubReg();
      unsubStats?.();
    };
  }, []);

  if (!sim) return null;
  // `getEnabled` is optional on the handle — an older sim is always on
  const enabled = sim.getEnabled?.() ?? true;

  return (
    <div className="mt-1 flex flex-col gap-2 border-t pt-2.5">
      <div className="flex items-center justify-between">
        <span className="font-sans text-xs font-semibold">Network</span>
        {enabled ? (
          <span className="text-muted-foreground">
            <span ref={inFlightRef}>{sim.getInFlight()}</span> in flight ·{" "}
            <span ref={lastRef}>{sim.getLastResult() ?? "—"}</span>
          </span>
        ) : (
          <span className="text-muted-foreground/60">off</span>
        )}
      </div>
      {sim.setEnabled ? (
        <div className="flex items-center justify-between">
          <Label className="font-sans text-xs" htmlFor="dm-async">
            Async server
          </Label>
          <Switch
            id="dm-async"
            checked={enabled}
            onCheckedChange={(checked) => sim.setEnabled?.(checked)}
          />
        </div>
      ) : null}
      <div className="flex items-center gap-2">
        <span className="w-14 shrink-0 font-sans text-[11px] text-muted-foreground">
          latency
        </span>
        <Slider
          min={0}
          max={2000}
          step={50}
          value={sim.getLatency()}
          onValueChange={(v) =>
            sim.setLatency(Array.isArray(v) ? v[0] : (v as number))
          }
          aria-label="Simulated latency"
        />
        <span className="w-12 shrink-0 text-right tabular-nums">
          {sim.getLatency()}ms
        </span>
      </div>
      <div className="flex items-center gap-2">
        <span className="w-14 shrink-0 font-sans text-[11px] text-muted-foreground">
          failure
        </span>
        <div className="flex items-center gap-1">
          {FAILURE_STEPS.map((rate) => (
            <button
              key={rate}
              type="button"
              data-active={sim.getFailureRate() === rate || undefined}
              onClick={() => sim.setFailureRate(rate)}
              className={cn(
                "rounded px-1.5 py-0.5 text-[11px] tabular-nums text-muted-foreground",
                "hover:bg-accent data-active:bg-accent data-active:text-foreground",
              )}
            >
              {rate * 100}%
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────
   Theme picker — a real setting (persists after design mode closes).
   ──────────────────────────────────────────────────────────────────── */

const SCHEMES: { key: KloqScheme; label: string }[] = [
  { key: "light", label: "Light" },
  { key: "dark", label: "Dark" },
  { key: "system", label: "Auto" },
];

function ThemeSection(): React.ReactElement {
  const [active, setActive] = React.useState(() => getTheme());
  const [scheme, setSchemeState] = React.useState<KloqScheme>(() => getScheme());

  return (
    <div className="mt-1 border-t pt-2.5">
      {/* scheme — the axis that picks between each theme's light/dark block */}
      <div className="flex items-center justify-between gap-2">
        <span className="font-sans text-xs text-muted-foreground">
          Appearance
        </span>
        <div
          role="group"
          aria-label="Colour scheme"
          className="flex items-center rounded-md border p-0.5"
        >
          {SCHEMES.map((s) => (
            <button
              key={s.key}
              type="button"
              aria-pressed={scheme === s.key}
              onClick={() => {
                setScheme(s.key);
                setSchemeState(s.key);
              }}
              className={cn(
                "cursor-pointer rounded-[5px] px-1.5 py-0.5 font-sans text-[11px] text-muted-foreground transition-colors",
                scheme === s.key && "bg-accent text-foreground",
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <span className="mt-2.5 block font-sans text-xs text-muted-foreground">
        Theme
      </span>
      <ThemeRow
        label="coss"
        themes={THEMES.filter((t) => t.family === "coss")}
        active={active}
        onPick={setActive}
      />
      <ThemeRow
        label="editor"
        themes={THEMES.filter((t) => t.family === "editor")}
        active={active}
        onPick={setActive}
      />
    </div>
  );
}

function ThemeRow({
  label,
  themes,
  active,
  onPick,
}: {
  label: string;
  themes: typeof THEMES;
  active: string;
  onPick: (id: string) => void;
}): React.ReactElement {
  return (
    <div className="mt-2">
      <span className="font-sans text-[10px] uppercase tracking-wide text-muted-foreground/70">
        {label}
      </span>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {themes.map((t) => (
          <Tooltip key={t.id}>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label={`${t.name} theme`}
                  aria-pressed={active === t.id}
                  onClick={() => {
                    setTheme(t.id);
                    onPick(t.id);
                  }}
                  className={cn(
                    "relative size-6 shrink-0 cursor-pointer overflow-hidden rounded-full border border-border transition-transform hover:scale-110",
                    active === t.id &&
                      "ring-2 ring-ring ring-offset-2 ring-offset-popover",
                  )}
                  style={{ background: t.swatch[0] }}
                >
                  {/* bg / primary / accent as a fanned swatch */}
                  <span
                    className="absolute inset-y-0 right-0 w-1/2"
                    style={{ background: t.swatch[1] }}
                  />
                  <span
                    className="absolute bottom-0 right-0 h-1/2 w-1/4"
                    style={{ background: t.swatch[2] }}
                  />
                </button>
              }
            />
            <TooltipPopup>{t.credit ?? t.name}</TooltipPopup>
          </Tooltip>
        ))}
      </div>
    </div>
  );
}

function Row({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}): React.ReactElement {
  return (
    <div className={cn("flex items-baseline justify-between gap-2", className)}>
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right">{children}</span>
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────
   Overlay root
   ──────────────────────────────────────────────────────────────────── */

export function DesignModeOverlay(): React.ReactElement | null {
  const { enabled } = useDesignMode();
  // Dim is off by default: the tint desaturates the page and skews theme judgment.
  const [dim, setDim] = React.useState(false);
  if (!enabled) return null;
  return (
    // NOT aria-hidden: this subtree holds real controls (switches, sliders,
    // theme buttons). Hiding it while leaving it focusable is a WCAG 4.1.2
    // failure — the decorative children below opt out individually instead.
    <div data-design-overlay className="pointer-events-none fixed inset-0 z-50">
      {dim ? <div className="dm-backdrop" aria-hidden /> : null}
      <HoverInspect />
      <Pins />
      <InspectorPanel dim={dim} onDimChange={setDim} />
    </div>
  );
}
