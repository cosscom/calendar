"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { craftBus, type CraftEvent } from "../lib/craft-bus";
import { prefersReducedMotion } from "../lib/springs";
import { cn } from "../lib/utils";
import { Section } from "./panel";
import { PIN_ORDER, PINS } from "./pins";

interface PlacedPin {
  id: string;
  num: number;
  x: number;
  y: number;
}

interface PinState {
  pins: PlacedPin[];
  active: string | null;
}

let state: PinState = { pins: [], active: null };
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
const pinStore = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  setPins(pins: PlacedPin[]) {
    state = { ...state, pins };
    notify();
  },
  setActive(active: string | null) {
    if (state.active === active) return;
    state = { ...state, active };
    notify();
  },
};

const anchorOf = (id: string) => document.querySelector<HTMLElement>(`[data-craft="${id}"]`);

function scanPins(): PlacedPin[] {
  const panel = document.querySelector<HTMLElement>("[data-dm-panel]")?.getBoundingClientRect();
  const placed: PlacedPin[] = [];
  for (const id of PIN_ORDER) {
    const el = anchorOf(id);
    if (!el) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;
    // only the part of the anchor that's actually on screen — the time grid
    // scrolls, and a pin for the hidden top of the canvas would float in the header
    const clip = el.closest<HTMLElement>("[data-cal-scroll]")?.getBoundingClientRect();
    const top = Math.max(rect.top, clip?.top ?? 0, 0);
    const bottom = Math.min(rect.bottom, clip?.bottom ?? innerHeight, innerHeight);
    const right = Math.min(rect.right, clip?.right ?? innerWidth, innerWidth);
    if (bottom - top < 8) continue;
    let x = Math.min(right - 4, innerWidth - 14);
    let y = Math.max(14, Math.min(top + 4, innerHeight - 14));
    if (panel && x > panel.left - 12 && x < panel.right + 12 && y > panel.top - 12 && y < panel.bottom + 12) {
      x = Math.max(14, panel.left - 12);
    }
    // stack pins that land on the same spot
    for (const p of placed) if (Math.abs(p.x - x) < 12 && Math.abs(p.y - y) < 12) y = p.y + 24;
    placed.push({ id, num: placed.length + 1, x, y });
  }
  return placed;
}

