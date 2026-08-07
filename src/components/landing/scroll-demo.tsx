"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Kloq, type KloqView } from "kloq";
import { cn } from "@/lib/utils";
import { mockSeedEvents, registerMockAccounts } from "@/demo/mock-accounts";

const SCENES: { label: string; view: KloqView; timeZones: string[] }[] = [
  { label: "Your week, draggable", view: "week", timeZones: [] },
  { label: "Springs you can feel", view: "week", timeZones: [] },
  { label: "Every view, one keystroke", view: 3, timeZones: [] },
  { label: "Tokyo in the gutter", view: 3, timeZones: ["Asia/Tokyo"] },
];

const THRESHOLDS = [0.3, 0.55, 0.8];
const MIDPOINTS = [0.12, 0.42, 0.67, 0.92];

/* the scrubbed drag lives inside scene 1's stretch of scroll progress */
const GESTURE = { from: 0.33, to: 0.52 };

const POINTER: PointerEventInit = {
  bubbles: true,
  cancelable: true,
  pointerId: 7777,
  pointerType: "mouse",
  isPrimary: true,
  button: 0,
  buttons: 1,
};

interface DragSession {
  from: { x: number; y: number };
  delta: { x: number; y: number };
  /** progress where the grab happened — the block must not jump on pickup */
  q0: number;
  dir: 1 | -1;
}

/**
 * The hero demo as a pinned scroll tour: the frame sticks while scroll
 * progress walks the real <Kloq> through its scenes. Scroll only drives
 * props (view, gutter timezones) and one scrubbed gesture, so the calendar
 * stays fully interactive throughout. A view the visitor picks by hand wins
 * until the tour moves to the next scene.
 *
 * The drag scene is scrubbed, not played: synthesized pointer events track
 * scroll progress 1:1 through the real engine, so the block follows your
 * scroll, commits when you scroll past the scene, and drags back home when
 * you scroll up through it again.
 */
