"use client";

import * as React from "react";
import type { KloqSettings } from "../lib/calendar-config";
import { Range, Section, Toggle } from "./panel";
import type { Overlays, PanelState } from "./panel-state";

/** Fixed layer tracking the visible part of the time grid, ruled at the snap step. */
function SnapLines({ settings }: { settings: KloqSettings }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const step = settings.minutesToPx(settings.dayStartMin + settings.snapMinutes) - settings.minutesToPx(settings.dayStartMin);
  React.useEffect(() => {
    const el = ref.current!;
    let raf = 0;
    const place = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const canvas = document.querySelector<HTMLElement>("[data-cal-canvas]");
        if (!canvas) {
          el.style.display = "none";
          return;
        }
        const r = canvas.getBoundingClientRect();
        const clip = canvas.closest<HTMLElement>("[data-cal-scroll]")?.getBoundingClientRect() ?? new DOMRect(0, 0, innerWidth, innerHeight);
        const top = Math.max(r.top, clip.top);
        const bottom = Math.min(r.bottom, clip.bottom);
        if (bottom <= top) {
          el.style.display = "none";
          return;
        }
        el.style.display = "";
        el.style.transform = `translate(${r.left}px, ${top}px)`;
        el.style.width = `${r.width}px`;
        el.style.height = `${bottom - top}px`;
        el.style.backgroundPositionY = `${r.top - top}px`;
      });
    };
    place();
    window.addEventListener("scroll", place, { capture: true, passive: true });
    window.addEventListener("resize", place, { passive: true });
    const mo = new MutationObserver(place);
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["style", "class"] });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", place, { capture: true });
      window.removeEventListener("resize", place);
      mo.disconnect();
    };
  }, []);
  return <div ref={ref} className="dm-snap-lines" style={{ backgroundSize: `100% ${step}px` }} aria-hidden />;
}

export function OverlayLayers({ overlays, width, settings }: { overlays: Overlays; width: number | null; settings: KloqSettings }) {
  React.useEffect(() => {
    const root = document.documentElement;
    if (overlays.hitAreas) root.setAttribute("data-dm-hit", "");
    else root.removeAttribute("data-dm-hit");
    return () => root.removeAttribute("data-dm-hit");
  }, [overlays.hitAreas]);

  React.useEffect(() => {
    const root = document.querySelector<HTMLElement>("[data-kloq-root]");
    if (!root) return;
    if (width) {
      root.style.width = `${width}px`;
      root.style.maxWidth = "100%";
      root.style.marginInline = "auto";
      root.style.outline = "1px dashed var(--color-red-500, #ef4444)";
      root.style.outlineOffset = "-1px";
    }
    return () => {
      root.style.width = "";
      root.style.maxWidth = "";
      root.style.marginInline = "";
      root.style.outline = "";
      root.style.outlineOffset = "";
    };
  }, [width]);

  return (
    <>
      {overlays.dim ? <div className="dm-backdrop" aria-hidden /> : null}
      {overlays.grid ? <div className="dm-grid" aria-hidden /> : null}
      {overlays.snapLines ? <SnapLines settings={settings} /> : null}
    </>
  );
}

const WIDTHS = [
  { at: 375, label: "phone" },
  { at: 640, label: "narrow breakpoint" },
  { at: 768, label: "tablet" },
  { at: 1024, label: "laptop" },
];

export function OverlaysSection({ state, patch }: { state: PanelState; patch: (p: Partial<PanelState>) => void }) {
  const o = state.overlays;
  const set = (k: keyof Overlays) => (v: boolean) => patch({ overlays: { ...o, [k]: v } });
  const on = Object.values(o).filter(Boolean).length + (state.width ? 1 : 0);
  return (
    <Section id="overlays" title="Overlays" summary={on ? `${on} on` : "off"}>
      <Toggle id="dm-grid" label="8pt grid" checked={o.grid} onChange={set("grid")} />
      <Toggle id="dm-snap" label="Snap lines" checked={o.snapLines} onChange={set("snapLines")} />
      <Toggle id="dm-hit" label="Hit areas (resize handles)" checked={o.hitAreas} onChange={set("hitAreas")} />
      <Toggle id="dm-dim" label="Dim page" checked={o.dim} onChange={set("dim")} />
      <div className="flex flex-col gap-1.5 border-t pt-2">
        <div className="flex items-center justify-between">
          <span className="font-sans text-xs">Host width</span>
          <button type="button" onClick={() => patch({ width: null })} className={state.width ? "cursor-pointer text-muted-foreground hover:text-foreground" : "text-muted-foreground/50"}>
            {state.width ? "fill" : "filling"}
          </button>
        </div>
        <Range label="width" value={state.width ?? Math.round(innerWidth)} min={320} max={Math.max(1600, Math.round(innerWidth))} step={8} unit="px" onChange={(width) => patch({ width })} />
        <div className="flex flex-wrap gap-1">
          {WIDTHS.map((w) => (
            <button
              key={w.at}
              type="button"
              title={w.label}
              onClick={() => patch({ width: w.at })}
              className="cursor-pointer rounded-md border px-1.5 py-0.5 tabular-nums hover:bg-accent aria-pressed:bg-accent"
              aria-pressed={state.width === w.at}
            >
              {w.at}
            </button>
          ))}
        </div>
      </div>
    </Section>
  );
}