export function PinsLayer() {
  const { pins, active } = React.useSyncExternalStore(pinStore.subscribe, pinStore.get, pinStore.get);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const didAnimate = React.useRef(false);

  React.useEffect(() => {
    let raf = 0;
    let dragging = false;
    let settleTimer: ReturnType<typeof setTimeout> | undefined;
    const rescan = () => {
      if (dragging) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => pinStore.setPins(scanPins()));
    };
    rescan();
    const unsub = craftBus.subscribe((e: CraftEvent) => {
      if (e.type === "drag:start") {
        dragging = true;
        containerRef.current?.setAttribute("data-dragging", "true");
      } else if (e.type === "drag:end") {
        dragging = false;
        clearTimeout(settleTimer);
        settleTimer = setTimeout(() => {
          containerRef.current?.removeAttribute("data-dragging");
          rescan();
        }, 250);
      }
    });
    const mo = new MutationObserver(rescan);
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-craft", "style", "class"] });
    window.addEventListener("scroll", rescan, { capture: true, passive: true });
    window.addEventListener("resize", rescan, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(settleTimer);
      unsub();
      mo.disconnect();
      window.removeEventListener("scroll", rescan, { capture: true });
      window.removeEventListener("resize", rescan);
      pinStore.setActive(null);
    };
  }, []);

  React.useEffect(() => {
    if (didAnimate.current || pins.length === 0 || !containerRef.current) return;
    didAnimate.current = true;
    if (prefersReducedMotion()) return;
    containerRef.current.querySelectorAll<HTMLElement>("[data-dm-pin]").forEach((dot, i) => {
      dot.animate([{ opacity: 0, transform: "scale(0.4)" }, { opacity: 1, transform: "scale(1)" }], {
        duration: 240,
        delay: i * 60,
        easing: "cubic-bezier(0.2, 0.9, 0.3, 1.3)",
        fill: "backwards",
      });
    });
  }, [pins]);

  // outline the active pin's anchor
  React.useEffect(() => {
    if (!active) return;
    const el = anchorOf(active);
    if (!el) return;
    el.setAttribute("data-dm-anchor", "");
    return () => el.removeAttribute("data-dm-anchor");
  }, [active]);

  const activePin = pins.find((p) => p.id === active);
  const note = activePin ? PINS[activePin.id] : null;

  return (
    <div ref={containerRef} aria-hidden>
      {pins.map((pin) => (
        <div
          key={pin.id}
          className="dm-pin"
          data-dm-pin
          data-active={pin.id === active || undefined}
          style={{ left: pin.x, top: pin.y }}
          onMouseEnter={() => pinStore.setActive(pin.id)}
          onMouseLeave={() => pinStore.setActive(null)}
        >
          {pin.num}
        </div>
      ))}
      {activePin && note ? (
        <div
          className="dm-pin-card rounded-lg border bg-popover px-3.5 py-3 text-popover-foreground shadow-md"
          style={{
            left: Math.max(8, Math.min(activePin.x + 14, innerWidth - 288)),
            top: Math.max(8, Math.min(activePin.y + 14, innerHeight - 140)),
          }}
        >
          <div className="mb-1 font-sans text-[0.8125rem] font-semibold">
            <span className="mr-1.5 text-red-500">{activePin.num}</span>
            {note.title}
          </div>
          <div className="text-muted-foreground text-xs leading-relaxed">{note.note}</div>
        </div>
      ) : null}
    </div>
  );
}

export function TourSection() {
  const { pins, active } = React.useSyncExternalStore(pinStore.subscribe, pinStore.get, pinStore.get);
  const hidden = PIN_ORDER.length - pins.length;
  const step = (dir: 1 | -1) => {
    if (pins.length === 0) return;
    const i = pins.findIndex((p) => p.id === active);
    const next = pins[(i + dir + pins.length) % pins.length];
    pinStore.setActive(next.id);
    anchorOf(next.id)?.scrollIntoView({ block: "nearest", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  };
  return (
    <Section id="tour" title="Tour" summary={`${pins.length} pins`}>
      <div className="flex items-center justify-between">
        <span className="text-muted-foreground">{pins.length} on screen{hidden > 0 ? ` · ${hidden} in menus & panels` : ""}</span>
        <div className="flex gap-1">
          <button type="button" aria-label="Previous pin" onClick={() => step(-1)} className="flex size-6 cursor-pointer items-center justify-center rounded-md border hover:bg-accent">
            <ChevronLeft className="size-3.5" />
          </button>
          <button type="button" aria-label="Next pin" onClick={() => step(1)} className="flex size-6 cursor-pointer items-center justify-center rounded-md border hover:bg-accent">
            <ChevronRight className="size-3.5" />
          </button>
        </div>
      </div>
      <ol className="flex flex-col">
        {pins.map((pin) => (
          <li key={pin.id}>
            <button
              type="button"
              onMouseEnter={() => pinStore.setActive(pin.id)}
              onMouseLeave={() => pinStore.setActive(null)}
              onFocus={() => pinStore.setActive(pin.id)}
              onClick={() => {
                pinStore.setActive(pin.id);
                anchorOf(pin.id)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
              }}
              className={cn(
                "flex w-full cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-left font-sans text-xs hover:bg-accent",
                pin.id === active && "bg-accent",
              )}
            >
              <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-red-500 font-mono text-[10px] font-semibold text-white">{pin.num}</span>
              <span className="truncate">{PINS[pin.id].title}</span>
            </button>
          </li>
        ))}
      </ol>
    </Section>
  );
}