export function ScrollDemo() {
  const ref = useRef<HTMLElement>(null);
  const sceneRef = useRef(0);
  const dragRef = useRef<DragSession | null>(null);
  /** which side of the gesture the last completed drag ended on */
  const sideRef = useRef<"above" | "below">("above");
  const [scene, setScene] = useState(0);
  const [userView, setUserView] = useState<KloqView | null>(null);

  useEffect(() => registerMockAccounts(), []);
  const events = useMemo(() => mockSeedEvents(), []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;

    const move = (x: number, y: number) =>
      window.dispatchEvent(
        new PointerEvent("pointermove", { ...POINTER, clientX: x, clientY: y }),
      );
    const at = (d: DragSession, f: number) => ({
      x: d.from.x + d.dir * d.delta.x * f,
      y: d.from.y + d.dir * d.delta.y * f,
    });
    const fraction = (d: DragSession, q: number) =>
      Math.max(0, d.dir === 1 ? (q - d.q0) / (1 - d.q0) : (d.q0 - q) / d.q0);

    const grab = (q: number) => {
      if (document.body.hasAttribute("data-cal-grabbing")) return;
      const blocks = [...el.querySelectorAll<HTMLElement>("[data-cal-event]")];
      const target =
        blocks.find((b) => b.textContent?.includes("Deep work")) ?? blocks[0];
      if (!target) return;
      const r = target.getBoundingClientRect();
      const d: DragSession = {
        from: { x: r.left + r.width / 2, y: r.top + 14 },
        delta: { x: r.width + 8, y: 72 },
        q0: q,
        dir: sideRef.current === "above" ? 1 : -1,
      };
      dragRef.current = d;
      target.dispatchEvent(
        new PointerEvent("pointerdown", {
          ...POINTER,
          clientX: d.from.x,
          clientY: d.from.y,
        }),
      );
    };

    const release = (q: number) => {
      const d = dragRef.current;
      if (!d) return;
      dragRef.current = null;
      const f = Math.min(1, fraction(d, q));
      const p = at(d, f);
      /* a release with no travel must not read as a click — pointerup at the
         grab point would open the editor */
      const type = f < 0.02 ? "pointercancel" : "pointerup";
      window.dispatchEvent(
        new PointerEvent(type, {
          ...POINTER,
          buttons: 0,
          clientX: p.x,
          clientY: p.y,
        }),
      );
      sideRef.current = q >= GESTURE.to ? "below" : "above";
    };

    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const total = r.height - window.innerHeight;
      const p = total > 0 ? Math.min(1, Math.max(0, -r.top / total)) : 0;

      const next =
        p < THRESHOLDS[0] ? 0 : p < THRESHOLDS[1] ? 1 : p < THRESHOLDS[2] ? 2 : 3;
      if (next !== sceneRef.current) {
        sceneRef.current = next;
        setScene(next);
        setUserView(null); // a hand-picked view lasts until the tour moves on
      }

      const q = (p - GESTURE.from) / (GESTURE.to - GESTURE.from);
      const d = dragRef.current;
      if (!d) {
        if (q > 0 && q < 1) grab(q);
      } else if (q <= 0 || q >= 1) {
        release(q);
      } else {
        const pos = at(d, fraction(d, q));
        move(pos.x, pos.y);
      }
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(raf);
      if (dragRef.current) {
        dragRef.current = null;
        window.dispatchEvent(
          new PointerEvent("pointercancel", { ...POINTER, buttons: 0 }),
        );
      }
    };
  }, []);

  const goTo = (i: number) => {
    const el = ref.current;
    if (!el) return;
    const total = el.offsetHeight - window.innerHeight;
    window.scrollTo({
      top: el.offsetTop + MIDPOINTS[i] * total,
      behavior: "smooth",
    });
  };

  const current = SCENES[scene];

  return (
    <section ref={ref} className="relative h-[320vh]">
      <div className="sticky top-0 flex h-dvh flex-col items-center justify-center gap-4 px-6">
        <div className="flex flex-wrap items-center justify-center gap-2">
          {SCENES.map((s, i) => (
            <button
              key={s.label}
              type="button"
              onClick={() => goTo(i)}
              className={cn(
                "cursor-pointer rounded-full border px-3 py-1 text-sm transition-colors duration-300",
                i === scene
                  ? "border-foreground bg-foreground text-background"
                  : "bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="w-full max-w-6xl overflow-hidden rounded-2xl border bg-card shadow-lg">
          <div className="flex items-center gap-1.5 border-b bg-muted/40 px-4 py-2.5">
            <span className="size-2.5 rounded-full bg-red-400" />
            <span className="size-2.5 rounded-full bg-amber-400" />
            <span className="size-2.5 rounded-full bg-emerald-400" />
            <span className="mx-auto rounded-md border bg-background px-8 py-0.5 text-xs text-muted-foreground">
              kloq.dev
            </span>
            <span className="text-xs font-medium text-muted-foreground max-sm:hidden">
              100% live
            </span>
          </div>
          {/* the grid's own scrollport is wheel-inert here so the page keeps
              scrolling; the component still positions it programmatically */}
          <div className="h-[min(33rem,calc(100dvh-16rem))] [&_[data-craft=edge-scroll]]:overflow-y-hidden">
            <Kloq
              defaultEvents={events}
              persistence={false}
              designMode={false}
              view={userView ?? current.view}
              onViewChange={setUserView}
              timeZones={current.timeZones}
            >
              <Kloq.Toolbar />
            </Kloq>
          </div>
        </div>

        <p className="text-center text-sm text-muted-foreground">
          This is the real component, not a screenshot — drag an event around,
          or{" "}
          <Link
            href="/demo"
            className="font-medium text-foreground underline-offset-4 hover:underline"
          >
            open the full demo
          </Link>
          .
        </p>
      </div>
    </section>
  );
}
