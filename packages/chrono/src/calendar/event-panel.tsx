"use client";

/**
 * event-panel — the editor, anchored beside the selected event like a
 * popover, composed entirely from coss-ui pieces.
 *
 * Position is hand-managed (fixed wrapper + translate) because the panel
 * FOLLOWS its block per-frame during a drag — craftBus frames trigger
 * imperative re-anchoring; Base UI's positioner can't be driven that hot.
 *
 * - opens growing OUT of the block (transform-origin on the event-facing
 *   edge); re-selecting morphs the panel to the new anchor instead of
 *   replaying the entrance
 * - while its event is dragged/resized it tracks the block per frame at
 *   0.85 opacity with pointer-events off, and the time row live-updates
 */

import { AlignLeft, CalendarArrowDown, Clock, Trash2 } from "lucide-react";
import { useEffect, useLayoutEffect, useRef } from "react";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Input } from "../ui/input";
import { InputGroup, InputGroupAddon } from "../ui/input-group";
import { Kbd } from "../ui/kbd";
import { Separator } from "../ui/separator";
import { Textarea } from "../ui/textarea";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { craftBus } from "../lib/craft-bus";
import { downloadICS } from "../lib/ics";
import { useChronoStore } from "./store-context";
import {
  eventEndDay,
  formatRange,
  type CalEvent,
} from "../lib/calendar-types";
import { cn } from "../lib/utils";
import { EVENT_COLORS } from "./event-block";

// day labels come from the view descriptor (column space)
const PANEL_W = 320;
const GAP = 10;
const MARGIN = 8;
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";

interface Pos {
  x: number;
  y: number;
  /** which side of the block the panel sits on */
  side: "right" | "left";
}

