"use client";

/**
 * event-panel — the event editor, anchored beside the selected block.
 * Position is hand-managed (fixed + translate) so it can follow a drag per frame.
 */

import {
  AlignLeft,
  Asterisk,
  Bell,
  CalendarArrowDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Lock,
  MapPin,
  Repeat,
  TriangleAlert,
  Trash2,
  UserPlus,
  Users,
  Video,
  X,
} from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type Ref,
} from "react";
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
import { parseQuickAdd } from "../lib/quick-add";
import { useKloqStore } from "./store-context";
import { useKloqSettings } from "./settings-context";
import {
  addAttendees,
  attendeeLabel,
  attendeeStatus,
  avatarHue,
  cycleStatus,
  findAttendee,
  initialsFor,
  isJoinableUrl,
  isOrganizer,
  removeAttendee,
  RSVP_CHOICES,
  setAttendeeStatus,
  shortUrl,
  STATUS_LABEL,
  summaryLabel,
  toggleAttendeeOptional,
} from "../lib/attendees";
import { conflictsFor, describeConflicts } from "../lib/conflicts";
import { eventWindow, mayOverlapWindow } from "../lib/event-window";
import { describeRRule } from "../lib/rrule";
import {
  applyPlan,
  deleteOccurrence,
  editOccurrence,
  exdatesOf,
  nextOccurrence,
  occurrenceKey,
  previousOccurrence,
  type Occurrence,
  type RecurrenceScope,
} from "../lib/recurrence";
import type { PlacedOccurrence } from "../lib/projection";
import {
  RecurrenceScopeDialog,
  type RecurrenceScopeAction,
} from "./recurrence-scope-dialog";
import { RRuleBuilder } from "./rrule-builder";
import { useRovingRadioGroup } from "./use-roving-radiogroup";
import { ReminderField } from "./reminder-field";
import { CalendarField } from "./calendar-field";
import { useCalendarSources } from "../lib/calendar-sources";
import {
  isBusy,
  minutesOfDate,
  parseInstant,
  wallMinutesBetween,
  type Attendee,
  type AttendeeStatus,
  type EventColor,
} from "../lib/calendar-types";
import { cn } from "../lib/utils";
import { EVENT_COLORS } from "../lib/event-palette";
import { announceCalendar, announceColor, announceDeleted } from "../lib/announce";
import { useAnnounce } from "./live-region";
import { prefersReducedMotion } from "../lib/springs";
import { MS_PER_MINUTE } from "../lib/date-math";
import { useLatest } from "../lib/use-latest";
import { eventTitle } from "../lib/event-text";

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

// surfaces above the panel that answer Escape first
const OVERLAY_SELECTOR =
  '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-popup]';

// field chrome only appears on hover/focus
const GHOST_FIELD = cn(
  "border-transparent bg-transparent shadow-none before:hidden dark:bg-transparent",
  "transition-[background-color,border-color] duration-150",
  "hover:border-input hover:bg-background dark:hover:bg-input/32",
  "has-[input:focus-visible,textarea:focus-visible]:border-input",
  "has-[input:focus-visible,textarea:focus-visible]:bg-background",
  "dark:has-[input:focus-visible,textarea:focus-visible]:bg-input/32",
);

/** Compact duration: 30min, 1h, 1h 30min. */
function formatDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (h === 0) return `${rest}min`;
  return rest === 0 ? `${h}h` : `${h}h ${rest}min`;
}

/* ── secondary fields ─────────────────────────────────────────────────
   Location / meeting URL / guests stay collapsed until they carry a value
   or the user asks for them — the panel is 320px wide and anchored beside
   a block, so a permanent five-row form would push it off-screen.
   ──────────────────────────────────────────────────────────────────── */

type Field = "rrule" | "reminders" | "location" | "meetingUrl" | "attendees";

interface Disclosure {
  id: string;
  fields: Partial<Record<Field, boolean>>;
  draft: string;
  invalid: boolean;
}

const freshDisclosure = (id: string): Disclosure => ({
  id,
  fields: {},
  draft: "",
  invalid: false,
});

const ADDABLE: readonly [Field, typeof MapPin, string][] = [
  ["rrule", Repeat, "Add recurrence"],
  ["reminders", Bell, "Add reminder"],
  ["location", MapPin, "Add location"],
  ["meetingUrl", Video, "Add video call"],
  ["attendees", UserPlus, "Add guests"],
];

function revealRow(el: HTMLElement | null) {
  if (!el || prefersReducedMotion() || el.dataset.revealed !== undefined) return;
  el.dataset.revealed = "";
  el.animate(
    [
      { opacity: 0, transform: "translateY(-4px)" },
      { opacity: 1, transform: "none" },
    ],
    { duration: 180, easing: EASE },
  );
}

const COLOR_KEYS = Object.keys(EVENT_COLORS) as EventColor[];
const BUSY_KEYS = ["busy", "free"] as const;

const STATUS_RING: Record<AttendeeStatus, string> = {
  accepted: "bg-emerald-500",
  declined: "bg-rose-500",
  tentative: "bg-amber-500",
  pending: "bg-muted-foreground/40",
};

