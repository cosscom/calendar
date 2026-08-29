"use client";

/**
 * event-panel — the event editor, anchored beside the selected block.
 * Position is hand-managed (fixed + translate) so it can follow a drag per frame.
 */

import {
  AlignLeft,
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
} from "lucide-react";
import {
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Input } from "../ui/input";
import { InputGroup, InputGroupAddon } from "../ui/input-group";
import { Kbd } from "../ui/kbd";
import { Separator } from "../ui/separator";
import { Textarea } from "../ui/textarea";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { downloadICS } from "../lib/ics";
import { useKloqStore } from "./store-context";
import { useKloqSettings } from "./settings-context";
import {
  addAttendees,
  attendeeStatus,
  cycleStatus,
  findAttendee,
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
  type EventColor,
} from "../lib/calendar-types";
import { cn } from "../lib/utils";
import { EVENT_COLORS } from "../lib/event-palette";
import { announceCalendar, announceColor, announceDeleted } from "../lib/announce";
import { useAnnounce } from "./live-region";
import { MS_PER_MINUTE } from "../lib/date-math";
import { eventTitle, formatDuration } from "../lib/event-text";
import { AttendeeChip } from "./attendee-chip";
import { GHOST_FIELD, PropertyRow, ReadOnlyRow, revealRow } from "./panel-rows";
import { useAnchoredPanel } from "./use-anchored-panel";
import { useFollowDrag } from "./use-follow-drag";
import { usePanelKeys } from "./use-panel-keys";
import { useTimeEdit } from "./use-time-edit";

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

const COLOR_KEYS = Object.keys(EVENT_COLORS) as EventColor[];
const BUSY_KEYS = ["busy", "free"] as const;

const SHORT_LABEL: Record<Field, string> = {
  rrule: "Repeat",
  reminders: "Remind",
  location: "Place",
  meetingUrl: "Meet",
  attendees: "Guests",
};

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
  // eventId is the placement id (anchoring, drag frames); storeId is what calendarStore is keyed by
  const eventId = event.id;
  const storeId = event.source.id;

  // a cross-midnight placement covers one day; show the occurrence's full span instead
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

  const canEditTime = Boolean(onEditTime) && !readOnly && !event.allDay;
  const {
    editing: timeEditing,
    draft: timeDraft,
    invalid: timeInvalid,
    inputRef: timeInputRef,
    begin: beginTimeEdit,
    commit: commitTimeEdit,
    setDraft: setTimeDraft,
    setEditing: setTimeEditing,
    setInvalid: setTimeInvalid,
  } = useTimeEdit({ enabled: canEditTime, spanStartMin, spanEndMin, onEditTime });
  const attendees = event.attendees ?? [];
  const locationRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);
  const guestRef = useRef<HTMLInputElement>(null);
  const repeatRef = useRef<HTMLButtonElement>(null);

  const rrule = event.source.rrule;
  const anchorMs = parseInstant(event.source.start);
  const anchorDate = new Date(Number.isNaN(anchorMs) ? Date.now() : anchorMs);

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
  // window first so a large store isn't parsed on every open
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

  const { reanchor } = useAnchoredPanel(wrapRef, getAnchor, eventId);
  useFollowDrag({
    wrapRef,
    eventId,
    reanchor,
    refs: { timeRef, dayRef, durRef },
    live: { dayNamesLong, spanLabel, formatRange: g.formatRange },
  });
  usePanelKeys({
    wrapRef,
    inputRef,
    eventId,
    event,
    isNew,
    readOnly,
    getAnchor,
    onCancel: onCancel ?? onClose,
    suspended: scopeAsk !== null,
  });

  const c = EVENT_COLORS[event.color];
  const own = event.color;
  const joinable = isJoinableUrl(event.meetingUrl);
  const busy = isBusy(event);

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
      // deliberately not aria-modal: the grid behind stays live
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

          {/* live-bound: the drag engine rewrites these spans per frame */}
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

          {/* the panel commits per keystroke, so scope is chosen up front, not on save */}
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

          <div className="flex flex-col gap-px pt-0.5">
            {hasCalendars ? (
              <PropertyRow label="Calendar">
                {/* read off the store event, not the placement */}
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

            {/* reminders are data only; the host owns scheduling */}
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
            <InputGroup
              className={cn(
                GHOST_FIELD,
                "**:[textarea]:min-h-0 **:[textarea]:max-sm:min-h-0 **:[textarea]:py-[calc(--spacing(2)-1px)]",
              )}
            >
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
              <div className="flex items-center gap-1.5 px-2.5 text-[11px] text-muted-foreground">
                <Users aria-hidden className="size-3.5" />
                <span>{summaryLabel(attendees)}</span>
              </div>
              {me ? (
                readOnly ? (
                  <span className="px-2.5 text-[11px] text-muted-foreground">
                    Going? {STATUS_LABEL[attendeeStatus(me)]}
                  </span>
                ) : (
                  <div className="flex items-center gap-2 px-2.5 py-0.5">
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
                <ul className="flex max-h-36 flex-col overflow-y-auto">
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
                <span role="status" className="px-2.5 text-[11px] text-destructive-foreground">
                  Enter a valid email address
                </span>
              ) : null}
            </div>
          </>
        ) : null}

        <Separator />

        <div className="flex items-center justify-between px-[22px] py-2.5">
          <div className="-ms-1.5 flex items-center gap-2">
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

      <RecurrenceScopeDialog
        open={scopeAsk !== null}
        onOpenChange={(next) => setScopeAsk(next ? scopeAsk : null)}
        action={scopeAsk ?? "edit"}
        title={event.title}
        summary={rrule ? describeRRule(rrule) : undefined}
        // the first occurrence has no "and following": it would mean "all events"
        scopes={
          occurrence?.isFirst ? (["this", "all"] as const) : undefined
        }
        onChoose={runScope}
      />
    </div>
  );
}
