"use client";

import {
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import {
  continuesAfter,
  continuesBefore,
  useKloqSettings,
  type EventBlockProps,
  type KloqComponents,
  type NowIndicatorProps,
} from "@kloq/kloq";
import { cn } from "@/lib/utils";

/** A look: the tokens it sits on, and the slot components it draws with. */
export interface Skin {
  /** also the theme id: the skin's token block in `skins.css` is `[data-kloq-theme="<id>"]` */
  id: string;
  label: string;
  scheme: "light" | "dark";
  /** a 24-hour clock, where the look calls for one */
  hour12?: boolean;
  components: Partial<KloqComponents>;
}

/** What every event block needs whatever it looks like: where it sits, and how it behaves under the pointer. */
export const BLOCK =
  "pointer-events-auto absolute z-10 cursor-grab touch-none select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/**
 * The engine contract, once. Spread `root` on the block's outer element and the drag engine, the
 * keyboard and screen readers all find what they look for; the skin only decides the pixels.
 */
export function useBlock({
  event,
  dayCount,
  dayNamesShort,
  layout,
  selected,
  tabIndex,
  registerNode,
  onPointerDown,
  onActivate,
}: EventBlockProps) {
  const g = useKloqSettings();
  const time = g.formatRange(event.startMin, event.endMin);
  const height = g.durationToPx(event.endMin - event.startMin);
  // an overlap cluster splits the day column into `layout.cols` slices
  const slice = 100 / dayCount / layout.cols;
  const left = (event.dayIndex * layout.cols + layout.col) * slice;

  return {
    time,
    title: event.title || "Untitled",
    selected,
    /** too short for a second line */
    compact: height < 46,
    /** a cross-midnight event draws one block per day; a cut edge is not the event's edge */
    cutTop: continuesBefore(event),
    cutBottom: continuesAfter(event),
    root: {
      "data-cal-event": event.id,
      ref: (node: HTMLDivElement | null) => registerNode(event.id, node),
      onPointerDown: (e: PointerEvent<HTMLDivElement>) => onPointerDown(e, event),
      // pointer gestures are the engine's; this is the keyboard and assistive tech
      onClick: (e: MouseEvent) => {
        if (e.detail === 0) onActivate?.(event);
      },
      onKeyDown: (e: KeyboardEvent) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        onActivate?.(event);
      },
      role: "button",
      "aria-pressed": selected,
      "aria-label": `${event.title || "Untitled"}, ${dayNamesShort[event.dayIndex]}, ${time}`,
      tabIndex: tabIndex ?? (selected ? 0 : -1),
      style: {
        top: g.minutesToPx(event.startMin),
        height: Math.max(height - 2, 14),
        left: `calc(${left}% + 1px)`,
        width: `calc(${slice}% - 4px)`,
        // the event's colour, from the skin's own five in `skins.css`; everything a block paints derives from it
        "--ink": `var(--skin-${event.color})`,
      } as CSSProperties,
    },
  };
}

/** The two zones the engine resizes from: a strip across each edge, taller under a finger. A cut edge gets none. */
export function Edges({ cutTop, cutBottom }: { cutTop: boolean; cutBottom: boolean }) {
  return (
    <>
      {cutTop ? null : (
        <div
          aria-hidden
          data-resize-edge="start"
          className="absolute inset-x-0 -top-1 h-2 cursor-ns-resize pointer-coarse:-top-3 pointer-coarse:h-6"
        />
      )}
      {cutBottom ? null : (
        <div
          aria-hidden
          data-resize-edge="end"
          className="absolute inset-x-0 -bottom-1 h-2 cursor-ns-resize pointer-coarse:-bottom-3 pointer-coarse:h-6"
        />
      )}
    </>
  );
}

/** The hours a gutter labels. */
export function hoursBetween(startHour: number, endHour: number) {
  return Array.from({ length: endHour - startHour }, (_, i) => startHour + i);
}

const everyHalfMinute = (notify: () => void) => {
  const id = setInterval(notify, 30_000);
  return () => clearInterval(id);
};
const minutesNow = () => {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
};
const notOnTheServer = () => null;

/** Minutes since midnight on the browser's clock; `null` until the page is live, so the server renders no line. */
export function useNowMinutes() {
  return useSyncExternalStore<number | null>(everyHalfMinute, minutesNow, notOnTheServer);
}

/** Where a now-line sits: across today's column, centred on the current minute. The skin draws the line itself. */
export function NowLine({ todayIndex, dayCount, className, children }: NowIndicatorProps & { className?: string; children: ReactNode }) {
  const g = useKloqSettings();
  const minutes = useNowMinutes();
  if (minutes === null || todayIndex < 0 || minutes < g.dayStartMin || minutes > g.dayEndMin) return null;
  const column = 100 / dayCount;
  return (
    <div
      className={cn("pointer-events-none absolute z-20 flex -translate-y-1/2 items-center", className)}
      // a whole pixel, so a line stays crisp
      style={{ top: Math.round(g.minutesToPx(minutes)), left: `${todayIndex * column}%`, width: `${column}%` }}
    >
      <span className="sr-only">Current time, {g.formatMinutes(minutes)}</span>
      {children}
    </div>
  );
}