function AttendeeChip({
  attendee,
  readOnly,
  organizer,
  you,
  onRemove,
  onCycle,
  onToggleOptional,
}: {
  attendee: Attendee;
  readOnly: boolean;
  /** RFC 5545 ORGANIZER */
  organizer: boolean;
  you: boolean;
  onRemove: () => void;
  onCycle: () => void;
  onToggleOptional: () => void;
}) {
  const hue = avatarHue(attendee.email);
  const status = attendeeStatus(attendee);
  const label = attendeeLabel(attendee);
  return (
    <li
      className="group/att flex items-center gap-2 rounded-md py-0.5 pr-0.5 pl-px transition-colors hover:bg-accent/60"
      title={attendee.name ? `${attendee.name} — ${attendee.email}` : attendee.email}
    >
      <span className="relative shrink-0">
        <span
          aria-hidden
          className={cn(
            "grid size-6 place-items-center rounded-full text-[10px] font-medium tabular-nums",
            status === "declined" && "opacity-56",
          )}
          style={{
            backgroundColor: `color-mix(in oklab, hsl(${hue} 68% 50%) 18%, transparent)`,
            color: `color-mix(in oklab, hsl(${hue} 68% 46%) 72%, var(--foreground))`,
          }}
        >
          {initialsFor(attendee)}
        </span>
        <span
          aria-hidden
          className={cn(
            "absolute -right-px -bottom-px size-2 rounded-full ring-2 ring-card",
            STATUS_RING[status],
          )}
        />
      </span>

      <span className="min-w-0 flex-1 leading-tight">
        <span
          className={cn(
            "block truncate text-xs text-foreground",
            status === "declined" && "line-through opacity-64",
          )}
        >
          {label}
          {you ? (
            <span className="ml-1 text-[10px] text-muted-foreground">you</span>
          ) : null}
        </span>
        <span className="block truncate text-[10px] text-muted-foreground">
          {STATUS_LABEL[status]}
          {organizer ? " · Organiser" : ""}
          {attendee.optional ? " · Optional" : ""}
        </span>
      </span>

      {readOnly ? null : (
        <span className="flex items-center opacity-0 transition-opacity group-hover/att:opacity-100 focus-within:opacity-100">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={
              attendee.optional
                ? `Mark ${label} as required`
                : `Mark ${label} as optional`
            }
            aria-pressed={attendee.optional === true}
            className={cn(
              "text-muted-foreground",
              attendee.optional && "text-foreground",
            )}
            onClick={onToggleOptional}
          >
            <Asterisk />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Set RSVP for ${label} — currently ${STATUS_LABEL[status]}`}
            className="text-muted-foreground"
            onClick={onCycle}
          >
            <span
              aria-hidden
              className={cn("size-2.5 rounded-full", STATUS_RING[status])}
            />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Remove ${label}`}
            className="text-muted-foreground hover:text-destructive-foreground"
            onClick={onRemove}
          >
            <X />
          </Button>
        </span>
      )}
    </li>
  );
}

