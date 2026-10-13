"use client";

import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { BUILT_IN_COMMANDS, Kloq, KloqNav, KloqToolbar, type CalEvent } from "kloq";
import { INVITE_HOURS } from "./invite-frame";
import { ME } from "./invite-event";

/** Passed to kloq as its collapse breakpoint and used for the anchor, so the two cannot disagree. */
const NARROW = 640;
const TOOLBAR = 49;
const HEADERS = 69;
const MIN_HOUR = 56;
const TYPING_MS = 400;

/** No sample events to reset, no design mode, and a typed time can fall outside the five hours on show. */
const HIDDEN = new Set<string>(["reset", "design-mode", "quick-add", "quick-add:query"]);
const COMMANDS = BUILT_IN_COMMANDS.filter((id) => !HIDDEN.has(id));

type Box = { narrow: boolean; hour: number };
type Book = { others: CalEvent[]; past: CalEvent[][]; future: CalEvent[][] };

/** A copy of the invite is an ordinary event. */
const unlocked = (e: CalEvent): CalEvent => (e.readOnly ? { ...e, readOnly: false } : e);

/**
 * The invite on a real calendar. Three days around today when the box has room, today alone when it doesn't.
 * The invite is read-only and comes from the page; anything else a visitor adds is kept here, with its own undo.
 */
export function InviteCalendar({ now, invite, toolbar = true }: { now: Date; invite: CalEvent; toolbar?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [book, setBook] = useState<Book>({ others: [], past: [], future: [] });
  const changedAt = useRef(0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const { width, height } = el.getBoundingClientRect();
      const grid = height - HEADERS - (toolbar ? TOOLBAR : 0);
      const next = { narrow: width < NARROW, hour: Math.max(MIN_HOUR, Math.floor(grid / INVITE_HOURS.length)) };
      setBox((prev) => (prev && prev.narrow === next.narrow && prev.hour === next.hour ? prev : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [toolbar]);

  const narrow = box?.narrow;
  const anchor = useMemo(() => {
    const d = new Date(now);
    if (!narrow) d.setDate(d.getDate() - 1);
    return d;
  }, [now, narrow]);

  const events = useMemo(() => [invite, ...book.others], [invite, book.others]);

  const onEventsChange = (next: CalEvent[]) => {
    const others = next.filter((e) => e.id !== invite.id).map(unlocked);
    const at = performance.now();
    const typing = at - changedAt.current < TYPING_MS;
    changedAt.current = at;
    setBook((b) => ({ others, past: typing && b.past.length ? b.past : [...b.past, b.others], future: [] }));
  };
  const undo = () =>
    setBook((b) => (b.past.length ? { others: b.past[b.past.length - 1], past: b.past.slice(0, -1), future: [b.others, ...b.future] } : b));
  const redo = () =>
    setBook((b) => (b.future.length ? { others: b.future[0], past: [...b.past, b.others], future: b.future.slice(1) } : b));

  /* kloq skips a key the host has already handled: with nothing to undo, it has nothing to announce. */
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
    if ((e.target as HTMLElement).closest("input, textarea, [contenteditable=true]")) return;
    if ((e.shiftKey ? book.future : book.past).length === 0) e.preventDefault();
  };

  return (
    <div ref={ref} className="absolute inset-0" onKeyDown={onKeyDown}>
      {box && (
        <Kloq
          key={box.narrow ? "day" : "3"}
          events={events}
          onEventsChange={onEventsChange}
          onUndo={undo}
          onRedo={redo}
          currentUserEmail={ME}
          defaultView={box.narrow ? "day" : 3}
          defaultDate={anchor}
          responsive={{ breakpoint: NARROW }}
          dayStartHour={INVITE_HOURS[0]}
          dayEndHour={INVITE_HOURS[INVITE_HOURS.length - 1] + 1}
          hourHeight={box.hour}
          persistence={false}
          designMode={false}
          commandPalette={{ commands: COMMANDS }}
        >
          {toolbar && (
            <KloqToolbar>
              <KloqNav />
            </KloqToolbar>
          )}
        </Kloq>
      )}
    </div>
  );
}
