"use client";

/**
 * The scheduling-link surface: edit a link on the left, see the availability
 * it actually produces on the right.
 *
 * The right-hand column is the point. Every scheduling tool lets you set
 * buffers and a minimum notice; almost none of them show you, while you're
 * setting them, that you just deleted Tuesday. Because `freeSlots` is pure
 * and cheap, the slot list is recomputed on every keystroke from the *real*
 * events on the calendar — so "15 minutes either side" stops being an
 * abstraction the moment you click it.
 *
 * **No backend.** `onCreateSchedulingLink` is the whole seam: the host gets a
 * finished config and returns a URL, or nothing. A host with no server can
 * implement it in one line with `schedulingLinkUrl` and get a working
 * stateless booking URL, because the entire configuration round-trips through
 * the query string.
 */

import * as React from "react";
import { Check, Copy, Link2 } from "lucide-react";
import { cn } from "../lib/utils";
import {
  describeWeeklyHours,
  formatDuration,
  groupSlotsByDay,
  normalizeWeeklyHours,
  WEEKDAYS,
  type Slot,
  type TimeWindow,
  type Weekday,
  type WeeklyHours,
} from "../lib/availability";
import {
  createSchedulingLink,
  describeSchedulingLink,
  instantToDateOnly,
  linkTimeZone,
  schedulingProblem,
  schedulingSlots,
  BUFFER_PRESETS,
  DURATION_PRESETS,
  NOTICE_PRESETS,
  type CreateSchedulingLink,
  type SchedulingKind,
  type SchedulingLink,
} from "../lib/scheduling";
import type { CalEvent } from "../lib/calendar-types";
import { SegmentedChoice } from "../calendar/calendar-list";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Label } from "../ui/label";

/* -------------------------------------------------------------------------
 * Option tables
 * ---------------------------------------------------------------------- */

const KIND_OPTIONS: { id: SchedulingKind; label: string }[] = [
  { id: "recurring", label: "Recurring" },
  { id: "one-off", label: "One-off" },
];

const ROLLING_OPTIONS = [7, 14, 30, 60].map((d) => ({
  id: String(d),
  label: `${d} days`,
}));

const DAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"] as const;
const DAY_NAMES = [
  "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
] as const;

const minutesOption = (m: number) => ({
  id: String(m),
  label: m === 0 ? "None" : formatDuration(m),
});

/* -------------------------------------------------------------------------
 * Working-hours editing
 * ---------------------------------------------------------------------- */