function PropertyRow({
  label,
  rowRef,
  children,
}: {
  label: string;
  rowRef?: Ref<HTMLDivElement>;
  children: ReactNode;
}) {
  return (
    <div ref={rowRef} className="flex items-start gap-1">
      <span className="w-16 shrink-0 pt-[5px] ps-2.5 text-[11px] leading-4 text-muted-foreground">
        {label}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

const SHORT_LABEL: Record<Field, string> = {
  rrule: "Repeat",
  reminders: "Remind",
  location: "Place",
  meetingUrl: "Meet",
  attendees: "Guests",
};

function ReadOnlyRow({
  icon,
  children,
}: {
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-2 px-0.5 text-sm text-foreground">
      <span aria-hidden className="mt-0.5 shrink-0 text-muted-foreground [&_svg]:size-4">
        {icon}
      </span>
      <span className="min-w-0 flex-1 break-words">{children}</span>
    </div>
  );
}

export interface EventPanelProps {
  /** The selected placement; `event.id` is the placement key, `event.source.id` the store id. */
  event: PlacedOccurrence;
  /** per-column labels from the view descriptor */
  dayNamesLong: string[];
  dayNamesShort: string[];
  /** true right after drag-create; focuses the title */
  isNew: boolean;
  /** The viewer's address; enables the RSVP control and attendee-aware conflicts. */
  currentUserEmail?: string;
  getAnchor: (id: string) => HTMLElement | null;
  onClose: () => void;
  /** Escape handler; the host discards an `isNew` event. Falls back to `onClose`. */
  onCancel?: () => void;
  /** Promote to / demote from the all-day lane. Omit and the control doesn't render. */
  onToggleAllDay?: (allDay: boolean) => void;
  /** Select another placement (`id` is a placement id). Omit and the stepper doesn't render. */
  onSelectOccurrence?: (id: string, date: Date) => void;
  /** Commit a time range in minutes from the event's own start day; `endMin` > 1440 is next day. */
  onEditTime?: (startMin: number, endMin: number) => void;
}

export function EventPanel({
  event,
  dayNamesLong,
  dayNamesShort,
  isNew,
  currentUserEmail,
  getAnchor,
  onClose,
  onCancel,
  onToggleAllDay,
  onSelectOccurrence,
  onEditTime,
}: EventPanelProps) {
  const calendarStore = useKloqStore();
  const announce = useAnnounce();
  const g = useKloqSettings();
  const spanLabel = (a: number, b: number) =>
    a === b ? (dayNamesShort[a] ?? "") : `${dayNamesShort[a] ?? ""} – ${dayNamesShort[b] ?? ""}`;
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const dayRef = useRef<HTMLSpanElement>(null);
  const durRef = useRef<HTMLSpanElement>(null);
  const posRef = useRef<Pos>({ x: 0, y: 0, side: "right" });
  const mountedRef = useRef(false);
  // eventId is the placement id (anchoring, drag frames); storeId is what calendarStore is keyed by
  const eventId = event.id;
  const storeId = event.source.id;

  /* ── the split placement's real time ──────────────────────────────
     A cross-midnight event is placed once per day it touches, so this
     placement's `startMin`/`endMin` are one DAY of it — 11 PM to midnight —
     and reading the panel's time row off them would tell you the meeting is
     an hour long when it is two and a half. The occurrence's own instants are
     the truth; `formatMinutes` already reduces an hour past 24 (`% 24`), so
     an end of 25:30 prints as 1:30 AM without any special case.

     Only for a real split: an unsplit placement takes the numbers it always
     took, so nothing about today's panel changes. */
  const split = event.segment.n > 1;
  const spanStartMin = split
    ? minutesOfDate(new Date(parseInstant(event.start)))
    : event.startMin;
  const spanEndMin = split
    ? spanStartMin + wallMinutesBetween(event.start, event.end)
    : event.endMin;
  // negative when only the tail is in view; the day name is then left out
  const spanDayIndex = event.dayIndex - event.segment.i;

  const readOnly = event.readOnly === true;

  /* ── inline time editing ──────────────────────────────────────────
     The row's spans are live-bound (the engine rewrites them per frame
     during a drag), so editing is a mode: click the time and it becomes an
     input, parsed with the quick-add grammar — `11pm-5am`, `23:00-05:00`,
     `9 to 10:30` — where an inverted range of plausible length ends the
     NEXT day. A lone time keeps the event's duration. Committed through
     `onEditTime` in the event's own day-minutes, so `1380 → 1740` is how
     "11pm to 5am tomorrow" travels. */
  const [timeEditing, setTimeEditing] = useState(false);
  const [timeDraft, setTimeDraft] = useState("");
  const [timeInvalid, setTimeInvalid] = useState(false);
  const timeInputRef = useRef<HTMLInputElement>(null);
  const canEditTime = Boolean(onEditTime) && !readOnly && !event.allDay;
  const beginTimeEdit = () => {
    if (!canEditTime) return;
    setTimeDraft(g.formatRange(spanStartMin, spanEndMin));
    setTimeInvalid(false);
    setTimeEditing(true);
    requestAnimationFrame(() => timeInputRef.current?.select());
  };
  const commitTimeEdit = () => {
    const r = parseQuickAdd(timeDraft, g.displayNow());
    const heardATime =
      r.start !== null &&
      !r.allDay &&
      r.tokens.some((t) => t.kind === "time");
    if (!heardATime) {
      setTimeInvalid(true);
      return;
    }
    const startMin = r.start!.getHours() * 60 + r.start!.getMinutes();
    const duration = r.end
      ? Math.round((r.end.getTime() - r.start!.getTime()) / MS_PER_MINUTE)
      : spanEndMin - spanStartMin;
    if (duration <= 0) {
      setTimeInvalid(true);
      return;
    }
    onEditTime!(startMin, startMin + duration);
    setTimeEditing(false);
  };
  const attendees = event.attendees ?? [];
  const locationRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);
  const guestRef = useRef<HTMLInputElement>(null);
  const repeatRef = useRef<HTMLButtonElement>(null);

  const rrule = event.source.rrule;
  const anchorMs = parseInstant(event.source.start);
  const anchorDate = new Date(Number.isNaN(anchorMs) ? Date.now() : anchorMs);

  /* ── recurrence: which instance is this, and what can we do to it ──
     `occurrence` is present iff the placement came out of an expansion, which
     is exactly when the "this / following / all" question has an answer worth
     asking for. Neighbours are computed for the ‹ › stepper — bounded walks,
     memoised on the rule and this occurrence's start, never per keystroke. */
  const occurrence: Occurrence | undefined = event.occurrence;
  const master = event.source;
  const series = Boolean(rrule) && occurrence !== undefined;
  const stepper = series && Boolean(onSelectOccurrence);
  const neighbours = useMemo(
    () =>
      occurrence
        ? {
            prev: previousOccurrence(master, occurrence.start),
            next: nextOccurrence(master, occurrence.start),
          }
        : { prev: null, next: null },
    // keyed on the fields the walk reads, not the master's identity (changes per keystroke)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [master.id, master.rrule, master.start, exdatesOf(master).join(","), occurrence?.start],
  );

  const stepTo = (target: Occurrence | null) => {
    if (!target || !onSelectOccurrence) return;
    const ms = parseInstant(target.start);
    onSelectOccurrence(
      occurrenceKey(storeId, target.start),
      new Date(Number.isNaN(ms) ? Date.now() : ms),
    );
  };

  // "this"/"following" detach or split with an empty patch, then select the result
  const [scopeAsk, setScopeAsk] = useState<RecurrenceScopeAction | null>(null);

  const runScope = (scope: RecurrenceScope) => {
    if (!occurrence) return;
    if (scopeAsk === "delete") {
      applyPlan(calendarStore, deleteOccurrence(master, occurrence, scope));
      announce(announceDeleted([event]));
      onClose();
      return;
    }
    const plan = editOccurrence(master, occurrence, {}, scope);
    applyPlan(calendarStore, plan);
    if (plan.selectId) {
      const ms = parseInstant(occurrence.start);
      onSelectOccurrence?.(
        plan.selectId,
        new Date(Number.isNaN(ms) ? Date.now() : ms),
      );
    }
  };

  const requestDelete = () => {
    if (series) {
      setScopeAsk("delete");
      return;
    }
    calendarStore.remove(storeId);
    announce(announceDeleted([event]));
    onClose();
  };

  const reminders = event.source.reminders;
  const reminderRef = useRef<HTMLButtonElement>(null);
  const calendarRef = useRef<HTMLButtonElement>(null);

  const me = findAttendee(attendees, currentUserEmail);

  // conflicts need the whole store, not the on-screen projection
  const allEvents = useSyncExternalStore(
    calendarStore.subscribe,
    calendarStore.getSnapshot,
    calendarStore.getServerSnapshot,
  );
  /**
   * Attendee-aware on purpose: two meetings at 3pm that share nobody aren't a
   * double-booking. `viewer` lets a solo block of yours collide with a
   * meeting you're invited to. See `lib/conflicts.ts`.
   */
  /* A conflict has to overlap in time, so only the days this event touches
     can hold one — the same string-compare window the projection uses, which
     keeps a 50k store from being parsed on every open. */
  const nearby = useMemo(() => {
    const startMs = parseInstant(event.source.start);
    const endMs = parseInstant(event.source.end);
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) return allEvents;
    const w = eventWindow(new Date(startMs), new Date(endMs));
    return allEvents.filter((e) => mayOverlapWindow(e, w));
  }, [event.source, allEvents]);
  const conflicts = useMemo(
    () =>
      conflictsFor(event.source, nearby, {
        requireSharedAttendee: true,
        viewer: currentUserEmail,
      }),
    [event.source, nearby, currentUserEmail],
  );

  // per-event state keyed by id, so switching events needs no reset effect
  const [disc, setDisc] = useState<Disclosure>(() => freshDisclosure(eventId));
  const d = disc.id === eventId ? disc : freshDisclosure(eventId);
  const { draft, invalid: draftInvalid } = d;

  const hasValue: Record<Field, boolean> = {
    rrule: Boolean(rrule),
    reminders: (reminders?.length ?? 0) > 0,
    location: Boolean(event.location),
    meetingUrl: Boolean(event.meetingUrl),
    attendees: attendees.length > 0,
  };
  const shows = (f: Field) => hasValue[f] || d.fields[f] === true;

  const focusField = (f: Field) => {
    if (f === "rrule") repeatRef.current?.focus();
    else if (f === "reminders") reminderRef.current?.focus();
    else if (f === "location") locationRef.current?.focus();
    else if (f === "meetingUrl") urlRef.current?.focus();
    else guestRef.current?.focus();
  };

  const reveal = (f: Field) => {
    setDisc({ ...d, fields: { ...d.fields, [f]: true } });
    requestAnimationFrame(() => focusField(f));
  };

  const commitGuests = (raw: string) => {
    const next = addAttendees(attendees, raw);
    if (!next) {
      setDisc({ ...d, invalid: raw.trim().length > 0 });
      return false;
    }
    calendarStore.update(storeId, { attendees: next });
    setDisc({ ...d, draft: "", invalid: false });
    return true;
  };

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
    if (animate && !prefersReducedMotion()) {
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

  // entrance on first mount, morph on anchor change
  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    const anchor = getAnchor(eventId);
    if (!wrap || !anchor) return;

    if (!mountedRef.current) {
      mountedRef.current = true;
      const p = computePos(anchor.getBoundingClientRect());
      applyPos(p);
      const card = wrap.querySelector<HTMLElement>("[data-slot=card]");
      if (card) {
        card.style.transformOrigin = p.side === "right" ? "left top" : "right top";
        card.animate(
          prefersReducedMotion()
            ? [{ opacity: 0 }, { opacity: 1 }]
            : [
                {
                  opacity: 0,
                  transform: `scale(0.92) translateX(${p.side === "right" ? -8 : 8}px)`,
                },
                { opacity: 1, transform: "none" },
              ],
          { duration: prefersReducedMotion() ? 120 : 240, easing: EASE },
        );
      }
    } else {
      reanchor(true);
      const card = wrap.querySelector<HTMLElement>("[data-slot=card]");
      card?.animate([{ opacity: 0.5 }, { opacity: 1 }], {
        duration: 160,
        easing: "ease-out",
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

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

  // re-anchor on resize so the y clamp sees the new height; skipped while a drag drives position
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || typeof ResizeObserver === "undefined") return;
    let first = true;
    const ro = new ResizeObserver(() => {
      if (first) {
        first = false;
        return;
      }
      if (wrap.dataset.following !== undefined) return;
      reanchor(false);
    });
    ro.observe(wrap);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // -- live drag binding ---------------------------------------------------

  /* The subscription lives for the selection (`[eventId]`), but labels and
     the time format can change under it — read them through a ref so the
     frames never use stale ones. */
  const liveRef = useLatest({ dayNamesLong, spanLabel, formatRange: g.formatRange });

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
        follow();
        const live = liveRef.current;
        if (e.frame.endDayIndex !== undefined) {
          if (dayRef.current)
            dayRef.current.textContent = live.spanLabel(
              e.frame.dayIndex,
              e.frame.endDayIndex,
            );
          if (timeRef.current) timeRef.current.textContent = "All day";
        } else {
          if (timeRef.current)
            timeRef.current.textContent = live.formatRange(
              e.frame.startMin,
              e.frame.endMin,
            );
          if (durRef.current)
            durRef.current.textContent = formatDuration(
              e.frame.endMin - e.frame.startMin,
            );
          if (dayRef.current)
            dayRef.current.textContent = live.dayNamesLong[e.frame.dayIndex] ?? "";
        }
        return;
      }

      // ride along with the settle spring, then let go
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

  // only a new event pulls focus; otherwise the grid's roving tabindex keeps it (non-modal)
  useEffect(() => {
    if (!isNew || readOnly) return;
    const t = requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => cancelAnimationFrame(t);
  }, [isNew, eventId, readOnly]);

  useEffect(() => {
    if (isNew) return;
    announce("Event details open, press Tab to edit");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* On unmount, hand focus back to the block the panel was describing — and
     only if the panel still had it, so closing by clicking somewhere else
     doesn't teleport focus back into the grid. `getAnchor` is read from a ref
     because this runs at unmount, when the prop is already stale. */
  const restoreRef = useLatest({ getAnchor, eventId });
  useEffect(() => {
    const wrap = wrapRef.current;
    return () => {
      const active = document.activeElement;
      if (!wrap || !active || !wrap.contains(active)) return;
      const { getAnchor: get, eventId: id } = restoreRef.current;
      get(id)?.focus();
    };
  }, []);

  // Escape abandons; a drag-created event is discarded rather than left untitled
  const cancelRef = useLatest(onCancel ?? onClose);
  useEffect(() => {
    /* While the scope dialog is up the listener isn't attached at all — it
       owns the key. */
    if (scopeAsk !== null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const wrap = wrapRef.current;
      const target = e.target as Element | null;
      /* Escape belongs to the TOPMOST surface, and the panel is at the bottom
         of the stack.
         - Anything inside another layered surface (⌘K, the shortcuts overlay,
           a menu, a listbox) is that surface's key, not ours.
         - The rrule builder and the reminder field intercept in the CAPTURE
           phase and `stopPropagation()`, so their Escapes never reach here —
           deliberately; this listener MUST stay in the bubble phase.
         Everything else — a focused block, the grid background, `<body>` after
         a click on nothing — is ours. */
      if (
        target?.closest?.(OVERLAY_SELECTOR) &&
        !(wrap && wrap.contains(target))
      )
        return;
      cancelRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [scopeAsk]);

  // ⌘⇧E exports the selected event as .ics
  const eventRef = useLatest(event);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "KeyE" && e.shiftKey && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        downloadICS(eventRef.current);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const c = EVENT_COLORS[event.color];
  /* The colour the event actually IS: its own when it has one, its calendar's
     otherwise (`resolveEventColor`, folded in before projection). The swatch
     row checks this and writes an own colour, so what is checked is always
     what is on the grid — and picking a swatch pins that colour to the event,
     which is what an explicit pick means. */
  const own = event.color;
  const joinable = isJoinableUrl(event.meetingUrl);
  const busy = isBusy(event);

  /* Roving tabindex + arrow keys for the panel's three radio groups — one
     tab stop each, selection follows focus. */
  const colorProps = useRovingRadioGroup({
    values: COLOR_KEYS,
    checked: own,
    onCheck: (key) => {
      calendarStore.update(storeId, { color: key });
      announce(announceColor([event], key));
    },
    orientation: "horizontal",
  });
  const busyProps = useRovingRadioGroup({
    values: BUSY_KEYS,
    checked: busy ? "busy" : "free",
    onCheck: (key) => calendarStore.update(storeId, { busy: key === "busy" }),
    orientation: "horizontal",
  });
  const rsvpProps = useRovingRadioGroup({
    values: RSVP_CHOICES.map((c) => c.status),
    checked: me ? attendeeStatus(me) : null,
    onCheck: (status) => {
      if (!me) return;
      const next = setAttendeeStatus(attendees, me.email, status);
      if (next) calendarStore.update(storeId, { attendees: next });
    },
    orientation: "horizontal",
  });
  const addable = ADDABLE.filter(([f]) => !shows(f));
  // CalendarField renders nothing without sources; avoid a dangling label row
  const hasCalendars = useCalendarSources().sources.length > 0;

  return (
    <div
      ref={wrapRef}
      data-event-panel
      /* A dialog, and now a labelled one. Deliberately NOT `aria-modal`: the
         panel traps nothing, the grid behind it stays live (you can drag the
         event it is describing while it follows along), and claiming modality
         would tell a screen reader to hide the rest of the calendar — which is
         exactly the content the panel is about. */
      role="dialog"
      aria-label={`${event.title || "Untitled event"} — event details`}
      tabIndex={-1}
      className="fixed left-0 top-0 z-40 w-80 outline-none will-change-transform"
      onKeyDown={(e) => {
        // ⌘↵ saves; plain Enter is left alone for the textarea
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          onClose();
        }
      }}
    >
      <Card className="gap-0 overflow-hidden p-0 shadow-lg/10">
        <div className="flex flex-col gap-2 p-3 pb-2.5">
          {readOnly ? (
            <div className="flex items-center gap-2 px-0.5">
              <span
                aria-hidden
                className="size-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: c.solid }}
              />
              <h2 className="min-w-0 flex-1 truncate font-medium text-sm text-foreground">
                {eventTitle(event)}
              </h2>
            </div>
          ) : (
            <InputGroup className={GHOST_FIELD}>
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
                onChange={(e) => calendarStore.update(storeId, { title: e.target.value })}
              />
            </InputGroup>
          )}

          {/* When + how long. Live-bound: the drag engine rewrites these
              spans per frame. */}
          <div className="flex items-baseline gap-2 px-2.5 text-xs">
            <Clock aria-hidden className="size-3.5 shrink-0 self-center text-muted-foreground" />
            <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-1.5 tabular-nums">
              {event.allDay ? (
                <>
                  <span ref={dayRef} className="text-foreground">
                    {spanLabel(event.dayIndex, event.endDayIndex)}
                  </span>
                  <span ref={timeRef} className="text-muted-foreground">
                    All day
                  </span>
                </>
              ) : timeEditing ? (
                <Input
                  ref={timeInputRef}
                  value={timeDraft}
                  aria-label="Event time — a range like 11pm-5am; an inverted range ends the next day"
                  aria-invalid={timeInvalid || undefined}
                  className="h-6 max-w-44 px-1.5 text-xs tabular-nums"
                  onChange={(e) => {
                    setTimeDraft(e.target.value);
                    setTimeInvalid(false);
                  }}
                  onBlur={() => setTimeEditing(false)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      commitTimeEdit();
                    } else if (e.key === "Escape") {
                      // don't let the panel's own Escape see this press
                      e.stopPropagation();
                      setTimeEditing(false);
                    }
                  }}
                />
              ) : (
                <>
                  {canEditTime ? (
                    <button
                      type="button"
                      onClick={beginTimeEdit}
                      className={cn(
                        "-mx-1 cursor-text rounded-sm px-1 text-left text-foreground outline-none",
                        "hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
                      )}
                      aria-label={`Change time, currently ${g.formatRange(spanStartMin, spanEndMin)}`}
                    >
                      <span ref={timeRef} className="tabular-nums">
                        {g.formatRange(spanStartMin, spanEndMin)}
                      </span>
                    </button>
                  ) : (
                    <span ref={timeRef} className="text-foreground">
                      {g.formatRange(spanStartMin, spanEndMin)}
                    </span>
                  )}
                  <span ref={dayRef} className="text-muted-foreground">
                    {dayNamesLong[spanDayIndex] ?? ""}
                  </span>
                  <span ref={durRef} className="text-muted-foreground/70">
                    {formatDuration(spanEndMin - spanStartMin)}
                  </span>
                </>
              )}
            </span>

            {/* All-day, as a control rather than only as a gesture. Sits in
                the time row because that is what it changes. */}
            {onToggleAllDay && !readOnly ? (
              <button
                type="button"
                aria-pressed={event.allDay === true}
                onClick={() => onToggleAllDay(!event.allDay)}
                className={cn(
                  "shrink-0 cursor-pointer rounded-md px-1.5 py-0.5 text-[11px] outline-none transition-colors duration-150",
                  "focus-visible:ring-2 focus-visible:ring-ring",
                  event.allDay
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground",
                )}
              >
                All day
              </button>
            ) : null}
          </div>

          {conflicts.length ? (
            <div
              role="status"
              className="flex items-start gap-2 px-2.5 text-[11px] text-muted-foreground"
              title={conflicts.map(eventTitle).join("\n")}
            >
              <TriangleAlert
                aria-hidden
                className="mt-px size-3.5 shrink-0 text-amber-500"
              />
              <span className="min-w-0 flex-1">{describeConflicts(conflicts)}</span>
            </div>
          ) : null}

          {/* Which events an edit lands on. The panel commits per keystroke,
              so it can't ask the scope question on save — it says what it is
              about to do instead, and offers the other two scopes as an
              explicit act. Picking one detaches or splits the series right
              here, after which this is an ordinary single event. */}
          {series && !readOnly ? (
            <div className="flex items-center justify-between gap-2 px-2.5 text-[11px] text-muted-foreground">
              <span className="min-w-0 flex-1 truncate">
                Editing all events
                {occurrence && !occurrence.isFirst
                  ? ` · occurrence ${occurrence.index + 1}`
                  : ""}
              </span>
              <button
                type="button"
                className="shrink-0 rounded-sm underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => setScopeAsk("edit")}
              >
                Change…
              </button>
            </div>
          ) : null}

          {/* The property stack; optional fields materialise as labelled
              rows via the Add row at the bottom. */}
          <div className="flex flex-col gap-px pt-0.5">
            {hasCalendars ? (
              <PropertyRow label="Calendar">
                {/* Read off the STORE event, not the placement: `calendar-app`
                    resolves the calendar's colour onto the projection, and the
                    `calendarId` it resolved from is the one the store holds. */}
                <CalendarField
                  value={event.source.calendarId}
                  readOnly={readOnly}
                  triggerRef={calendarRef}
                  onChange={(calendar) => {
                    calendarStore.update(storeId, { calendarId: calendar.id });
                    announce(announceCalendar(event, calendar.name));
                  }}
                />
              </PropertyRow>
            ) : null}

            {readOnly ? null : (
              <PropertyRow label="Colour">
                <div
                  className="flex h-[26px] items-center gap-1.5 px-2"
                  role="radiogroup"
                  aria-label="Event color"
                >
                  {COLOR_KEYS.map((key) => (
                    <button
                      key={key}
                      type="button"
                      role="radio"
                      aria-checked={own === key}
                      aria-label={key}
                      data-color-swatch={key}
                      {...colorProps(key)}
                      onClick={() => {
                        calendarStore.update(storeId, { color: key });
                        announce(announceColor([event], key));
                      }}
                      className={cn(
                        "size-3.5 rounded-full transition-[transform,box-shadow] duration-150 hover:scale-110",
                        own === key &&
                          "ring-2 ring-ring/40 ring-offset-2 ring-offset-card",
                      )}
                      style={{ backgroundColor: EVENT_COLORS[key].solid }}
                    />
                  ))}
                </div>
              </PropertyRow>
            )}

            {/* Free/busy — a fact about the event, not a panel-wide mode, so
                it sits here at property size rather than beside Done. */}
            {readOnly ? (
              busy ? null : (
                <PropertyRow label="Show as">
                  <span className="inline-flex px-2 py-1 text-xs text-muted-foreground">
                    Free
                  </span>
                </PropertyRow>
              )
            ) : (
              <PropertyRow label="Show as">
                <div className="px-2 py-0.5">
                  <div
                    className="inline-flex items-center gap-0.5 rounded-md bg-muted p-0.5"
                    role="radiogroup"
                    aria-label="Availability"
                  >
                    {([true, false] as const).map((value) => (
                      <button
                        key={String(value)}
                        type="button"
                        role="radio"
                        aria-checked={busy === value}
                        {...busyProps(value ? "busy" : "free")}
                        onClick={() => calendarStore.update(storeId, { busy: value })}
                        className={cn(
                          "rounded-[calc(var(--radius-md)-2px)] px-2 py-px text-[11px] transition-colors",
                          busy === value
                            ? "bg-background text-foreground shadow-xs/5"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {value ? "Busy" : "Free"}
                      </button>
                    ))}
                  </div>
                </div>
              </PropertyRow>
            )}

            {/* recurrence — collapsed it's the describeRRule summary;
                expanded it's presets first, custom builder second. */}
            {shows("rrule") ? (
              readOnly ? (
                rrule ? (
                  <PropertyRow label="Repeat">
                    <RRuleBuilder
                      value={rrule}
                      date={anchorDate}
                      readOnly
                      onChange={() => {}}
                    />
                  </PropertyRow>
                ) : null
              ) : (
                <PropertyRow label="Repeat" rowRef={revealRow}>
                  <div className="flex items-center gap-0.5">
                    {/* the Notion instance stepper — ‹ Every week on Mon ›.
                        Only for a real instance, and only when the host can
                        move the selection for us. */}
                    {stepper ? (
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label="Previous occurrence"
                        className="shrink-0 text-muted-foreground"
                        disabled={!neighbours.prev}
                        onClick={() => stepTo(neighbours.prev)}
                      >
                        <ChevronLeft />
                      </Button>
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <RRuleBuilder
                        value={rrule}
                        date={anchorDate}
                        triggerRef={repeatRef}
                        onChange={(next) =>
                          calendarStore.update(storeId, { rrule: next })
                        }
                      />
                    </div>
                    {stepper ? (
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label="Next occurrence"
                        className="shrink-0 text-muted-foreground"
                        disabled={!neighbours.next}
                        onClick={() => stepTo(neighbours.next)}
                      >
                        <ChevronRight />
                      </Button>
                    ) : null}
                  </div>
                </PropertyRow>
              )
            ) : null}

            {/* reminders — data only. A host reads `nextReminderAt(event)`
                and owns the scheduling. See `lib/reminders.ts`. */}
            {shows("reminders") ? (
              readOnly ? (
                <PropertyRow label="Remind">
                  <ReminderField value={reminders} readOnly onChange={() => {}} />
                </PropertyRow>
              ) : (
                <PropertyRow label="Remind" rowRef={revealRow}>
                  <ReminderField
                    value={reminders}
                    triggerRef={reminderRef}
                    onChange={(next) =>
                      calendarStore.update(storeId, {
                        reminders: next.length ? next : undefined,
                      })
                    }
                  />
                </PropertyRow>
              )
            ) : null}

            {shows("location") ? (
              readOnly ? (
                event.location ? (
                  <PropertyRow label="Place">
                    <span className="flex px-2 py-1 text-sm text-foreground">
                      {event.location}
                    </span>
                  </PropertyRow>
                ) : null
              ) : (
                <PropertyRow label="Place" rowRef={revealRow}>
                  <InputGroup className={GHOST_FIELD}>
                    <Input
                      ref={locationRef}
                      value={event.location ?? ""}
                      placeholder="Add location"
                      aria-label="Location"
                      className="text-sm"
                      onChange={(e) =>
                        calendarStore.update(storeId, { location: e.target.value })
                      }
                    />
                  </InputGroup>
                </PropertyRow>
              )
            ) : null}

            {shows("meetingUrl") ? (
              readOnly ? (
                event.meetingUrl ? (
                  <PropertyRow label="Meet">
                    <span className="flex px-2 py-1 text-sm">
                      {joinable ? (
                        <a
                          href={event.meetingUrl}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="inline-flex items-center gap-1 text-foreground underline-offset-2 hover:underline"
                        >
                          {shortUrl(event.meetingUrl)}
                          <ExternalLink aria-hidden className="size-3" />
                        </a>
                      ) : (
                        event.meetingUrl
                      )}
                    </span>
                  </PropertyRow>
                ) : null
              ) : (
                <PropertyRow label="Meet" rowRef={revealRow}>
                  <InputGroup className={GHOST_FIELD}>
                    <Input
                      ref={urlRef}
                      value={event.meetingUrl ?? ""}
                      placeholder="Add video call link"
                      aria-label="Video call link"
                      className="text-sm"
                      onChange={(e) =>
                        calendarStore.update(storeId, { meetingUrl: e.target.value })
                      }
                    />
                    {joinable ? (
                      <InputGroupAddon align="inline-end">
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <a
                                href={event.meetingUrl}
                                target="_blank"
                                rel="noreferrer noopener"
                                aria-label="Join call"
                                className="-me-1 inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                              >
                                <ExternalLink aria-hidden className="size-3.5" />
                              </a>
                            }
                          />
                          <TooltipPopup>
                            Join {shortUrl(event.meetingUrl ?? "")}
                          </TooltipPopup>
                        </Tooltip>
                      </InputGroupAddon>
                    ) : null}
                  </InputGroup>
                </PropertyRow>
              )
            ) : null}

            {/* the remaining optional fields, as labelled chips rather than a
                strip of bare glyphs nobody can read */}
            {!readOnly && addable.length ? (
              <PropertyRow label="Add">
                <div className="flex flex-wrap items-center gap-x-0.5 px-0.5">
                  {addable.map(([field, Icon, label]) => (
                    <Button
                      key={field}
                      variant="ghost"
                      size="xs"
                      aria-label={label}
                      className="gap-1 px-1.5 font-normal text-[11px] text-muted-foreground hover:text-foreground"
                      onClick={() => reveal(field)}
                    >
                      <Icon aria-hidden className="size-3" />
                      {SHORT_LABEL[field]}
                    </Button>
                  ))}
                </div>
              </PropertyRow>
            ) : null}
          </div>

          {readOnly ? (
            event.description ? (
              <ReadOnlyRow icon={<AlignLeft />}>
                <span className="whitespace-pre-wrap text-sm text-muted-foreground">
                  {event.description}
                </span>
              </ReadOnlyRow>
            ) : null
          ) : (
            <InputGroup className={GHOST_FIELD}>
              <InputGroupAddon className="self-start pt-2">
                <AlignLeft aria-hidden />
              </InputGroupAddon>
              <Textarea
                unstyled
                rows={1}
                value={event.description ?? ""}
                placeholder="Add description"
                aria-label="Event description"
                className="text-sm"
                onChange={(e) =>
                  calendarStore.update(storeId, { description: e.target.value })
                }
              />
            </InputGroup>
          )}
        </div>

        {shows("attendees") ? (
          <>
            <Separator />
            <div ref={revealRow} className="flex flex-col gap-1 px-3 py-2.5">
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <Users aria-hidden className="size-3.5" />
                <span>{summaryLabel(attendees)}</span>
              </div>
              {/* Your own RSVP — only when the host said who you are AND
                  you're on the invite. Read-only shows the answer, not the
                  control. */}
              {me ? (
                readOnly ? (
                  <span className="px-0.5 text-[11px] text-muted-foreground">
                    Going? {STATUS_LABEL[attendeeStatus(me)]}
                  </span>
                ) : (
                  <div className="flex items-center gap-2 py-0.5">
                    <span className="shrink-0 text-[11px] text-muted-foreground">
                      Going?
                    </span>
                    <div
                      role="radiogroup"
                      aria-label="Your RSVP"
                      className="flex items-center gap-0.5 rounded-md bg-muted p-0.5"
                    >
                      {RSVP_CHOICES.map((choice) => (
                        <button
                          key={choice.status}
                          type="button"
                          role="radio"
                          aria-checked={attendeeStatus(me) === choice.status}
                          {...rsvpProps(choice.status)}
                          onClick={() => {
                            const next = setAttendeeStatus(
                              attendees,
                              me.email,
                              choice.status,
                            );
                            if (next) calendarStore.update(storeId, { attendees: next });
                          }}
                          className={cn(
                            "rounded-[calc(var(--radius-md)-2px)] px-2 py-0.5 text-[11px] transition-colors",
                            attendeeStatus(me) === choice.status
                              ? "bg-background text-foreground shadow-xs/5"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          {choice.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )
              ) : null}

              {attendees.length ? (
                <ul className="-mx-1 flex max-h-36 flex-col overflow-y-auto px-1">
                  {attendees.map((a) => (
                    <AttendeeChip
                      key={a.email.toLowerCase()}
                      attendee={a}
                      readOnly={readOnly}
                      organizer={isOrganizer(event.source, a.email)}
                      you={me?.email === a.email}
                      onRemove={() =>
                        calendarStore.update(storeId, {
                          attendees: removeAttendee(attendees, a.email),
                        })
                      }
                      onCycle={() =>
                        calendarStore.update(storeId, {
                          attendees: attendees.map((x) =>
                            x.email === a.email
                              ? { ...x, status: cycleStatus(x.status) }
                              : x,
                          ),
                        })
                      }
                      onToggleOptional={() => {
                        const next = toggleAttendeeOptional(attendees, a.email);
                        if (next) calendarStore.update(storeId, { attendees: next });
                      }}
                    />
                  ))}
                </ul>
              ) : null}
              {readOnly ? null : (
                <InputGroup className={cn(GHOST_FIELD, "mt-0.5")}>
                  <InputGroupAddon>
                    <UserPlus aria-hidden />
                  </InputGroupAddon>
                  <Input
                    ref={guestRef}
                    value={draft}
                    placeholder="Add guest by email"
                    aria-label="Add guest by email"
                    aria-invalid={draftInvalid || undefined}
                    type="email"
                    autoComplete="off"
                    className="text-sm"
                    onChange={(e) =>
                      setDisc({ ...d, draft: e.target.value, invalid: false })
                    }
                    onBlur={() => {
                      if (draft.trim()) commitGuests(draft);
                    }}
                    onPaste={(e) => {
                      const text = e.clipboardData.getData("text");
                      if (!/[,;\n]/.test(text)) return; // single address — let it type
                      e.preventDefault();
                      commitGuests(text);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === "," || e.key === "Tab") {
                        if (!draft.trim()) return;
                        // ⌘↵ is the panel's save shortcut
                        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) return;
                        if (commitGuests(draft) || e.key !== "Tab") e.preventDefault();
                      } else if (
                        e.key === "Backspace" &&
                        !draft &&
                        attendees.length
                      ) {
                        e.preventDefault();
                        calendarStore.update(storeId, {
                          attendees: attendees.slice(0, -1),
                        });
                      }
                    }}
                  />
                </InputGroup>
              )}
              {draftInvalid ? (
                <span role="status" className="text-[11px] text-destructive-foreground">
                  Enter a valid email address
                </span>
              ) : null}
            </div>
          </>
        ) : null}

        <Separator />

        {/* footer */}
        <div className="flex items-center justify-between px-3 py-2.5">
          <div className="flex items-center gap-2">
            {readOnly ? (
              <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                <Lock aria-hidden className="size-3" />
                Read-only
              </span>
            ) : (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Delete event"
                      className="text-muted-foreground hover:text-destructive-foreground"
                      onClick={requestDelete}
                    >
                      <Trash2 />
                    </Button>
                  }
                />
                <TooltipPopup>Delete event</TooltipPopup>
              </Tooltip>
            )}
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label="Export .ics"
                    className="text-muted-foreground"
                    onClick={() => downloadICS(event)}
                  >
                    <CalendarArrowDown />
                  </Button>
                }
              />
              <TooltipPopup>Export .ics — ⌘⇧E</TooltipPopup>
            </Tooltip>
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

      {/* "this event / this and following / all events" — a chooser over the
          pure transforms in `lib/recurrence.ts`, nothing more. */}
      <RecurrenceScopeDialog
        open={scopeAsk !== null}
        onOpenChange={(next) => setScopeAsk(next ? scopeAsk : null)}
        action={scopeAsk ?? "edit"}
        title={event.title}
        summary={rrule ? describeRRule(rrule) : undefined}
        /* the first occurrence has no "and following" worth asking about: the
           head of the split would be empty, so it means "all events" */
        scopes={
          occurrence?.isFirst ? (["this", "all"] as const) : undefined
        }
        onChoose={runScope}
      />
    </div>
  );
}
