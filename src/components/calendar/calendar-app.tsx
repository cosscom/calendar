"use client";

import { RotateCcw } from "lucide-react";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DesignModeHint,
  DesignModeOverlay,
  DesignModeProvider,
} from "@/components/design-mode";
import { calendarStore, newEventId, useCalendarEvents } from "@/lib/calendar-store";
import { HOUR_HEIGHT } from "@/lib/calendar-types";
import { AllDayLane } from "./all-day-lane";
import { EventPanel } from "./event-panel";
import { useDragEngine } from "./use-drag-engine";
import { WeekGrid } from "./week-grid";

const DAY_COUNT = 7;
const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function getMonday(d: Date): Date {
  const out = new Date(d);
  out.setHours(0, 0, 0, 0);
  out.setDate(out.getDate() - ((out.getDay() + 6) % 7));
  return out;
}

export function CalendarApp() {
  const events = useCalendarEvents();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** id of the event created by the most recent drag-create — the panel
      autofocuses its title only for this one */
  const [newId, setNewId] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const draftRef = useRef<HTMLDivElement>(null);
  const laneRef = useRef<HTMLDivElement>(null);
  const laneDraftRef = useRef<HTMLDivElement>(null);
  const registry = useRef(new Map<string, HTMLElement>()).current;

  const registerNode = useCallback(
    (id: string, node: HTMLElement | null) => {
      if (node) registry.set(id, node);
      else registry.delete(id);
    },
    [registry],
  );

  const { onCanvasPointerDown, onEventPointerDown, onLanePointerDown } = useDragEngine({
    scrollRef,
    canvasRef,
    draftRef,
    laneRef,
    laneDraftRef,
    openEditor: (id) => {
      // selecting a different event ends the "just created" affordance
      setNewId((cur) => (cur === id ? cur : null));
      setSelectedId(id);
    },
    onCanvasClick: () => {
      setNewId(null);
      setSelectedId(null);
    },
    commitCreate: (draft) => {
      const id = newEventId();
      calendarStore.add({ id, title: "", color: "blue", ...draft });
      setNewId(id);
      return id;
    },
    commitMove: (id, patch) => {
      const ev = calendarStore.get(id);
      if (!ev) return;
      calendarStore.update(id, {
        ...patch,
        endMin: patch.startMin + (ev.endMin - ev.startMin),
      });
    },
    commitResize: (id, patch) => {
      calendarStore.update(id, patch);
    },
    commitSpan: (id, patch) => {
      calendarStore.update(id, patch);
    },
  });

  // First paint must be flawless: swap in persisted events and set the scroll
  // position BEFORE the browser paints, then stagger the blocks in (once).
  useLayoutEffect(() => {
    calendarStore.hydrate();
    const scroll = scrollRef.current;
    if (scroll) scroll.scrollTop = HOUR_HEIGHT * 7.5;

    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const blocks = [
      ...(laneRef.current?.querySelectorAll<HTMLElement>("[data-cal-event]") ?? []),
      ...(canvasRef.current?.querySelectorAll<HTMLElement>("[data-cal-event]") ?? []),
    ];
    blocks.forEach((el, i) => {
      el.animate(
        [
          { opacity: 0, transform: "translateY(6px)" },
          { opacity: 1, transform: "none" },
        ],
        {
          duration: 260,
          delay: i * 20,
          easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
          fill: "backwards",
        },
      );
    });
  }, []);

  const monday = getMonday(new Date());
  const todayIndex = (new Date().getDay() + 6) % 7;
  const selectedEvent = selectedId
    ? (events.find((e) => e.id === selectedId) ?? null)
    : null;

  return (
    <DesignModeProvider>
    <div className="flex h-dvh flex-col overflow-hidden">
      {/* app bar */}
      <header className="flex items-center justify-between border-b px-4 py-2.5">
        <div className="flex items-baseline gap-3">
          <h1 className="font-heading text-sm font-semibold tracking-tight">Chrono</h1>
          <span className="text-sm text-muted-foreground" suppressHydrationWarning>
            {monday.toLocaleDateString("en-US", { month: "long", year: "numeric" })}
          </span>
        </div>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="xs"
                className="text-muted-foreground"
                onClick={() => {
                  setSelectedId(null);
                  calendarStore.reset();
                }}
              >
                <RotateCcw />
                Reset
              </Button>
            }
          />
          <TooltipPopup>Restore sample events</TooltipPopup>
        </Tooltip>
      </header>

      {/* day headers */}
      <div className="grid shrink-0 border-b pl-14" style={{ gridTemplateColumns: `repeat(${DAY_COUNT}, 1fr)` }}>
        {DAY_NAMES.map((name, i) => {
          const date = new Date(monday);
          date.setDate(monday.getDate() + i);
          const isToday = i === todayIndex;
          return (
            <div
              key={name}
              className="flex items-center gap-1.5 border-l border-border/70 px-2.5 py-2 text-xs first:border-l-0"
            >
              <span className={isToday ? "font-medium text-foreground" : "text-muted-foreground"}>
                {name}
              </span>
              <span
                suppressHydrationWarning
                className={
                  isToday
                    ? "flex size-5 items-center justify-center rounded-full bg-primary font-medium text-primary-foreground tabular-nums"
                    : "text-muted-foreground/70 tabular-nums"
                }
              >
                {date.getDate()}
              </span>
            </div>
          );
        })}
      </div>

      <AllDayLane
        events={events}
        laneRef={laneRef}
        laneDraftRef={laneDraftRef}
        selectedId={selectedId}
        registerNode={registerNode}
        onLanePointerDown={onLanePointerDown}
        onEventPointerDown={onEventPointerDown}
      />

      <div
        ref={scrollRef}
        data-craft="edge-scroll"
        className="min-h-0 flex-1 overflow-y-auto overscroll-none"
      >
        <WeekGrid
          events={events}
          todayIndex={todayIndex}
          canvasRef={canvasRef}
          draftRef={draftRef}
          registerNode={registerNode}
          onCanvasPointerDown={onCanvasPointerDown}
          onEventPointerDown={onEventPointerDown}
          selectedId={selectedId}
        />
      </div>

      {selectedEvent ? (
        <EventPanel
          event={selectedEvent}
          isNew={selectedEvent.id === newId}
          getAnchor={(id) => registry.get(id) ?? null}
          onClose={() => {
            setNewId(null);
            setSelectedId(null);
          }}
        />
      ) : null}

      <DesignModeOverlay />
      <DesignModeHint />
    </div>
    </DesignModeProvider>
  );
}