/** `540` → `"09:00"`, for an `<input type="time">`. */
const toTimeValue = (minutes: number): string =>
  `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** `"09:00"` → `540`. `null` when the field is mid-edit or empty. */
const fromTimeValue = (value: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!m) return null;
  const minutes = Number(m[1]) * 60 + Number(m[2]);
  return Number.isFinite(minutes) ? minutes : null;
};

/**
 * The one window every working day shares, or `null` when they differ.
 *
 * The editor offers a single start/end pair because that's what 95% of links
 * are. A week with per-day hours or a lunch break is fully representable in
 * the model and round-trips through the URL — the editor just declines to
 * *flatten* it: when the days disagree, the time fields are hidden and the
 * summary line says what's actually configured. Showing "9:00" for a week
 * that's 9–5 on Monday and 2–6 on Friday would be a lie the next keystroke
 * makes true.
 */
function uniformWindow(weekly: WeeklyHours): TimeWindow | null {
  let seen: TimeWindow | null = null;
  for (const d of WEEKDAYS) {
    const list = weekly[d];
    if (!list || list.length === 0) continue;
    if (list.length > 1) return null;
    if (!seen) seen = list[0];
    else if (seen.start !== list[0].start || seen.end !== list[0].end) return null;
  }
  return seen;
}

/** The weekdays with any hours at all. */
const workingDays = (weekly: WeeklyHours): Weekday[] =>
  WEEKDAYS.filter((d) => (weekly[d]?.length ?? 0) > 0);

/* -------------------------------------------------------------------------
 * The panel
 * ---------------------------------------------------------------------- */

export interface SchedulingPanelProps {
  /** The link being edited. Omit for uncontrolled, seeded from `defaultLink`. */
  link?: SchedulingLink;
  /** Initial value in uncontrolled mode. */
  defaultLink?: Partial<SchedulingLink>;
  /** The link changed. Required in controlled mode. */
  onLinkChange?: (link: SchedulingLink) => void;

  /**
   * The calendar availability is computed against. These are the host's real
   * events — the same array `<Kloq>` renders — which is what makes the slot
   * list trustworthy rather than illustrative.
   */
  events?: readonly CalEvent[];
  /** "now". Pass a fixed value to make the panel deterministic in a test. */
  now?: number;
  /** How many slots to compute. Default 60 — enough to fill the list. */
  maxSlots?: number;
  /** How many days of slots to show. Default 5. */
  maxDays?: number;

  /** **The seam.** Publish the link; return a URL to show, or nothing. */
  onCreateSchedulingLink?: CreateSchedulingLink;
  /** A slot was clicked — a host that books inline hooks this. */
  onSelectSlot?: (slot: Slot, link: SchedulingLink) => void;
  /**
   * Fires whenever the computed slots change.
   *
   * This is the hook an availability overlay on the week grid hangs off: the
   * host takes the slots and paints them. Nothing here draws on the grid,
   * because the grid isn't this component's to draw on.
   */
  onSlotsChange?: (slots: Slot[], link: SchedulingLink) => void;

  className?: string;
}

export function SchedulingPanel({
  link: controlled,
  defaultLink,
  onLinkChange,
  events,
  now,
  maxSlots = 60,
  maxDays = 5,
  onCreateSchedulingLink,
  onSelectSlot,
  onSlotsChange,
  className,
}: SchedulingPanelProps): React.ReactElement {
  const [uncontrolled, setUncontrolled] = React.useState(() =>
    createSchedulingLink(defaultLink),
  );
  const link = controlled ?? uncontrolled;

  const update = React.useCallback(
    (patch: Partial<SchedulingLink>) => {
      const next = createSchedulingLink({ ...link, ...patch });
      if (controlled === undefined) setUncontrolled(next);
      onLinkChange?.(next);
    },
    [controlled, link, onLinkChange],
  );

  const zone = linkTimeZone(link);
  /*
   * "Now" is read ONCE, at mount, unless the host pins it.
   *
   * Reading the clock during render would make the component impure — two
   * renders a minute apart would disagree about which slots exist, and a
   * `useMemo` keyed on nothing would silently return stale times anyway. A
   * host that wants the list to age (a booking page left open for an hour)
   * passes a `now` it refreshes on a timer, which is also the only way to
   * make the panel deterministic in a test.
   */
  const [mountedNow] = React.useState(() => Date.now());
  const nowMs = now ?? mountedNow;
  const slots = React.useMemo(
    () => schedulingSlots(link, { events, now: nowMs, limit: maxSlots }),
    [link, events, nowMs, maxSlots],
  );

  // The overlay seam, from an effect so a host that repaints the grid off it
  // can't trigger a render-phase update.
  React.useEffect(() => {
    onSlotsChange?.(slots, link);
  }, [slots, link, onSlotsChange]);

  const days = React.useMemo(
    () => groupSlotsByDay(slots, zone).slice(0, maxDays),
    [slots, zone, maxDays],
  );

  const window = uniformWindow(link.weekly);
  const active = workingDays(link.weekly);
  const problem = schedulingProblem(link);

  /** Toggle a weekday on or off, keeping whatever hours the week already has. */
  const toggleDay = (day: Weekday) => {
    const next: WeeklyHours = { ...link.weekly };
    if ((next[day]?.length ?? 0) > 0) delete next[day];
    else next[day] = [window ?? { start: 540, end: 1020 }];
    update({ weekly: normalizeWeeklyHours(next) });
  };

  /** Move the shared window. Only reachable when the days already agree. */
  const setWindow = (patch: Partial<TimeWindow>) => {
    const base = window ?? { start: 540, end: 1020 };
    const merged = { ...base, ...patch };
    if (merged.end <= merged.start) return;
    const next: WeeklyHours = {};
    for (const d of active) next[d] = [merged];
    update({ weekly: normalizeWeeklyHours(next) });
  };

  return (
    <div
      data-craft="scheduling-panel"
      data-craft-label="Scheduling link — config left, real availability right"
      className={cn("flex flex-col gap-5 text-sm md:flex-row", className)}
    >
      {/* ── config ─────────────────────────────────────────────────── */}
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="kloq-link-title">Title</Label>
          <Input
            id="kloq-link-title"
            value={link.title}
            onChange={(e) => update({ title: e.target.value })}
            placeholder="30 minute meeting"
          />
        </div>

        <Field label="Type">
          <SegmentedChoice
            label="Link type"
            options={KIND_OPTIONS}
            value={link.kind}
            onChange={(id) => update({ kind: id as SchedulingKind })}
          />
        </Field>

        <Field label="Duration">
          <SegmentedChoice
            label="Duration"
            options={DURATION_PRESETS.map((d) => ({
              id: String(d),
              label: formatDuration(d),
            }))}
            value={String(link.duration)}
            onChange={(id) => update({ duration: Number(id) })}
          />
        </Field>

        <Field label="Bookable">
          <div className="flex flex-col items-end gap-1.5">
            <SegmentedChoice
              label="Window kind"
              options={[
                { id: "rolling", label: "Rolling" },
                { id: "range", label: "Fixed dates" },
              ]}
              value={link.window.kind}
              onChange={(id) =>
                update({
                  window:
                    id === "rolling"
                      ? { kind: "rolling", days: 14 }
                      : {
                          kind: "range",
                          start: instantToDateOnly(nowMs, zone),
                          // exclusive end: two weeks out
                          end: instantToDateOnly(
                            nowMs + 14 * 86_400_000,
                            zone,
                          ),
                        },
                })
              }
            />
            {link.window.kind === "rolling" ? (
              <SegmentedChoice
                label="Rolling window"
                options={ROLLING_OPTIONS}
                value={String(link.window.days)}
                onChange={(id) =>
                  update({ window: { kind: "rolling", days: Number(id) } })
                }
              />
            ) : (
              <div className="flex items-center gap-1.5">
                <Input
                  type="date"
                  aria-label="First bookable date"
                  className="h-7 w-36 text-xs"
                  value={link.window.start}
                  onChange={(e) =>
                    link.window.kind === "range" &&
                    update({
                      window: { ...link.window, start: e.target.value },
                    })
                  }
                />
                <span className="text-muted-foreground">→</span>
                <Input
                  type="date"
                  aria-label="Last bookable date (exclusive)"
                  className="h-7 w-36 text-xs"
                  value={link.window.end}
                  onChange={(e) =>
                    link.window.kind === "range" &&
                    update({ window: { ...link.window, end: e.target.value } })
                  }
                />
              </div>
            )}
          </div>
        </Field>

        <Field label="Days">
          <div
            role="group"
            aria-label="Bookable weekdays"
            className="flex items-center gap-1"
          >
            {WEEKDAYS.map((d) => {
              const on = (link.weekly[d]?.length ?? 0) > 0;
              return (
                <button
                  key={d}
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  aria-label={DAY_NAMES[d]}
                  onClick={() => toggleDay(d)}
                  className={cn(
                    "size-6 cursor-pointer rounded-full border text-[11px] transition-colors outline-none",
                    "focus-visible:ring-2 focus-visible:ring-ring",
                    on
                      ? "border-transparent bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-accent/60",
                  )}
                >
                  {DAY_LETTERS[d]}
                </button>
              );
            })}
          </div>
        </Field>

        {window ? (
          <Field label="Hours">
            <div className="flex items-center gap-1.5">
              <Input
                type="time"
                aria-label="Start of the working day"
                className="h-7 w-28 text-xs"
                value={toTimeValue(window.start)}
                onChange={(e) => {
                  const v = fromTimeValue(e.target.value);
                  if (v !== null) setWindow({ start: v });
                }}
              />
              <span className="text-muted-foreground">–</span>
              <Input
                type="time"
                aria-label="End of the working day"
                className="h-7 w-28 text-xs"
                value={toTimeValue(window.end)}
                onChange={(e) => {
                  const v = fromTimeValue(e.target.value);
                  if (v !== null) setWindow({ end: v });
                }}
              />
            </div>
          </Field>
        ) : (
          <Field label="Hours">
            <span className="text-xs text-muted-foreground">
              {describeWeeklyHours(link.weekly)}
            </span>
          </Field>
        )}

        <Field label="Buffer before">
          <SegmentedChoice
            label="Buffer before"
            options={BUFFER_PRESETS.map(minutesOption)}
            value={String(link.bufferBefore ?? 0)}
            onChange={(id) => update({ bufferBefore: Number(id) })}
          />
        </Field>

        <Field label="Buffer after">
          <SegmentedChoice
            label="Buffer after"
            options={BUFFER_PRESETS.map(minutesOption)}
            value={String(link.bufferAfter ?? 0)}
            onChange={(id) => update({ bufferAfter: Number(id) })}
          />
        </Field>

        <Field label="Minimum notice">
          <SegmentedChoice
            label="Minimum notice"
            options={NOTICE_PRESETS.map(minutesOption)}
            value={String(link.minimumNotice ?? 0)}
            onChange={(id) => update({ minimumNotice: Number(id) })}
          />
        </Field>

        <p className="border-t pt-2 text-xs text-muted-foreground">
          {describeSchedulingLink(link)}
        </p>

        {onCreateSchedulingLink && (
          <CreateRow link={link} onCreate={onCreateSchedulingLink} />
        )}
      </div>

      {/* ── availability ───────────────────────────────────────────── */}
      <div className="flex min-w-0 flex-1 flex-col gap-2 md:max-w-sm">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="font-heading text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Availability
          </h3>
          <span className="text-[11px] text-muted-foreground">{zone}</span>
        </div>

        {problem ? (
          <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
            {problem}
          </p>
        ) : days.length === 0 ? (
          <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
            No times available in this window.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {days.map((day) => (
              <div key={day.date} className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-foreground">
                  {DAY_NAMES[day.weekday]} {day.date.slice(5)}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {day.slots.map((slot) => (
                    <button
                      key={slot.start}
                      type="button"
                      onClick={() => onSelectSlot?.(slot, link)}
                      className={cn(
                        "cursor-pointer rounded-md border px-2 py-1 text-xs tabular-nums transition-colors outline-none",
                        "hover:border-primary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
                        "text-muted-foreground",
                      )}
                    >
                      {slotLabel(slot, zone)}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** `"09:00"` in the link's zone. Fixed 24-hour: a slot list has to line up. */
function slotLabel(slot: Slot, zone: string): string {
  return new Intl.DateTimeFormat(undefined, {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(slot.start));
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="pt-1 text-xs text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

/**
 * The seam, made visible: press the button, the host gets the config, and
 * whatever URL it hands back becomes copyable.
 *
 * A rejection leaves the editor exactly as it was and says so — the same
 * contract a rejected `onCommit` has, because a failed publish must not look
 * like a successful one.
 */
function CreateRow({
  link,
  onCreate,
}: {
  link: SchedulingLink;
  onCreate: CreateSchedulingLink;
}): React.ReactElement {
  const [url, setUrl] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await onCreate(link);
      setUrl(typeof result === "string" ? result : null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't create the link.");
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setError("Clipboard refused — the URL is above.");
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <Button size="sm" onClick={run} disabled={busy}>
        <Link2 />
        {busy ? "Creating…" : "Create link"}
      </Button>

      {url && (
        <div className="flex items-center gap-1.5 rounded-md border bg-muted/40 px-2 py-1">
          <code className="min-w-0 flex-1 truncate text-[11px]">{url}</code>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Copy link"
            onClick={copy}
          >
            {copied ? <Check /> : <Copy />}
          </Button>
        </div>
      )}

      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

/* -------------------------------------------------------------------------
 * Dialog wrapper
 * ---------------------------------------------------------------------- */

export interface SchedulingLinkDialogProps extends SchedulingPanelProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/**
 * The panel in a dialog — what ⌘K opens.
 *
 * Deliberately a thin wrapper and not the only form: the panel is also a
 * legitimate sidebar or settings pane, and a booking *page* renders the
 * availability column alone. Putting the dialog in the same file keeps the
 * two from drifting without making the panel depend on being modal.
 */
export function SchedulingLinkDialog({
  open,
  onOpenChange,
  ...panel
}: SchedulingLinkDialogProps): React.ReactElement {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Scheduling link</DialogTitle>
          <DialogDescription>
            Availability is computed from the events on this calendar. The link
            itself is the host&rsquo;s — nothing here books anything.
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 overflow-y-auto px-6 pb-6">
          <SchedulingPanel {...panel} />
        </div>
      </DialogPopup>
    </Dialog>
  );
}