function reduced(): boolean {
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export interface EventPanelProps {
  event: CalEvent;
  /** per-column labels from the view descriptor (event indices are columns) */
  dayNamesLong: string[];
  dayNamesShort: string[];
  /** true right after drag-create — focus + select the title */
  isNew: boolean;
  getAnchor: (id: string) => HTMLElement | null;
  onClose: () => void;
  /** real date per visible column — enables .ics export when provided */
  days?: Date[];
}

export function EventPanel({
  event,
  dayNamesLong,
  dayNamesShort,
  isNew,
  getAnchor,
  onClose,
  days,
}: EventPanelProps) {
  const calendarStore = useChronoStore();
  const spanLabel = (a: number, b: number) =>
    a === b ? (dayNamesShort[a] ?? "") : `${dayNamesShort[a] ?? ""} – ${dayNamesShort[b] ?? ""}`;
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const dayRef = useRef<HTMLSpanElement>(null);
  const posRef = useRef<Pos>({ x: 0, y: 0, side: "right" });
  const mountedRef = useRef(false);
  const eventId = event.id;

  // -- positioning ---------------------------------------------------------

  const computePos = (anchor: DOMRect): Pos => {
    const wrap = wrapRef.current;
    const h = wrap?.offsetHeight ?? 200;
    let side: Pos["side"] = "right";
    let x = anchor.right + GAP;
    if (x + PANEL_W > window.innerWidth - MARGIN) {
      side = "left";
      x = anchor.left - GAP - PANEL_W;
      if (x < MARGIN) x = MARGIN; // extreme narrow: best effort
    }
    const y = Math.min(
      Math.max(anchor.top, MARGIN),
      Math.max(MARGIN, window.innerHeight - h - MARGIN),
    );
    return { x, y, side };
  };

  const applyPos = (p: Pos) => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    posRef.current = p;
    wrap.style.transform = `translate(${p.x}px, ${p.y}px)`;
    wrap.dataset.side = p.side;
  };

  const reanchor = (animate: boolean) => {
    const anchor = getAnchor(eventId);
    const wrap = wrapRef.current;
    if (!anchor || !wrap) return;
    const prev = posRef.current;
    const next = computePos(anchor.getBoundingClientRect());
    if (animate && !reduced()) {
      wrap.animate(
        [
          { transform: `translate(${prev.x}px, ${prev.y}px)` },
          { transform: `translate(${next.x}px, ${next.y}px)` },
        ],
        { duration: 200, easing: EASE },
      );
    }
    applyPos(next);
  };

  // Open / re-select: entrance on first mount, morph on anchor change.
  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    const anchor = getAnchor(eventId);
    if (!wrap || !anchor) return;

    if (!mountedRef.current) {
      mountedRef.current = true;
      const p = computePos(anchor.getBoundingClientRect());
      applyPos(p);
      // grow out of the event: origin on the event-facing edge
      const card = wrap.querySelector<HTMLElement>("[data-slot=card]");
      if (card) {
        card.style.transformOrigin = p.side === "right" ? "left top" : "right top";
        card.animate(
          reduced()
            ? [{ opacity: 0 }, { opacity: 1 }]
            : [
                {
                  opacity: 0,
                  transform: `scale(0.92) translateX(${p.side === "right" ? -8 : 8}px)`,
                },
                { opacity: 1, transform: "none" },
              ],
          { duration: reduced() ? 120 : 240, easing: EASE },
        );
      }
    } else {
      // different event while open — travel, don't replay the entrance
      reanchor(true);
      const card = wrap.querySelector<HTMLElement>("[data-slot=card]");
      card?.animate([{ opacity: 0.5 }, { opacity: 1 }], {
        duration: 160,
        easing: "ease-out",
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

  // Track the block through calendar scroll / window resize.
  useEffect(() => {
    const onShift = () => reanchor(false);
    window.addEventListener("scroll", onShift, { capture: true, passive: true });
    window.addEventListener("resize", onShift, { passive: true });
    return () => {
      window.removeEventListener("scroll", onShift, { capture: true });
      window.removeEventListener("resize", onShift);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

  // -- live drag binding ---------------------------------------------------

  useEffect(() => {
    let settleRaf = 0;
    const wrap = wrapRef.current;

    const follow = () => reanchor(false);

    const unsub = craftBus.subscribe((e) => {
      if (e.type === "design-mode") return;
      if (e.frame.id !== eventId) return;

      if (e.type === "drag:start" || e.type === "drag:frame") {
        if (wrap && !wrap.dataset.following) {
          wrap.dataset.following = "";
          wrap.style.pointerEvents = "none";
          wrap.style.opacity = "0.85";
        }
        // the block's rect already reflects its transform — just re-anchor
        follow();
        if (e.frame.endDayIndex !== undefined) {
          // all-day lane drag — a day span, not a time range
          if (dayRef.current)
            dayRef.current.textContent = spanLabel(
              e.frame.dayIndex,
              e.frame.endDayIndex,
            );
          if (timeRef.current) timeRef.current.textContent = "All day";
        } else {
          if (timeRef.current)
            timeRef.current.textContent = formatRange(e.frame.startMin, e.frame.endMin);
          if (dayRef.current)
            dayRef.current.textContent = dayNamesLong[e.frame.dayIndex] ?? "";
        }
        return;
      }

      // drag:end — ride along with the settle spring, then let go
      const start = performance.now();
      const settle = () => {
        follow();
        if (performance.now() - start < 320) {
          settleRaf = requestAnimationFrame(settle);
        } else if (wrap) {
          delete wrap.dataset.following;
          wrap.style.pointerEvents = "";
          wrap.style.opacity = "";
          follow();
        }
      };
      settleRaf = requestAnimationFrame(settle);
    });
    return () => {
      cancelAnimationFrame(settleRaf);
      unsub();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

  // -- focus + keys --------------------------------------------------------

  useEffect(() => {
    if (!isNew) return;
    const t = requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => cancelAnimationFrame(t);
  }, [isNew, eventId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // ⌘⇧E exports the selected event as .ics (when the view's dates are known).
  // `event` is already projected to column space — the same space as `days`.
  const eventRef = useRef(event);
  eventRef.current = event;
  useEffect(() => {
    if (!days) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "KeyE" && e.shiftKey && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        downloadICS(eventRef.current, { days });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [days]);

  // -- render --------------------------------------------------------------

  const c = EVENT_COLORS[event.color];

  return (
    <div
      ref={wrapRef}
      data-event-panel
      className="fixed left-0 top-0 z-40 w-80 will-change-transform"
      onKeyDown={(e) => {
        // ⌘↵ (ctrl on non-mac) saves from anywhere in the panel; plain Enter
        // is left alone (newlines in the textarea, no accidental commits)
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          onClose();
        }
      }}
    >
      <Card className="gap-0 overflow-hidden p-0 shadow-lg/10">
        {/* title + description */}
        <div className="flex flex-col gap-2 p-3 pb-2.5">
          <InputGroup>
            <InputGroupAddon>
              <span
                aria-hidden
                className="size-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: c.solid }}
              />
            </InputGroupAddon>
            <Input
              ref={inputRef}
              value={event.title}
              placeholder="New event"
              aria-label="Event title"
              className="font-medium"
              onChange={(e) => calendarStore.update(eventId, { title: e.target.value })}
            />
          </InputGroup>
          <InputGroup>
            <InputGroupAddon className="self-start pt-2.5">
              <AlignLeft aria-hidden />
            </InputGroupAddon>
            <Textarea
              unstyled
              rows={2}
              value={event.description ?? ""}
              placeholder="Add description"
              aria-label="Event description"
              className="text-sm"
              onChange={(e) =>
                calendarStore.update(eventId, { description: e.target.value })
              }
            />
          </InputGroup>
        </div>

        <Separator />

        {/* time (live-bound) + colors */}
        <div className="flex items-center justify-between px-3 py-2.5">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
            <Clock aria-hidden className="size-3.5" />
            {event.allDay ? (
              <>
                <span ref={dayRef}>
                  {spanLabel(event.dayIndex, eventEndDay(event))}
                </span>
                <span ref={timeRef}>All day</span>
              </>
            ) : (
              <>
                <span ref={dayRef}>{dayNamesLong[event.dayIndex] ?? ""}</span>
                <span ref={timeRef}>{formatRange(event.startMin, event.endMin)}</span>
              </>
            )}
          </div>
          <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Event color">
            {(Object.keys(EVENT_COLORS) as CalEvent["color"][]).map((key) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={event.color === key}
                aria-label={key}
                data-color-swatch={key}
                onClick={() => calendarStore.update(eventId, { color: key })}
                className={cn(
                  "size-3.5 rounded-full transition-[transform,box-shadow] duration-150 hover:scale-110",
                  event.color === key && "ring-2 ring-ring/40 ring-offset-2 ring-offset-card",
                )}
                style={{ backgroundColor: EVENT_COLORS[key].solid }}
              />
            ))}
          </div>
        </div>

        <Separator />

        {/* footer */}
        <div className="flex items-center justify-between px-3 py-2.5">
          <div className="flex items-center gap-2">
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label="Delete event"
                    className="text-muted-foreground hover:text-destructive-foreground"
                    onClick={() => {
                      calendarStore.remove(eventId);
                      onClose();
                    }}
                  >
                    <Trash2 />
                  </Button>
                }
              />
              <TooltipPopup>Delete event</TooltipPopup>
            </Tooltip>
            {days ? (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Export .ics"
                      className="text-muted-foreground"
                      onClick={() => downloadICS(event, { days })}
                    >
                      <CalendarArrowDown />
                    </Button>
                  }
                />
                <TooltipPopup>Export .ics — ⌘⇧E</TooltipPopup>
              </Tooltip>
            ) : null}
            <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
              <Kbd>esc</Kbd>
              close
            </span>
          </div>
          <Button size="xs" onClick={onClose}>
            {isNew ? "Create event" : "Done"}
            <Kbd className="bg-primary-foreground/16 text-primary-foreground">⌘↵</Kbd>
          </Button>
        </div>
      </Card>
    </div>
  );
}
