"use client";
import {
  AGENDA_DAYS,
  Card,
  DAY_END_HOUR,
  DRAG_THRESHOLD_PX,
  DesignModeHint,
  DesignModeOverlay,
  DesignModeProvider,
  HOUR_HEIGHT,
  Kbd,
  MAX_N_DAY_VIEW,
  MIN_EVENT_MIN,
  MIN_N_DAY_VIEW,
  MONTH_DAYS,
  MONTH_WEEKS,
  SNAP_FINE_MIN,
  SNAP_MIN,
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
  addDays,
  clampMinutes,
  cn,
  craftBus,
  dateOnlyAfter,
  dateOnlyAt,
  daysBetween,
  formatDaySpan,
  formatInstant,
  formatMinutes,
  formatRange,
  instantAt,
  instantPlus,
  isBusy,
  isDateOnly,
  isTimeGridView,
  isTypingEvent,
  minutesOfDate,
  minutesToPx,
  parseInstant,
  pxToMinutes,
  resolveView,
  snapMinutes,
  startOfLocalDay,
  startOfWeek,
  toDateOnlyString,
  useDesignMode,
  viewKind,
  wallMinutesBetween,
  watchKeyboardScope
} from "./chunk-TXSDRXWE.js";
import {
  SCHEME_STORAGE_KEY,
  THEMES,
  THEME_RESTORE_SCRIPT,
  THEME_STORAGE_KEY,
  getScheme,
  getTheme,
  resolveScheme,
  setScheme,
  setTheme,
  toggleScheme,
  watchSystemScheme
} from "./chunk-THQGQGJQ.js";

// src/calendar/calendar-app.tsx
import { RotateCcw as RotateCcw2 } from "lucide-react";
import {
  useCallback as useCallback6,
  useEffect as useEffect12,
  useLayoutEffect as useLayoutEffect4,
  useMemo as useMemo3,
  useRef as useRef12,
  useState as useState11
} from "react";

// src/ui/button.tsx
import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva } from "class-variance-authority";

// src/ui/spinner.tsx
import { Loader2Icon } from "lucide-react";
import { jsx } from "react/jsx-runtime";
function Spinner({
  className,
  ...props
}) {
  return /* @__PURE__ */ jsx(
    Loader2Icon,
    {
      "aria-label": "Loading",
      className: cn("animate-spin", className),
      role: "status",
      ...props
    }
  );
}

// src/ui/button.tsx
import { Fragment, jsx as jsx2, jsxs } from "react/jsx-runtime";
var buttonVariants = cva(
  "relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg border font-medium text-base outline-none transition-shadow before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] pointer-coarse:after:absolute pointer-coarse:after:size-full pointer-coarse:after:min-h-11 pointer-coarse:after:min-w-11 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-64 data-loading:select-none data-loading:text-transparent sm:text-sm [&_svg:not([class*='opacity-'])]:opacity-80 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:-mx-0.5 [&_svg]:shrink-0",
  {
    defaultVariants: {
      size: "default",
      variant: "default"
    },
    variants: {
      size: {
        default: "h-9 px-[calc(--spacing(3)-1px)] sm:h-8",
        icon: "size-9 sm:size-8",
        "icon-lg": "size-10 sm:size-9",
        "icon-sm": "size-8 sm:size-7",
        "icon-xl": "size-11 sm:size-10 [&_svg:not([class*='size-'])]:size-5 sm:[&_svg:not([class*='size-'])]:size-4.5",
        "icon-xs": "size-7 rounded-md before:rounded-[calc(var(--radius-md)-1px)] sm:size-6 not-in-data-[slot=input-group]:[&_svg:not([class*='size-'])]:size-4 sm:not-in-data-[slot=input-group]:[&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-10 px-[calc(--spacing(3.5)-1px)] sm:h-9",
        sm: "h-8 gap-1.5 px-[calc(--spacing(2.5)-1px)] sm:h-7",
        xl: "h-11 px-[calc(--spacing(4)-1px)] text-lg sm:h-10 sm:text-base [&_svg:not([class*='size-'])]:size-5 sm:[&_svg:not([class*='size-'])]:size-4.5",
        xs: "h-7 gap-1 rounded-md px-[calc(--spacing(2)-1px)] text-sm before:rounded-[calc(var(--radius-md)-1px)] sm:h-6 sm:text-xs [&_svg:not([class*='size-'])]:size-4 sm:[&_svg:not([class*='size-'])]:size-3.5"
      },
      variant: {
        default: "not-disabled:inset-shadow-[0_1px_--theme(--color-white/16%)] border-primary bg-primary text-primary-foreground shadow-primary/24 shadow-xs hover:bg-primary/90 data-pressed:bg-primary/90 *:data-[slot=button-loading-indicator]:text-primary-foreground [:active,[data-pressed]]:inset-shadow-[0_1px_--theme(--color-black/8%)] [:disabled,:active,[data-pressed]]:shadow-none",
        destructive: "not-disabled:inset-shadow-[0_1px_--theme(--color-white/16%)] border-destructive bg-destructive text-white shadow-destructive/24 shadow-xs hover:bg-destructive/90 data-pressed:bg-destructive/90 *:data-[slot=button-loading-indicator]:text-white [:active,[data-pressed]]:inset-shadow-[0_1px_--theme(--color-black/8%)] [:disabled,:active,[data-pressed]]:shadow-none",
        "destructive-outline": "border-input bg-popover not-dark:bg-clip-padding text-destructive-foreground shadow-xs/5 not-disabled:not-active:not-data-pressed:before:shadow-[0_1px_--theme(--color-black/4%)] hover:border-destructive/32 hover:bg-destructive/4 data-pressed:border-destructive/32 data-pressed:bg-destructive/4 *:data-[slot=button-loading-indicator]:text-foreground dark:bg-input/32 dark:not-disabled:before:shadow-[0_-1px_--theme(--color-white/2%)] dark:not-disabled:not-active:not-data-pressed:before:shadow-[0_-1px_--theme(--color-white/6%)] [:disabled,:active,[data-pressed]]:shadow-none",
        ghost: "border-transparent text-foreground hover:bg-accent data-pressed:bg-accent *:data-[slot=button-loading-indicator]:text-foreground",
        link: "border-transparent text-foreground underline-offset-4 hover:underline data-pressed:underline *:data-[slot=button-loading-indicator]:text-foreground",
        outline: "border-input bg-popover not-dark:bg-clip-padding text-foreground shadow-xs/5 not-disabled:not-active:not-data-pressed:before:shadow-[0_1px_--theme(--color-black/4%)] hover:bg-accent/50 data-pressed:bg-accent/50 *:data-[slot=button-loading-indicator]:text-foreground dark:bg-input/32 dark:data-pressed:bg-input/64 dark:hover:bg-input/64 dark:not-disabled:before:shadow-[0_-1px_--theme(--color-white/2%)] dark:not-disabled:not-active:not-data-pressed:before:shadow-[0_-1px_--theme(--color-white/6%)] [:disabled,:active,[data-pressed]]:shadow-none",
        secondary: "border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/90 data-pressed:bg-secondary/90 *:data-[slot=button-loading-indicator]:text-secondary-foreground [:active,[data-pressed]]:bg-secondary/80"
      }
    }
  }
);
function Button({
  className,
  variant,
  size,
  render,
  children,
  loading = false,
  disabled: disabledProp,
  ...props
}) {
  const isDisabled = Boolean(loading || disabledProp);
  const typeValue = render ? void 0 : "button";
  const defaultProps = {
    children: /* @__PURE__ */ jsxs(Fragment, { children: [
      children,
      loading && /* @__PURE__ */ jsx2(
        Spinner,
        {
          className: "pointer-events-none absolute",
          "data-slot": "button-loading-indicator"
        }
      )
    ] }),
    className: cn(buttonVariants({ className, size, variant })),
    "aria-disabled": loading || void 0,
    "data-loading": loading ? "" : void 0,
    "data-slot": "button",
    disabled: isDisabled,
    type: typeValue
  };
  return useRender({
    defaultTagName: "button",
    props: mergeProps(defaultProps, props),
    render
  });
}

// src/lib/calendar-store.ts
import { useSyncExternalStore } from "react";

// src/lib/migrate.ts
var PAYLOAD_VERSION = 2;
var COLORS = ["blue", "violet", "emerald", "amber", "rose"];
var isRecord = (x) => typeof x === "object" && x !== null && !Array.isArray(x);
var num = (x) => typeof x === "number" && Number.isFinite(x) ? x : null;
var color = (x) => COLORS.includes(x) ? x : "blue";
function carryOptional(raw) {
  const out = {};
  for (const k of [
    "description",
    "location",
    "meetingUrl",
    "calendarId",
    "timeZone"
  ]) {
    if (typeof raw[k] === "string") out[k] = raw[k];
  }
  for (const k of ["busy", "readOnly"]) {
    if (typeof raw[k] === "boolean") out[k] = raw[k];
  }
  if (Array.isArray(raw.attendees)) {
    const kept = raw.attendees.filter(
      (a) => isRecord(a) && typeof a.email === "string"
    );
    if (kept.length) out.attendees = kept;
  }
  return out;
}
function isV2Event(x) {
  if (!isRecord(x)) return false;
  if (typeof x.id !== "string" || !x.id) return false;
  if (typeof x.start !== "string" || typeof x.end !== "string") return false;
  if (Number.isNaN(parseInstant(x.start))) return false;
  if (Number.isNaN(parseInstant(x.end))) return false;
  if (x.allDay !== void 0 && typeof x.allDay !== "boolean") return false;
  if (x.allDay === true && !(isDateOnly(x.start) && isDateOnly(x.end)))
    return false;
  return true;
}
var normaliseV2 = (e) => ({
  ...e,
  title: typeof e.title === "string" ? e.title : "",
  color: color(e.color)
});
function migrateV1(raw, now = /* @__PURE__ */ new Date()) {
  if (!Array.isArray(raw)) return [];
  const week = resolveView("week", 1, now);
  const out = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (typeof item.id !== "string" || !item.id) continue;
    const day = num(item.dayIndex);
    if (day === null) continue;
    const base = {
      id: item.id,
      title: typeof item.title === "string" ? item.title : "",
      color: color(item.color),
      ...carryOptional(item)
    };
    if (item.allDay === true) {
      const endDay = Math.max(day, num(item.endDayIndex) ?? day);
      out.push({
        ...base,
        allDay: true,
        start: dateOnlyAt(week, day),
        end: dateOnlyAfter(week, endDay)
      });
      continue;
    }
    const startMin = num(item.startMin);
    const endMin = num(item.endMin);
    if (startMin === null || endMin === null) continue;
    out.push({
      ...base,
      start: instantAt(week, day, startMin),
      end: instantAt(week, day, endMin)
    });
  }
  return out;
}
function readPayload(raw, now = /* @__PURE__ */ new Date()) {
  if (Array.isArray(raw)) {
    const events2 = migrateV1(raw, now);
    return totalLoss(raw.length, events2.length) ? null : { events: events2, migrated: true };
  }
  if (!isRecord(raw)) return null;
  if (raw.v !== PAYLOAD_VERSION) return null;
  if (!Array.isArray(raw.events)) return null;
  const events = raw.events.filter(isV2Event).map(normaliseV2);
  return totalLoss(raw.events.length, events.length) ? null : { events, migrated: false };
}
var totalLoss = (before, after) => before > 0 && after === 0;

// src/lib/calendar-store.ts
function buildSeedEvents(now = /* @__PURE__ */ new Date()) {
  const w = resolveView("week", 1, now);
  const at3 = (day, min) => instantAt(w, day, min);
  return [
    {
      id: "seed-standup",
      title: "Standup",
      // every weekday — the preset the builder recognises by name
      rrule: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR",
      start: at3(0, 9 * 60),
      end: at3(0, 9 * 60 + 30),
      color: "blue",
      meetingUrl: "https://meet.google.com/eni-hyci-wma",
      attendees: [
        { email: "ryan@example.com", name: "Ryan Patel", status: "accepted" },
        { email: "sam@example.com", name: "Sam Rivera", status: "accepted" },
        { email: "mo@example.com", name: "Mo Haddad", status: "pending" }
      ]
    },
    {
      id: "seed-design",
      title: "Design review",
      start: at3(1, 13 * 60),
      end: at3(1, 14 * 60),
      color: "violet",
      description: "Walk the drag engine's settle springs frame by frame.",
      meetingUrl: "https://meet.google.com/qtr-bxfm-pod",
      attendees: [
        { email: "ryan@example.com", name: "Ryan Patel", status: "accepted" },
        { email: "jules@example.com", name: "Jules Okafor", status: "tentative" },
        { email: "dana@example.com", name: "Dana Ito", status: "declined" },
        { email: "notes@example.com", name: "Design notes", optional: true }
      ]
    },
    {
      id: "seed-deep",
      title: "Deep work",
      start: at3(2, 10 * 60),
      end: at3(2, 11 * 60 + 30),
      color: "emerald",
      busy: false
    },
    {
      id: "seed-interview",
      title: "Interview \u2014 staff eng",
      start: at3(2, 15 * 60),
      end: at3(2, 15 * 60 + 45),
      color: "rose",
      location: "Room 4 \u2014 Blackfriars",
      attendees: [
        { email: "candidate@example.com", name: "Alex Moreau", status: "accepted" },
        { email: "ryan@example.com", name: "Ryan Patel", status: "accepted" }
      ]
    },
    {
      id: "seed-oneone",
      title: "1:1 with Ryan",
      // a custom interval, so the summary reads "Every 2 weeks on Thu"
      rrule: "FREQ=WEEKLY;INTERVAL=2;BYDAY=TH",
      start: at3(3, 9 * 60 + 30),
      end: at3(3, 10 * 60),
      color: "amber",
      attendees: [{ email: "ryan@example.com", name: "Ryan Patel", status: "accepted" }]
    },
    {
      id: "seed-lunch",
      title: "Lunch with Sam",
      start: at3(4, 12 * 60),
      end: at3(4, 13 * 60),
      color: "violet",
      location: "Padella, Borough Market",
      busy: false
    },
    {
      // Thu + Fri: an inclusive two-day span is an EXCLUSIVE end on Saturday
      id: "seed-ooo",
      title: "OOO \u2014 Croatia",
      allDay: true,
      // BYWEEKNO is valid RFC 5545 but outside what the builder can express —
      // seeded deliberately so the read-only "Custom rule" degrade path is
      // visible on first load rather than only in theory
      rrule: "FREQ=YEARLY;BYWEEKNO=32",
      start: dateOnlyAt(w, 3),
      end: dateOnlyAfter(w, 4),
      color: "rose",
      busy: false,
      readOnly: true
    }
  ];
}
var SEED_EVENTS = buildSeedEvents();
var STORAGE_KEY = "kloq:events:v2";
var LEGACY_STORAGE_KEYS = [
  "kloq:events:v1",
  "chrono:events:v2",
  "chrono:events:v1"
];
var LEGACY_STORAGE_KEY = LEGACY_STORAGE_KEYS[0];
var read = (key) => {
  const raw = localStorage.getItem(key);
  return raw ? JSON.parse(raw) : void 0;
};
function localStorageAdapter(key = STORAGE_KEY, legacyKeys = key === STORAGE_KEY ? LEGACY_STORAGE_KEYS : false) {
  const write = (events) => {
    const payload = { v: PAYLOAD_VERSION, events };
    localStorage.setItem(key, JSON.stringify(payload));
  };
  return {
    load() {
      try {
        let result = readPayload(read(key));
        let rescued = false;
        if (result === null && legacyKeys) {
          for (const legacy of legacyKeys) {
            const raw = read(legacy);
            if (raw === void 0) continue;
            result = readPayload(raw);
            if (result !== null) {
              rescued = true;
              break;
            }
          }
        }
        if (result === null) return null;
        if (result.migrated || rescued) {
          try {
            write(result.events);
          } catch {
          }
        }
        return result.events;
      } catch {
        return null;
      }
    },
    save(events) {
      try {
        write(events);
      } catch {
      }
    },
    clear() {
      try {
        localStorage.removeItem(key);
      } catch {
      }
    }
  };
}
var applyPatch = (e, patch) => ({ ...e, ...patch });
function isHistoryCapable(store) {
  return store instanceof InternalStore;
}
var InternalStore = class {
  constructor(seeds, adapter, seam = {}) {
    this.adapter = adapter;
    this.seam = seam;
    this.seeds = seeds;
    this.events = seeds;
  }
  adapter;
  seam;
  events;
  seeds;
  hydrated = false;
  listeners = /* @__PURE__ */ new Set();
  changeListener = null;
  subscribe = (l) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  getSnapshot = () => this.events;
  getServerSnapshot = () => this.seeds;
  get = (id) => this.events.find((e) => e.id === id);
  notify() {
    for (const l of this.listeners) l();
  }
  set(next) {
    this.events = next;
    if (this.adapter) void this.adapter.save(next);
    this.notify();
  }
  /** Run the optimistic seam; on rejection restore `revert` for the ids. */
  commit(change, revert, ids) {
    const p = this.seam.onCommit?.(change);
    if (!p || typeof p.then !== "function") return;
    p.catch(() => {
      this.seam.onReverted?.(ids);
      this.set(revert);
    });
  }
  hydrate() {
    if (this.hydrated || !this.adapter) return;
    this.hydrated = true;
    const result = this.adapter.load();
    const apply = (loaded) => {
      if (loaded) {
        this.events = loaded;
        this.notify();
      }
    };
    if (result && typeof result.then === "function") {
      void result.then(apply).catch(() => {
      });
    } else {
      apply(result);
    }
  }
  reset() {
    const before = this.events;
    if (this.adapter) {
      if (this.adapter.clear) void this.adapter.clear();
      else void this.adapter.save(this.seeds);
    }
    this.events = this.seeds;
    this.notify();
    this.changeListener?.({ type: "reset" }, before, this.events);
    this.seam.onCommit?.({ type: "reset" });
  }
  add(event) {
    const revert = this.events;
    this.set([...this.events, event]);
    this.changeListener?.({ type: "add", event }, revert, this.events);
    this.commit({ type: "add", event }, revert, [event.id]);
  }
  update(id, patch) {
    const prev = this.get(id);
    if (!prev) return;
    const revert = this.events;
    this.set(this.events.map((e) => e.id === id ? applyPatch(e, patch) : e));
    this.changeListener?.({ type: "update", id, patch, prev }, revert, this.events);
    this.commit({ type: "update", id, patch, prev }, revert, [id]);
  }
  remove(id) {
    const event = this.get(id);
    if (!event) return;
    const revert = this.events;
    this.set(this.events.filter((e) => e.id !== id));
    this.changeListener?.({ type: "remove", event }, revert, this.events);
    this.commit({ type: "remove", event }, revert, [id]);
  }
  /* ── history hooks (HistoryCapableStore) ─────────────────────────── */
  setChangeListener(l) {
    this.changeListener = l;
  }
  /** History replay — persists + notifies, but records nothing new. */
  replaceAll(events) {
    this.set(events);
  }
};
function controlledStore(events, onEventsChange, seam = {}) {
  const commit = (change, revert, ids) => {
    const p = seam.onCommit?.(change);
    if (!p || typeof p.then !== "function") return;
    p.catch(() => {
      seam.onReverted?.(ids);
      onEventsChange(revert);
    });
  };
  return {
    subscribe: () => () => {
    },
    getSnapshot: () => events,
    getServerSnapshot: () => events,
    hydrate() {
    },
    reset() {
    },
    get: (id) => events.find((e) => e.id === id),
    add(event) {
      onEventsChange([...events, event]);
      commit({ type: "add", event }, events, [event.id]);
    },
    update(id, patch) {
      const prev = events.find((e) => e.id === id);
      if (!prev) return;
      onEventsChange(events.map((e) => e.id === id ? applyPatch(e, patch) : e));
      commit({ type: "update", id, patch, prev }, events, [id]);
    },
    remove(id) {
      const event = events.find((e) => e.id === id);
      if (!event) return;
      onEventsChange(events.filter((e) => e.id !== id));
      commit({ type: "remove", event }, events, [id]);
    }
  };
}
function useStoreEvents(store) {
  return useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot
  );
}
var counter = 0;
function newEventId() {
  counter += 1;
  return `ev-${Date.now().toString(36)}-${counter}`;
}

// src/calendar/store-context.ts
import { createContext, useContext } from "react";
var StoreContext = createContext(null);
var StoreProvider = StoreContext.Provider;
function useChronoStore() {
  const store = useContext(StoreContext);
  if (!store)
    throw new Error("useChronoStore must be used inside <Kloq>");
  return store;
}

// src/lib/navigation.ts
function stepAnchor(view, date, dir, n) {
  const kind = viewKind(view);
  const from = startOfLocalDay(date);
  switch (kind) {
    case "day":
      return addDays(from, dir);
    case "week":
      return addDays(from, dir * 7);
    case "agenda":
      return addDays(from, dir * AGENDA_DAYS);
    case "month":
      return new Date(from.getFullYear(), from.getMonth() + dir, 1);
    case "days":
    default: {
      const width = Math.max(1, Math.round(n ?? view));
      return addDays(from, dir * width);
    }
  }
}
function todayAnchor(view, now = /* @__PURE__ */ new Date()) {
  const today = startOfLocalDay(now);
  return viewKind(view) === "month" ? new Date(today.getFullYear(), today.getMonth(), 1) : today;
}
function rangeOfView(view) {
  const days = view.days;
  if (!days.length) {
    const now = startOfLocalDay(/* @__PURE__ */ new Date());
    return { start: now, end: now };
  }
  return {
    start: startOfLocalDay(days[0]),
    end: addDays(startOfLocalDay(days[days.length - 1]), 1)
  };
}
var monthYear = (d, locale) => d.toLocaleDateString(locale ?? "en-US", { month: "long", year: "numeric" });
function formatViewTitle(view, locale) {
  const l = locale ?? "en-US";
  const days = view.days;
  if (!days.length) return "";
  if (view.kind === "month" && view.month) return monthYear(view.month, l);
  const first = days[0];
  const last = days[days.length - 1];
  if (days.length === 1)
    return first.toLocaleDateString(l, {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric"
    });
  if (first.getFullYear() === last.getFullYear()) {
    if (first.getMonth() === last.getMonth()) return monthYear(first, l);
    const a2 = first.toLocaleDateString(l, { month: "short" });
    const b2 = last.toLocaleDateString(l, { month: "short" });
    return `${a2} \u2013 ${b2} ${last.getFullYear()}`;
  }
  const a = first.toLocaleDateString(l, { month: "short", year: "numeric" });
  const b = last.toLocaleDateString(l, { month: "short", year: "numeric" });
  return `${a} \u2013 ${b}`;
}
function stepLabel(view, dir) {
  const kind = viewKind(view);
  const unit = kind === "days" ? `${Math.max(1, Math.round(view))} days` : kind === "agenda" ? `${AGENDA_DAYS} days` : kind;
  return `${dir < 0 ? "Previous" : "Next"} ${unit}`;
}

// src/lib/projection.ts
function projectEvents(events, view) {
  const all = [];
  const timed = [];
  const allDay = [];
  if (!view.days.length) return { all, timed, allDay };
  const first = startOfLocalDay(view.days[0]);
  const columnOf = (d) => daysBetween(first, d);
  for (const e of events) {
    const startMs = parseInstant(e.start);
    const endMs = parseInstant(e.end);
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) continue;
    const start = new Date(startMs);
    let placed;
    if (e.allDay) {
      const startCol = columnOf(start);
      const endColExclusive = Math.max(startCol + 1, columnOf(new Date(endMs)));
      const lo = Math.max(0, startCol);
      const hiExclusive = Math.min(view.dayCount, endColExclusive);
      if (hiExclusive <= lo) continue;
      placed = {
        ...e,
        allDay: true,
        dayIndex: lo,
        endDayIndex: hiExclusive - 1,
        startMin: 0,
        endMin: 0,
        segment: { i: 0, n: 1 },
        source: e
      };
      allDay.push(placed);
    } else {
      const col = columnOf(start);
      if (col < 0 || col >= view.dayCount) continue;
      const startMin = minutesOfDate(start);
      const endMin = Math.min(
        DAY_END_HOUR * 60,
        Math.max(startMin, startMin + wallMinutesBetween(e.start, e.end))
      );
      placed = {
        ...e,
        allDay: false,
        dayIndex: col,
        // required, and equal to dayIndex: a placement occupies one column,
        // so nothing downstream has to ask whether it's set
        endDayIndex: col,
        startMin,
        endMin,
        segment: { i: 0, n: 1 },
        source: e
      };
      timed.push(placed);
    }
    all.push(placed);
  }
  return { all, timed, allDay };
}

// src/lib/use-is-client.ts
import { useSyncExternalStore as useSyncExternalStore2 } from "react";
var subscribe = () => () => {
};
var getSnapshot = () => true;
var getServerSnapshot = () => false;
function useIsClient() {
  return useSyncExternalStore2(subscribe, getSnapshot, getServerSnapshot);
}

// src/calendar/agenda-view.tsx
import { useCallback as useCallback2, useRef as useRef3, useState as useState2 } from "react";

// src/lib/month-grid.ts
function compareForDay(a, b) {
  if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
  if (a.startMin !== b.startMin) return a.startMin - b.startMin;
  const t = (a.title || "").localeCompare(b.title || "");
  return t !== 0 ? t : a.id.localeCompare(b.id);
}
function compareForPacking(a, b) {
  const wa = a.endDayIndex - a.dayIndex;
  const wb = b.endDayIndex - b.dayIndex;
  if (wa !== wb) return wb - wa;
  if (a.dayIndex !== b.dayIndex) return a.dayIndex - b.dayIndex;
  return compareForDay(a, b);
}
var clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function layoutMonth(events, { dayCount, slots }) {
  const byDay = Array.from({ length: dayCount }, () => []);
  const overflow = new Array(dayCount).fill(0);
  if (dayCount <= 0) return { chips: [], overflow: [], byDay: [] };
  const spanOf = (e) => {
    const lo = clamp(e.dayIndex, 0, dayCount - 1);
    const hi = clamp(Math.max(e.dayIndex, e.endDayIndex), 0, dayCount - 1);
    if (e.endDayIndex < 0 || e.dayIndex > dayCount - 1) return null;
    return [lo, hi];
  };
  for (const e of events) {
    const span = spanOf(e);
    if (!span) continue;
    for (let d = span[0]; d <= span[1]; d++) byDay[d].push(e);
  }
  for (const list of byDay) list.sort(compareForDay);
  const chips = [];
  if (slots > 0) {
    const taken = Array.from(
      { length: dayCount },
      () => new Array(slots).fill(false)
    );
    for (const e of [...events].sort(compareForPacking)) {
      const span = spanOf(e);
      if (!span) continue;
      const [lo, hi] = span;
      for (let week = Math.floor(lo / 7); week <= Math.floor(hi / 7); week++) {
        const s = Math.max(lo, week * 7);
        const t = Math.min(hi, week * 7 + 6, dayCount - 1);
        if (s > t) continue;
        let slot = -1;
        for (let k = 0; k < slots && slot < 0; k++) {
          let free = true;
          for (let d = s; d <= t && free; d++) free = !taken[d][k];
          if (free) slot = k;
        }
        if (slot < 0) continue;
        for (let d = s; d <= t; d++) taken[d][slot] = true;
        chips.push({
          event: e,
          week,
          startCol: s % 7,
          endCol: t % 7,
          startDay: s,
          endDay: t,
          slot,
          continuesBefore: e.dayIndex < s,
          continuesAfter: Math.max(e.dayIndex, e.endDayIndex) > t
        });
      }
    }
  }
  const coveredCounts = () => {
    const covered2 = new Array(dayCount).fill(0);
    for (const c of chips)
      for (let d = c.startDay; d <= c.endDay; d++) covered2[d]++;
    return covered2;
  };
  for (let guard = chips.length; guard >= 0; guard--) {
    const covered2 = coveredCounts();
    let removed = false;
    for (let d = 0; d < dayCount && !removed; d++) {
      if (byDay[d].length <= covered2[d]) continue;
      const i = chips.findIndex(
        (c) => c.slot === slots - 1 && c.startDay <= d && d <= c.endDay
      );
      if (i < 0) continue;
      chips.splice(i, 1);
      removed = true;
    }
    if (!removed) break;
  }
  const covered = coveredCounts();
  for (let d = 0; d < dayCount; d++)
    overflow[d] = Math.max(0, byDay[d].length - covered[d]);
  return { chips, overflow, byDay };
}
function hiddenOn(layout, day) {
  const shown = /* @__PURE__ */ new Set();
  for (const c of layout.chips)
    if (c.startDay <= day && day <= c.endDay) shown.add(c.event.id);
  return (layout.byDay[day] ?? []).filter((e) => !shown.has(e.id));
}

// src/lib/agenda.ts
function groupAgenda(events, view) {
  const dayCount = Math.min(view.dayCount, view.days.length);
  if (dayCount <= 0) return { days: [], emptyDays: 0 };
  const buckets = Array.from({ length: dayCount }, () => []);
  for (const e of events) {
    const lo = Math.max(0, e.dayIndex);
    const hi = Math.min(dayCount - 1, Math.max(e.dayIndex, e.endDayIndex));
    if (hi < lo) continue;
    for (let d = lo; d <= hi; d++) buckets[d].push(e);
  }
  const days = [];
  let emptyDays = 0;
  for (let d = 0; d < dayCount; d++) {
    if (!buckets[d].length) {
      emptyDays++;
      continue;
    }
    buckets[d].sort(compareForDay);
    days.push({
      dayIndex: d,
      date: view.days[d],
      nameLong: view.namesLong[d] ?? "",
      isToday: d === view.todayIndex,
      entries: buckets[d].map((event) => ({
        event,
        continuesBefore: event.dayIndex < d,
        continuesAfter: Math.max(event.dayIndex, event.endDayIndex) > d
      }))
    });
  }
  return {
    days,
    emptyDays,
    firstDay: view.days[0],
    lastDay: view.days[dayCount - 1]
  };
}

// src/ui/context-menu.tsx
import { ContextMenu as ContextMenuPrimitive } from "@base-ui/react/context-menu";
import { ChevronRightIcon } from "lucide-react";
import { Fragment as Fragment2, jsx as jsx3, jsxs as jsxs2 } from "react/jsx-runtime";
var ContextMenu = ContextMenuPrimitive.Root;
var ContextMenuPortal = ContextMenuPrimitive.Portal;
function ContextMenuTrigger({
  className,
  children,
  ...props
}) {
  return /* @__PURE__ */ jsx3(
    ContextMenuPrimitive.Trigger,
    {
      className,
      "data-slot": "context-menu-trigger",
      ...props,
      children
    }
  );
}
function ContextMenuPopup({
  children,
  className,
  sideOffset = 4,
  align = "center",
  alignOffset,
  side = "bottom",
  anchor,
  portalProps,
  ...props
}) {
  return /* @__PURE__ */ jsx3(ContextMenuPortal, { ...portalProps, children: /* @__PURE__ */ jsx3(
    ContextMenuPrimitive.Positioner,
    {
      align,
      alignOffset,
      anchor,
      className: "z-50",
      "data-slot": "context-menu-positioner",
      side,
      sideOffset,
      children: /* @__PURE__ */ jsx3(
        ContextMenuPrimitive.Popup,
        {
          className: cn(
            "relative flex not-[class*='w-']:min-w-32 origin-(--transform-origin) rounded-lg border bg-popover not-dark:bg-clip-padding shadow-lg/5 outline-none before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)] focus:outline-none dark:before:shadow-[0_-1px_--theme(--color-white/6%)]",
            className
          ),
          "data-slot": "context-menu-popup",
          ...props,
          children: /* @__PURE__ */ jsx3("div", { className: "max-h-(--available-height) w-full overflow-y-auto p-1", children })
        }
      )
    }
  ) });
}
function ContextMenuItem({
  className,
  inset,
  variant = "default",
  ...props
}) {
  return /* @__PURE__ */ jsx3(
    ContextMenuPrimitive.Item,
    {
      className: cn(
        "flex min-h-8 cursor-default select-none items-center gap-2 rounded-sm px-2 py-1 text-base text-foreground outline-none data-disabled:pointer-events-none data-highlighted:bg-accent data-inset:ps-8 data-[variant=destructive]:text-destructive-foreground data-highlighted:text-accent-foreground data-disabled:opacity-64 sm:min-h-7 sm:text-sm [&>svg:not([class*='opacity-'])]:opacity-80 [&>svg:not([class*='size-'])]:size-4.5 sm:[&>svg:not([class*='size-'])]:size-4 [&>svg]:pointer-events-none [&>svg]:-mx-0.5 [&>svg]:shrink-0",
        className
      ),
      "data-inset": inset,
      "data-slot": "context-menu-item",
      "data-variant": variant,
      ...props
    }
  );
}
function ContextMenuRadioGroup(props) {
  return /* @__PURE__ */ jsx3(
    ContextMenuPrimitive.RadioGroup,
    {
      "data-slot": "context-menu-radio-group",
      ...props
    }
  );
}
function ContextMenuRadioItem({
  className,
  children,
  ...props
}) {
  return /* @__PURE__ */ jsxs2(
    ContextMenuPrimitive.RadioItem,
    {
      className: cn(
        "grid min-h-8 in-data-[side=none]:min-w-[calc(var(--anchor-width)+1.25rem)] cursor-default grid-cols-[.75rem_1fr] items-center gap-2 rounded-sm py-1 ps-2 pe-4 text-base text-foreground outline-none data-disabled:pointer-events-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:opacity-64 sm:min-h-7 sm:text-sm [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
        className
      ),
      "data-slot": "context-menu-radio-item",
      ...props,
      children: [
        /* @__PURE__ */ jsx3(ContextMenuPrimitive.RadioItemIndicator, { className: "col-start-1 -ms-0.5", children: /* @__PURE__ */ jsx3(
          "svg",
          {
            "aria-hidden": "true",
            fill: "none",
            height: "24",
            stroke: "currentColor",
            strokeLinecap: "round",
            strokeLinejoin: "round",
            strokeWidth: "2",
            viewBox: "0 0 24 24",
            width: "24",
            xmlns: "http://www.w3.org/2000/svg",
            children: /* @__PURE__ */ jsx3("path", { d: "M5.252 12.7 10.2 18.63 18.748 5.37" })
          }
        ) }),
        /* @__PURE__ */ jsx3("span", { className: "col-start-2", children })
      ]
    }
  );
}
function ContextMenuGroupLabel({
  className,
  inset,
  ...props
}) {
  return /* @__PURE__ */ jsx3(
    ContextMenuPrimitive.GroupLabel,
    {
      className: cn(
        "px-2 py-1.5 font-medium text-muted-foreground text-xs data-inset:ps-9 sm:data-inset:ps-8",
        className
      ),
      "data-inset": inset,
      "data-slot": "context-menu-label",
      ...props
    }
  );
}
function ContextMenuSeparator({
  className,
  ...props
}) {
  return /* @__PURE__ */ jsx3(
    ContextMenuPrimitive.Separator,
    {
      className: cn("mx-2 my-1 h-px bg-border", className),
      "data-slot": "context-menu-separator",
      ...props
    }
  );
}

// src/calendar/event-block.tsx
import { Fragment as Fragment3, jsx as jsx4, jsxs as jsxs3 } from "react/jsx-runtime";
var EVENT_COLORS = {
  blue: {
    tint: "bg-blue-500/12 hover:bg-blue-500/18 dark:bg-blue-400/16 dark:hover:bg-blue-400/22",
    bar: "bg-blue-500 dark:bg-blue-400",
    text: "text-blue-800 dark:text-blue-200",
    solid: "var(--color-blue-500)",
    ring: "ring-blue-500/70 dark:ring-blue-400/70"
  },
  violet: {
    tint: "bg-violet-500/12 hover:bg-violet-500/18 dark:bg-violet-400/16 dark:hover:bg-violet-400/22",
    bar: "bg-violet-500 dark:bg-violet-400",
    text: "text-violet-800 dark:text-violet-200",
    solid: "var(--color-violet-500)",
    ring: "ring-violet-500/70 dark:ring-violet-400/70"
  },
  emerald: {
    tint: "bg-emerald-500/12 hover:bg-emerald-500/18 dark:bg-emerald-400/16 dark:hover:bg-emerald-400/22",
    bar: "bg-emerald-500 dark:bg-emerald-400",
    text: "text-emerald-800 dark:text-emerald-200",
    solid: "var(--color-emerald-500)",
    ring: "ring-emerald-500/70 dark:ring-emerald-400/70"
  },
  amber: {
    tint: "bg-amber-500/14 hover:bg-amber-500/20 dark:bg-amber-400/16 dark:hover:bg-amber-400/22",
    bar: "bg-amber-500 dark:bg-amber-400",
    text: "text-amber-800 dark:text-amber-200",
    solid: "var(--color-amber-500)",
    ring: "ring-amber-500/70 dark:ring-amber-400/70"
  },
  rose: {
    tint: "bg-rose-500/12 hover:bg-rose-500/18 dark:bg-rose-400/16 dark:hover:bg-rose-400/22",
    bar: "bg-rose-500 dark:bg-rose-400",
    text: "text-rose-800 dark:text-rose-200",
    solid: "var(--color-rose-500)",
    ring: "ring-rose-500/70 dark:ring-rose-400/70"
  }
};
var CRAFT_PINS = {
  "seed-standup": "weld",
  "seed-design": "snap-ease",
  "seed-deep": "resize-handle",
  "seed-oneone": "ghost",
  "seed-lunch": "align-guides",
  "seed-interview": "keyboard-spring"
};
function EventBlock({ event, dayCount, dayNamesShort, layout, selected, tabIndex, registerNode, onPointerDown }) {
  const c = EVENT_COLORS[event.color];
  const title = event.title || "Untitled";
  const dayName = dayNamesShort[event.dayIndex] ?? `Day ${event.dayIndex + 1}`;
  const label = `${title}, ${dayName}, ${formatRange(event.startMin, event.endMin)}`;
  const top = minutesToPx(event.startMin);
  const height = minutesToPx(event.endMin - event.startMin);
  const dayPct = 100 / dayCount;
  const slice = dayPct / layout.cols;
  const left = event.dayIndex * dayPct + layout.col * slice;
  const width = slice;
  const compact = height < 40;
  return /* @__PURE__ */ jsxs3(
    "div",
    {
      "data-cal-event": event.id,
      "data-craft": CRAFT_PINS[event.id],
      ref: (node) => registerNode(event.id, node),
      onPointerDown: (e) => onPointerDown(e, event),
      "data-selected": selected || void 0,
      role: "button",
      "aria-pressed": selected,
      "aria-label": label,
      tabIndex: tabIndex ?? (selected ? 0 : -1),
      className: cn(
        "group absolute z-10 flex cursor-grab touch-none select-none flex-col rounded-md pl-2.5 pr-2 outline-none transition-[background-color,box-shadow] duration-150",
        "focus-visible:z-20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
        compact ? "justify-center py-0" : "gap-0.5 py-1.5",
        c.tint,
        c.text,
        selected && cn("z-20 shadow-lg ring-2", c.ring)
      ),
      style: {
        top,
        height: Math.max(height - 2, 14),
        left: `calc(${left}% + 2px)`,
        width: `calc(${width}% - 5px)`
      },
      children: [
        /* @__PURE__ */ jsx4(
          "span",
          {
            "aria-hidden": true,
            className: cn("absolute inset-y-1 left-1 w-0.75 rounded-full", c.bar)
          }
        ),
        /* @__PURE__ */ jsx4(
          "div",
          {
            className: cn(
              "flex min-h-0 flex-1 flex-col overflow-hidden",
              compact ? "justify-center" : "gap-0.5"
            ),
            children: compact ? /* @__PURE__ */ jsxs3("span", { className: "truncate text-xs font-medium leading-none", children: [
              title,
              /* @__PURE__ */ jsx4("span", { className: "ml-1.5 opacity-60", "data-slot": "event-time", children: formatRange(event.startMin, event.endMin) })
            ] }) : /* @__PURE__ */ jsxs3(Fragment3, { children: [
              /* @__PURE__ */ jsx4("span", { className: "truncate text-[13px] font-medium leading-tight", children: title }),
              /* @__PURE__ */ jsx4("span", { className: "truncate text-[11px] leading-tight opacity-60", "data-slot": "event-time", children: formatRange(event.startMin, event.endMin) })
            ] })
          }
        ),
        /* @__PURE__ */ jsx4(
          "div",
          {
            "aria-hidden": true,
            "data-resize-edge": "start",
            className: "absolute -top-1 left-0 right-0 h-2 cursor-ns-resize pointer-coarse:-top-3 pointer-coarse:h-6"
          }
        ),
        /* @__PURE__ */ jsx4(
          "div",
          {
            "aria-hidden": true,
            "data-resize-edge": "end",
            className: "absolute -bottom-1 left-0 right-0 flex h-2 cursor-ns-resize items-center justify-center pointer-coarse:-bottom-3 pointer-coarse:h-6",
            children: /* @__PURE__ */ jsx4(
              "span",
              {
                className: cn(
                  "h-0.75 w-6 rounded-full opacity-0 transition-opacity duration-150 group-hover:opacity-60",
                  c.bar
                )
              }
            )
          }
        )
      ]
    }
  );
}

// src/calendar/event-context-menu.tsx
import {
  CalendarArrowDown,
  CalendarDays,
  CalendarPlus,
  CalendarRange,
  Columns3,
  CopyPlus,
  LocateFixed,
  Pencil,
  Trash2
} from "lucide-react";
import { useEffect as useEffect2, useRef as useRef2, useState } from "react";

// src/lib/ics.ts
var pad = (n) => String(n).padStart(2, "0");
var dateStamp = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
var dateTimeStamp = (d) => `${dateStamp(d)}T${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
var at = (instant, fallback) => {
  const ms = parseInstant(instant);
  return Number.isNaN(ms) ? fallback : new Date(ms);
};
var utcStamp = (d) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
var escapeText = (s) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
var MAX_OCTETS = 75;
var encoder = new TextEncoder();
var octets = (s) => encoder.encode(s).length;
function foldLine(line) {
  if (octets(line) <= MAX_OCTETS) return line;
  const cps = Array.from(line);
  const atoms = [];
  for (let i = 0; i < cps.length; i++) {
    if (cps[i] === "\\" && i + 1 < cps.length) atoms.push(cps[i] + cps[++i]);
    else atoms.push(cps[i]);
  }
  const chunks = [];
  let cur = "";
  let curOctets = 0;
  let limit = MAX_OCTETS;
  for (const atom of atoms) {
    const size = octets(atom);
    if (cur !== "" && curOctets + size > limit) {
      chunks.push(cur);
      cur = "";
      curOctets = 0;
      limit = MAX_OCTETS - 1;
    }
    cur += atom;
    curOctets += size;
  }
  if (cur !== "") chunks.push(cur);
  return chunks.join("\r\n ");
}
function toICS(event, { prodId } = {}) {
  const src = event.source;
  const now = /* @__PURE__ */ new Date();
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//${prodId ?? "kloq"}//EN`,
    "BEGIN:VEVENT",
    `UID:${event.id}@kloq`,
    `DTSTAMP:${utcStamp(now)}`
  ];
  const start = at(src.start, now);
  if (src.allDay) {
    const stored = at(src.end, addDays(start, 1));
    const end = stored.getTime() > start.getTime() ? stored : addDays(start, 1);
    lines.push(
      `DTSTART;VALUE=DATE:${dateStamp(start)}`,
      `DTEND;VALUE=DATE:${dateStamp(end)}`
    );
  } else {
    lines.push(
      `DTSTART:${dateTimeStamp(start)}`,
      `DTEND:${dateTimeStamp(at(src.end, start))}`
    );
  }
  lines.push(`SUMMARY:${escapeText(event.title || "Untitled")}`);
  if (event.description)
    lines.push(`DESCRIPTION:${escapeText(event.description)}`);
  lines.push("END:VEVENT", "END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}
function downloadICS(event, opts = {}) {
  const blob = new Blob([toICS(event, opts)], {
    type: "text/calendar;charset=utf-8"
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${(event.title || "event").replace(/[^\w-]+/g, "-").toLowerCase()}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}

// src/calendar/use-drag-engine.ts
import { useCallback, useEffect, useRef } from "react";
import { flushSync } from "react-dom";
var EDGE_ZONE = 56;
var EDGE_MAX_V = 14;
var EASE = 0.38;
var LABEL_FLIP_H = 28;
var LANE_ROW_H = 22;
function springLinear(stiffness = 380, damping = 30, samples = 40) {
  const stops = [];
  let x = 0;
  let v = 0;
  const dt = 1 / 60;
  const frames = [];
  for (let i = 0; i < 120; i++) {
    const a = stiffness * (1 - x) - damping * v;
    v += a * dt;
    x += v * dt;
    frames.push(x);
    if (Math.abs(1 - x) < 1e-3 && Math.abs(v) < 1e-3) break;
  }
  const step = Math.max(1, Math.floor(frames.length / samples));
  for (let i = 0; i < frames.length; i += step) stops.push(frames[i].toFixed(4));
  stops.push("1");
  return `linear(0, ${stops.join(", ")})`;
}
var SPRING = springLinear();
var SPRING_MS = 320;
var KEYBOARD_SPRING = springLinear(700, 36);
var KEYBOARD_SPRING_MS = 180;
var ALIGN_PX = 4;
function prefersReducedMotion() {
  return typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}
function useDragEngine(opts) {
  const s = useRef({
    drag: null,
    raf: 0,
    pointer: { x: 0, y: 0 },
    lastPointer: { x: 0, y: 0, t: 0 },
    velocity: 0,
    altHeld: false,
    reduced: false
  }).current;
  const optsRef = useRef(opts);
  useEffect(() => {
    optsRef.current = opts;
  });
  const vc = () => optsRef.current.view.dayCount;
  const geom = useCallback(() => {
    const canvas = optsRef.current.canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const colWidth = rect.width / vc();
    return { canvas, rect, colWidth };
  }, []);
  const laneGeom = useCallback(() => {
    const lane = optsRef.current.laneRef.current;
    const rect = lane.getBoundingClientRect();
    const colWidth = rect.width / vc();
    return { lane, rect, colWidth };
  }, []);
  const dayFromX = (x, rect, colWidth) => Math.max(0, Math.min(vc() - 1, Math.floor((x - rect.left) / colWidth)));
  const spanPx = (startDay, endDay, colWidth) => ({
    left: startDay * colWidth + 2,
    width: (endDay - startDay + 1) * colWidth - 5
  });
  const chipStyles = (startDay, endDay) => ({
    left: `calc(${startDay / vc() * 100}% + 2px)`,
    width: `calc(${(endDay - startDay + 1) / vc() * 100}% - 5px)`
  });
  const snapStep = () => s.altHeld ? SNAP_FINE_MIN : SNAP_MIN;
  function trackVelocity(x, y) {
    const now = performance.now();
    const lp = s.lastPointer;
    if (lp.t > 0) {
      const dt = Math.max(1, now - lp.t);
      const dist = Math.hypot(x - lp.x, y - lp.y);
      const inst = dist / dt * 1e3;
      s.velocity = s.velocity * 0.8 + inst * 0.2;
    }
    s.lastPointer = { x, y, t: now };
    s.pointer = { x, y };
  }
  function publish(type, frame) {
    craftBus.emit({ type, frame });
  }
  function endPublish(frame, cancelled) {
    craftBus.emit({ type: "drag:end", frame, cancelled });
  }
  function autoScroll() {
    const scroll = optsRef.current.scrollRef.current;
    if (!scroll) return;
    const r = scroll.getBoundingClientRect();
    const y = s.pointer.y;
    const topD = y - r.top;
    const botD = r.bottom - y;
    if (topD < EDGE_ZONE && topD > -40) {
      const t = 1 - Math.max(0, topD) / EDGE_ZONE;
      scroll.scrollTop -= EDGE_MAX_V * t * t;
    } else if (botD < EDGE_ZONE && botD > -40) {
      const t = 1 - Math.max(0, botD) / EDGE_ZONE;
      scroll.scrollTop += EDGE_MAX_V * t * t;
    }
  }
  function createFrame(d) {
    if (d.mode === "allday") {
      const lo = Math.min(d.dayIndex, d.curDay);
      const hi = Math.max(d.dayIndex, d.curDay);
      return {
        kind: "create",
        id: "draft",
        velocity: s.velocity,
        rect: { x: d.vLeft, y: 0, width: d.vWidth, height: LANE_ROW_H },
        startMin: 0,
        endMin: 0,
        dayIndex: lo,
        endDayIndex: hi,
        pointer: { ...s.pointer }
      };
    }
    const { colWidth } = geom();
    const startMin = pxToMinutes(d.vTop);
    return {
      kind: "create",
      id: "draft",
      velocity: s.velocity,
      rect: { x: d.dayIndex * colWidth, y: d.vTop, width: colWidth, height: d.vHeight },
      startMin: Math.round(startMin),
      endMin: Math.round(startMin + pxToMinutes(d.vHeight)),
      dayIndex: d.dayIndex,
      pointer: { ...s.pointer }
    };
  }
  function createTargets(d) {
    const { rect } = geom();
    const rawY = s.pointer.y - rect.top;
    const step = snapStep();
    const anchorMin = clampMinutes(snapMinutes(pxToMinutes(d.anchorRawY), step));
    const curMin = clampMinutes(snapMinutes(pxToMinutes(rawY), step));
    let startMin = Math.min(anchorMin, curMin);
    let endMin = Math.max(anchorMin, curMin);
    if (endMin - startMin < MIN_EVENT_MIN) {
      if (curMin < anchorMin) startMin = endMin - MIN_EVENT_MIN;
      else endMin = startMin + MIN_EVENT_MIN;
    }
    return { startMin: clampMinutes(startMin), endMin: clampMinutes(endMin), inverted: curMin < anchorMin };
  }
  function renderDraft(d) {
    const draft = optsRef.current.draftRef.current;
    if (!draft) return;
    const { rect: canvasRect, colWidth } = geom();
    d.curDay = dayFromX(s.pointer.x, canvasRect, colWidth);
    if (d.mode === "timed" && d.curDay !== d.dayIndex) promoteDraft(d);
    else if (d.mode === "allday" && d.curDay === d.dayIndex) demoteDraft(d);
    if (d.mode === "allday") {
      renderLaneDraft(d);
      return;
    }
    const t = createTargets(d);
    const targetTop = minutesToPx(t.startMin);
    const targetH = minutesToPx(t.endMin - t.startMin);
    if (s.reduced) {
      d.vTop = targetTop;
      d.vHeight = targetH;
    } else {
      d.vTop += (targetTop - d.vTop) * EASE;
      d.vHeight += (targetH - d.vHeight) * EASE;
      if (Math.abs(targetTop - d.vTop) < 0.5) d.vTop = targetTop;
      if (Math.abs(targetH - d.vHeight) < 0.5) d.vHeight = targetH;
    }
    draft.style.left = `${d.dayIndex * (100 / vc())}%`;
    draft.style.width = `calc(${100 / vc()}% - 5px)`;
    draft.style.translate = `0 ${d.vTop}px`;
    draft.style.height = `${Math.max(6, d.vHeight)}px`;
    const label = draft.querySelector("[data-slot=draft-label]");
    if (label) {
      label.textContent = formatRange(t.startMin, t.endMin);
      const outside = targetH < LABEL_FLIP_H ? t.inverted ? "top" : "bottom" : "";
      if (outside) draft.setAttribute("data-label-outside", outside);
      else draft.removeAttribute("data-label-outside");
    }
  }
  function renderLaneDraft(d) {
    const laneDraft = optsRef.current.laneDraftRef.current;
    if (!laneDraft) return;
    const { colWidth } = laneGeom();
    const anchor = d.kind === "create" ? d.dayIndex : d.anchorDay;
    const lo = Math.min(anchor, d.curDay);
    const hi = Math.max(anchor, d.curDay);
    const t = spanPx(lo, hi, colWidth);
    if (s.reduced) {
      d.vLeft = t.left;
      d.vWidth = t.width;
    } else {
      d.vLeft += (t.left - d.vLeft) * EASE;
      d.vWidth += (t.width - d.vWidth) * EASE;
      if (Math.abs(t.left - d.vLeft) < 0.5) d.vLeft = t.left;
      if (Math.abs(t.width - d.vWidth) < 0.5) d.vWidth = t.width;
    }
    laneDraft.style.left = `${d.vLeft}px`;
    laneDraft.style.width = `${d.vWidth}px`;
    const label = laneDraft.querySelector("[data-slot=draft-label]");
    if (label) label.textContent = formatDaySpan(lo, hi, optsRef.current.view.namesShort);
  }
  function promoteDraft(d) {
    const draft = optsRef.current.draftRef.current;
    const laneDraft = optsRef.current.laneDraftRef.current;
    if (!draft || !laneDraft) return;
    const fromRect = draft.getBoundingClientRect();
    d.mode = "allday";
    draft.setAttribute("hidden", "");
    const { rect: laneRect, colWidth } = laneGeom();
    const lo = Math.min(d.dayIndex, d.curDay);
    const hi = Math.max(d.dayIndex, d.curDay);
    const t = spanPx(lo, hi, colWidth);
    d.vLeft = t.left;
    d.vWidth = t.width;
    laneDraft.style.left = `${t.left}px`;
    laneDraft.style.width = `${t.width}px`;
    laneDraft.removeAttribute("hidden");
    if (!s.reduced) {
      const toRect = {
        x: laneRect.left + t.left,
        y: laneRect.top + 3,
        w: t.width,
        h: LANE_ROW_H
      };
      laneDraft.style.transformOrigin = "top left";
      laneDraft.animate(
        [
          {
            transform: `translate(${fromRect.left - toRect.x}px, ${fromRect.top - toRect.y}px) scale(${fromRect.width / toRect.w}, ${fromRect.height / toRect.h})`
          },
          { transform: "none" }
        ],
        { duration: 200, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }
      );
    }
  }
  function demoteDraft(d) {
    const draft = optsRef.current.draftRef.current;
    const laneDraft = optsRef.current.laneDraftRef.current;
    if (!draft || !laneDraft) return;
    const fromRect = laneDraft.getBoundingClientRect();
    d.mode = "timed";
    laneDraft.setAttribute("hidden", "");
    const t = createTargets(d);
    d.vTop = minutesToPx(t.startMin);
    d.vHeight = minutesToPx(t.endMin - t.startMin);
    draft.style.left = `${d.dayIndex * (100 / vc())}%`;
    draft.style.width = `calc(${100 / vc()}% - 5px)`;
    draft.style.translate = `0 ${d.vTop}px`;
    draft.style.height = `${Math.max(6, d.vHeight)}px`;
    draft.removeAttribute("hidden");
    if (!s.reduced) {
      const toRect = draft.getBoundingClientRect();
      draft.style.transformOrigin = "top left";
      draft.animate(
        [
          {
            transform: `translate(${fromRect.left - toRect.left}px, ${fromRect.top - toRect.top}px) scale(${fromRect.width / Math.max(1, toRect.width)}, ${fromRect.height / Math.max(1, toRect.height)})`
          },
          { transform: "none" }
        ],
        { duration: 200, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }
      );
    }
  }
  const guideEls = useRef([]).current;
  function guideEl(i) {
    const canvas = optsRef.current.canvasRef.current;
    if (!canvas) return null;
    while (guideEls.length <= i) {
      const el = document.createElement("div");
      el.className = "cal-align-guide";
      el.setAttribute("hidden", "");
      el.setAttribute("aria-hidden", "true");
      canvas.appendChild(el);
      guideEls.push(el);
    }
    if (guideEls[i].parentElement !== canvas) canvas.appendChild(guideEls[i]);
    return guideEls[i];
  }
  function showGuides(mins) {
    for (let i = 0; i < 2; i++) {
      const el = guideEl(i);
      if (!el) continue;
      if (i < mins.length) {
        el.style.top = `${minutesToPx(mins[i])}px`;
        el.removeAttribute("hidden");
      } else {
        el.setAttribute("hidden", "");
      }
    }
  }
  function alignCandidates(excludeId) {
    const out = [];
    for (const e of optsRef.current.getTimedEvents()) {
      if (e.id === excludeId) continue;
      out.push(e.startMin, e.endMin);
    }
    return out;
  }
  function nearestAligned(min, candidates) {
    const win = pxToMinutes(ALIGN_PX);
    let best = null;
    let bestD = Infinity;
    for (const c of candidates) {
      const dist = Math.abs(c - min);
      if (dist <= win && dist < bestD) {
        best = c;
        bestD = dist;
      }
    }
    return best;
  }
  function moveFrame(d) {
    const { colWidth } = geom();
    const duration = d.event.endMin - d.event.startMin;
    return {
      kind: "move",
      id: d.event.id,
      velocity: s.velocity,
      rect: {
        x: d.originLeft + d.vDx,
        y: d.originTop + d.vDy,
        width: colWidth,
        height: minutesToPx(duration)
      },
      startMin: d.targetStartMin,
      endMin: d.targetStartMin + duration,
      dayIndex: d.targetDayIndex,
      pointer: { ...s.pointer }
    };
  }
  function moveTargets(d) {
    const { rect, colWidth } = geom();
    const duration = d.event.endMin - d.event.startMin;
    const pointerY = s.pointer.y - rect.top;
    const pointerX = s.pointer.x - rect.left;
    const rawTop = pointerY - d.grabOffsetY;
    const rawStart = pxToMinutes(rawTop);
    let startMin = Math.max(
      0,
      Math.min(DAY_END_HOUR * 60 - duration, snapMinutes(rawStart, SNAP_MIN))
    );
    const candidates = alignCandidates(d.event.id);
    const aStart = nearestAligned(rawStart, candidates);
    const aEnd = nearestAligned(rawStart + duration, candidates);
    if (aStart !== null || aEnd !== null) {
      const dStart = aStart !== null ? Math.abs(aStart - rawStart) : Infinity;
      const dEnd = aEnd !== null ? Math.abs(aEnd - (rawStart + duration)) : Infinity;
      const aligned = dStart <= dEnd ? aStart : aEnd - duration;
      startMin = Math.max(0, Math.min(DAY_END_HOUR * 60 - duration, aligned));
    }
    const guides = [];
    if (candidates.includes(startMin)) guides.push(startMin);
    if (candidates.includes(startMin + duration)) guides.push(startMin + duration);
    showGuides(guides);
    const dayIndex2 = Math.max(0, Math.min(vc() - 1, Math.floor(pointerX / colWidth)));
    d.targetStartMin = startMin;
    d.targetDayIndex = dayIndex2;
    return {
      dx: dayIndex2 * colWidth - d.originLeft,
      dy: minutesToPx(startMin) - d.originTop
    };
  }
  function renderMove(d) {
    const t = moveTargets(d);
    if (s.reduced) {
      d.vDx = t.dx;
      d.vDy = t.dy;
    } else {
      d.vDx += (t.dx - d.vDx) * EASE;
      d.vDy += (t.dy - d.vDy) * EASE;
      if (Math.abs(t.dx - d.vDx) < 0.5) d.vDx = t.dx;
      if (Math.abs(t.dy - d.vDy) < 0.5) d.vDy = t.dy;
    }
    d.node.style.transform = `translate(${d.vDx}px, ${d.vDy}px)`;
    if (d.timeEl) {
      const duration = d.event.endMin - d.event.startMin;
      d.timeEl.textContent = formatRange(d.targetStartMin, d.targetStartMin + duration);
    }
  }
  function resizeFrame(d) {
    const { colWidth } = geom();
    return {
      kind: d.edge === "start" ? "resize-start" : "resize-end",
      id: d.event.id,
      velocity: s.velocity,
      rect: {
        x: d.event.dayIndex * colWidth,
        y: d.vTop,
        width: colWidth,
        height: d.vHeight
      },
      startMin: d.targetStartMin,
      endMin: d.targetEndMin,
      dayIndex: d.event.dayIndex,
      pointer: { ...s.pointer }
    };
  }
  function resizeTargets(d) {
    const { rect } = geom();
    const pointerY = s.pointer.y - rect.top;
    const step = snapStep();
    const raw = pxToMinutes(pointerY);
    let min = clampMinutes(snapMinutes(raw, step));
    const aligned = nearestAligned(raw, alignCandidates(d.event.id));
    if (aligned !== null) min = clampMinutes(aligned);
    if (d.edge === "start") {
      d.targetStartMin = Math.min(min, d.event.endMin - MIN_EVENT_MIN);
      d.targetEndMin = d.event.endMin;
    } else {
      d.targetStartMin = d.event.startMin;
      d.targetEndMin = Math.max(min, d.event.startMin + MIN_EVENT_MIN);
    }
    const movingEdge = d.edge === "start" ? d.targetStartMin : d.targetEndMin;
    showGuides(aligned !== null && aligned === movingEdge ? [movingEdge] : []);
    return {
      top: minutesToPx(d.targetStartMin),
      height: minutesToPx(d.targetEndMin - d.targetStartMin)
    };
  }
  function renderResize(d) {
    const t = resizeTargets(d);
    if (s.reduced) {
      d.vTop = t.top;
      d.vHeight = t.height;
    } else {
      d.vTop += (t.top - d.vTop) * EASE;
      d.vHeight += (t.height - d.vHeight) * EASE;
      if (Math.abs(t.top - d.vTop) < 0.5) d.vTop = t.top;
      if (Math.abs(t.height - d.vHeight) < 0.5) d.vHeight = t.height;
    }
    d.node.style.top = `${d.vTop}px`;
    d.node.style.height = `${Math.max(d.vHeight - 2, 14)}px`;
    if (d.timeEl)
      d.timeEl.textContent = formatRange(d.targetStartMin, d.targetEndMin);
  }
  function laneCreateFrame(d) {
    const lo = Math.min(d.anchorDay, d.curDay);
    const hi = Math.max(d.anchorDay, d.curDay);
    return {
      kind: "create",
      id: "draft",
      velocity: s.velocity,
      rect: { x: d.vLeft, y: 0, width: d.vWidth, height: LANE_ROW_H },
      startMin: 0,
      endMin: 0,
      dayIndex: lo,
      endDayIndex: hi,
      pointer: { ...s.pointer }
    };
  }
  function laneMoveFrame(d) {
    const { colWidth } = laneGeom();
    const span = d.event.endDayIndex - d.event.dayIndex;
    const t = spanPx(d.targetStartDay, d.targetStartDay + span, colWidth);
    return {
      kind: "move",
      id: d.event.id,
      velocity: s.velocity,
      rect: { x: t.left, y: 0, width: t.width, height: LANE_ROW_H },
      startMin: 0,
      endMin: 0,
      dayIndex: d.targetStartDay,
      endDayIndex: d.targetStartDay + span,
      pointer: { ...s.pointer }
    };
  }
  function laneResizeFrame(d) {
    return {
      kind: d.edge === "left" ? "resize-start" : "resize-end",
      id: d.event.id,
      velocity: s.velocity,
      rect: { x: d.vLeft, y: 0, width: d.vWidth, height: LANE_ROW_H },
      startMin: 0,
      endMin: 0,
      dayIndex: d.targetStartDay,
      endDayIndex: d.targetEndDay,
      pointer: { ...s.pointer }
    };
  }
  function renderLaneMove(d) {
    const { rect, colWidth } = laneGeom();
    const span = d.event.endDayIndex - d.event.dayIndex;
    const pointerDay = dayFromX(s.pointer.x, rect, colWidth);
    d.targetStartDay = Math.max(
      0,
      Math.min(vc() - 1 - span, pointerDay - d.grabOffsetDays)
    );
    const dx = (d.targetStartDay - d.event.dayIndex) * colWidth;
    if (s.reduced) d.vDx = dx;
    else {
      d.vDx += (dx - d.vDx) * EASE;
      if (Math.abs(dx - d.vDx) < 0.5) d.vDx = dx;
    }
    d.node.style.transform = `translateX(${d.vDx}px)`;
  }
  function renderLaneResize(d) {
    const { rect, colWidth } = laneGeom();
    const pointerDay = dayFromX(s.pointer.x, rect, colWidth);
    if (d.edge === "left") {
      d.targetStartDay = Math.min(pointerDay, d.event.endDayIndex);
      d.targetEndDay = d.event.endDayIndex;
    } else {
      d.targetStartDay = d.event.dayIndex;
      d.targetEndDay = Math.max(pointerDay, d.event.dayIndex);
    }
    const t = spanPx(d.targetStartDay, d.targetEndDay, colWidth);
    if (s.reduced) {
      d.vLeft = t.left;
      d.vWidth = t.width;
    } else {
      d.vLeft += (t.left - d.vLeft) * EASE;
      d.vWidth += (t.width - d.vWidth) * EASE;
      if (Math.abs(t.left - d.vLeft) < 0.5) d.vLeft = t.left;
      if (Math.abs(t.width - d.vWidth) < 0.5) d.vWidth = t.width;
    }
    d.node.style.left = `${d.vLeft}px`;
    d.node.style.width = `${d.vWidth}px`;
  }
  function tick() {
    const d = s.drag;
    if (!d) return;
    const inLane = d.kind === "lane-create" || d.kind === "lane-move" || d.kind === "lane-resize" || d.kind === "create" && d.mode === "allday";
    if (d.moved && !inLane) autoScroll();
    s.velocity *= 0.92;
    if (d.moved) {
      if (d.kind === "create") {
        renderDraft(d);
        publish("drag:frame", createFrame(d));
      } else if (d.kind === "move") {
        renderMove(d);
        publish("drag:frame", moveFrame(d));
      } else if (d.kind === "resize") {
        renderResize(d);
        publish("drag:frame", resizeFrame(d));
      } else if (d.kind === "lane-create") {
        const { rect, colWidth } = laneGeom();
        d.curDay = dayFromX(s.pointer.x, rect, colWidth);
        renderLaneDraft(d);
        publish("drag:frame", laneCreateFrame(d));
      } else if (d.kind === "lane-move") {
        renderLaneMove(d);
        publish("drag:frame", laneMoveFrame(d));
      } else {
        renderLaneResize(d);
        publish("drag:frame", laneResizeFrame(d));
      }
    }
    s.raf = requestAnimationFrame(tick);
  }
  function startLoop() {
    cancelAnimationFrame(s.raf);
    s.raf = requestAnimationFrame(tick);
  }
  function stopLoop() {
    cancelAnimationFrame(s.raf);
    s.raf = 0;
  }
  const onCanvasPointerDown = useCallback((e) => {
    if (e.button !== 0 || e.ctrlKey || s.drag) return;
    if (e.target.closest("[data-cal-event]")) return;
    const { rect } = geom();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    s.reduced = prefersReducedMotion();
    s.velocity = 0;
    s.lastPointer = { x: e.clientX, y: e.clientY, t: 0 };
    s.pointer = { x: e.clientX, y: e.clientY };
    s.altHeld = e.altKey;
    const colWidth = rect.width / vc();
    const day = dayFromX(e.clientX, rect, colWidth);
    const d = {
      kind: "create",
      pointerId: e.pointerId,
      captureEl: el,
      downX: e.clientX,
      downY: e.clientY,
      dayIndex: day,
      anchorRawY: e.clientY - rect.top,
      moved: false,
      mode: "timed",
      curDay: day,
      vTop: 0,
      vHeight: 0,
      vLeft: 0,
      vWidth: 0
    };
    s.drag = d;
    startLoop();
  }, []);
  const onLanePointerDown = useCallback((e) => {
    if (e.button !== 0 || e.ctrlKey || s.drag) return;
    if (e.target.closest("[data-cal-event]")) return;
    const { rect, colWidth } = laneGeom();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    s.reduced = prefersReducedMotion();
    s.velocity = 0;
    s.lastPointer = { x: e.clientX, y: e.clientY, t: 0 };
    s.pointer = { x: e.clientX, y: e.clientY };
    s.altHeld = e.altKey;
    const day = dayFromX(e.clientX, rect, colWidth);
    const d = {
      kind: "lane-create",
      pointerId: e.pointerId,
      captureEl: el,
      downX: e.clientX,
      downY: e.clientY,
      anchorDay: day,
      curDay: day,
      moved: false,
      vLeft: 0,
      vWidth: 0
    };
    s.drag = d;
    startLoop();
  }, []);
  const onEventPointerDown = useCallback((e, event) => {
    if (e.button !== 0 || e.ctrlKey || s.drag) return;
    if (event.readOnly) {
      e.stopPropagation();
      const el = e.currentTarget;
      const downX = e.clientX;
      const downY = e.clientY;
      const onUp = (ev) => {
        el.removeEventListener("pointerup", onUp);
        el.removeEventListener("pointercancel", onUp);
        if (ev.type !== "pointerup") return;
        if (Math.hypot(ev.clientX - downX, ev.clientY - downY) < DRAG_THRESHOLD_PX)
          optsRef.current.openEditor(event.id);
      };
      el.addEventListener("pointerup", onUp);
      el.addEventListener("pointercancel", onUp);
      return;
    }
    e.stopPropagation();
    const node = e.currentTarget;
    node.setPointerCapture(e.pointerId);
    const { rect } = geom();
    s.reduced = prefersReducedMotion();
    s.velocity = 0;
    s.lastPointer = { x: e.clientX, y: e.clientY, t: 0 };
    s.pointer = { x: e.clientX, y: e.clientY };
    s.altHeld = e.altKey;
    if (event.allDay) {
      const laneEdge = e.target.closest("[data-lane-edge]")?.dataset.laneEdge;
      const { rect: rect2, colWidth: colWidth2 } = laneGeom();
      if (laneEdge) {
        const t = spanPx(event.dayIndex, event.endDayIndex, colWidth2);
        const d2 = {
          kind: "lane-resize",
          edge: laneEdge,
          pointerId: e.pointerId,
          captureEl: node,
          downX: e.clientX,
          downY: e.clientY,
          event,
          node,
          moved: false,
          cancelled: false,
          vLeft: t.left,
          vWidth: t.width,
          targetStartDay: event.dayIndex,
          targetEndDay: event.endDayIndex
        };
        s.drag = d2;
      } else {
        const d2 = {
          kind: "lane-move",
          pointerId: e.pointerId,
          captureEl: node,
          downX: e.clientX,
          downY: e.clientY,
          event,
          node,
          ghost: null,
          grabOffsetDays: dayFromX(e.clientX, rect2, colWidth2) - event.dayIndex,
          moved: false,
          cancelled: false,
          vDx: 0,
          targetStartDay: event.dayIndex
        };
        s.drag = d2;
      }
      startLoop();
      return;
    }
    const edge = e.target.closest("[data-resize-edge]")?.dataset.resizeEdge;
    if (edge) {
      const d2 = {
        kind: "resize",
        edge,
        pointerId: e.pointerId,
        captureEl: node,
        downX: e.clientX,
        downY: e.clientY,
        event,
        node,
        timeEl: node.querySelector("[data-slot=event-time]"),
        moved: false,
        cancelled: false,
        vTop: minutesToPx(event.startMin),
        vHeight: minutesToPx(event.endMin - event.startMin),
        targetStartMin: event.startMin,
        targetEndMin: event.endMin
      };
      s.drag = d2;
      startLoop();
      return;
    }
    const colWidth = rect.width / vc();
    const originTop = minutesToPx(event.startMin);
    const originLeft = event.dayIndex * colWidth;
    const d = {
      kind: "move",
      pointerId: e.pointerId,
      captureEl: node,
      downX: e.clientX,
      downY: e.clientY,
      event,
      node,
      ghost: null,
      timeEl: node.querySelector("[data-slot=event-time]"),
      originTop,
      originLeft,
      grabOffsetY: e.clientY - rect.top - originTop,
      moved: false,
      cancelled: false,
      dup: false,
      vDx: 0,
      vDy: 0,
      targetDayIndex: event.dayIndex,
      targetStartMin: event.startMin
    };
    s.drag = d;
    startLoop();
  }, []);
  function engage(d) {
    d.moved = true;
    if (d.kind === "create") {
      const draft = optsRef.current.draftRef.current;
      if (draft) {
        const t = createTargets(d);
        d.vTop = minutesToPx(t.startMin);
        d.vHeight = minutesToPx(t.endMin - t.startMin);
        draft.removeAttribute("hidden");
      }
      publish("drag:start", createFrame(d));
    } else if (d.kind === "lane-create") {
      const laneDraft = optsRef.current.laneDraftRef.current;
      if (laneDraft) {
        const { colWidth } = laneGeom();
        const t = spanPx(d.anchorDay, d.anchorDay, colWidth);
        d.vLeft = t.left;
        d.vWidth = t.width;
        laneDraft.style.left = `${t.left}px`;
        laneDraft.style.width = `${t.width}px`;
        laneDraft.removeAttribute("hidden");
      }
      publish("drag:start", laneCreateFrame(d));
    } else if (d.kind === "lane-resize") {
      d.node.setAttribute("data-resizing", "");
      document.body.setAttribute("data-cal-resizing", "");
      publish("drag:start", laneResizeFrame(d));
    } else if (d.kind === "lane-move") {
      const node = d.node;
      const ghost = node.cloneNode(true);
      ghost.removeAttribute("data-cal-event");
      ghost.setAttribute("data-cal-ghost", "");
      ghost.style.pointerEvents = "none";
      ghost.style.opacity = "0.4";
      node.parentElement?.insertBefore(ghost, node);
      d.ghost = ghost;
      node.setAttribute("data-dragging", "");
      document.body.setAttribute("data-cal-grabbing", "");
      publish("drag:start", laneMoveFrame(d));
    } else if (d.kind === "resize") {
      d.node.setAttribute("data-resizing", "");
      document.body.setAttribute("data-cal-resizing", "");
      publish("drag:start", resizeFrame(d));
    } else {
      const node = d.node;
      const ghost = node.cloneNode(true);
      ghost.removeAttribute("data-cal-event");
      ghost.setAttribute("data-cal-ghost", "");
      ghost.style.pointerEvents = "none";
      ghost.style.opacity = "0.4";
      node.parentElement?.insertBefore(ghost, node);
      d.ghost = ghost;
      node.setAttribute("data-dragging", "");
      document.body.setAttribute("data-cal-grabbing", "");
      if (s.altHeld) setDup(d, true);
      publish("drag:start", moveFrame(d));
    }
  }
  function setDup(d, dup) {
    if (d.dup === dup) return;
    d.dup = dup;
    if (d.ghost) d.ghost.style.opacity = dup ? "1" : "0.4";
    if (dup) {
      d.node.setAttribute("data-duplicating", "");
      document.body.setAttribute("data-cal-duplicating", "");
    } else {
      d.node.removeAttribute("data-duplicating");
      document.body.removeAttribute("data-cal-duplicating");
    }
  }
  function cleanup(d) {
    stopLoop();
    s.drag = null;
    showGuides([]);
    document.body.removeAttribute("data-cal-grabbing");
    document.body.removeAttribute("data-cal-resizing");
    document.body.removeAttribute("data-cal-duplicating");
    try {
      d.captureEl.releasePointerCapture(d.pointerId);
    } catch {
    }
  }
  function finishCreate(d, commit) {
    const draft = optsRef.current.draftRef.current;
    const laneDraft = optsRef.current.laneDraftRef.current;
    if (d.mode === "allday") {
      const frame2 = createFrame(d);
      const lo = Math.min(d.dayIndex, d.curDay);
      const hi = Math.max(d.dayIndex, d.curDay);
      cleanup(d);
      if (!commit) {
        laneDraft?.setAttribute("hidden", "");
        draft?.setAttribute("hidden", "");
        endPublish(frame2, true);
        return;
      }
      const id2 = optsRef.current.commitCreate({
        dayIndex: lo,
        endDayIndex: hi,
        startMin: 0,
        endMin: 0,
        allDay: true
      });
      endPublish(frame2, false);
      requestAnimationFrame(
        () => requestAnimationFrame(() => {
          laneDraft?.setAttribute("hidden", "");
          optsRef.current.openEditor(id2);
        })
      );
      return;
    }
    const t = createTargets(d);
    const frame = createFrame(d);
    cleanup(d);
    if (!commit || t.endMin - t.startMin < MIN_EVENT_MIN) {
      draft?.setAttribute("hidden", "");
      endPublish(frame, true);
      if (!d.moved) optsRef.current.onCanvasClick?.();
      return;
    }
    const id = optsRef.current.commitCreate({
      dayIndex: d.dayIndex,
      startMin: t.startMin,
      endMin: t.endMin
    });
    endPublish(frame, false);
    requestAnimationFrame(
      () => requestAnimationFrame(() => {
        draft?.setAttribute("hidden", "");
        optsRef.current.openEditor(id);
      })
    );
  }
  function finishLaneCreate(d, commit) {
    const laneDraft = optsRef.current.laneDraftRef.current;
    const frame = laneCreateFrame(d);
    const lo = Math.min(d.anchorDay, d.curDay);
    const hi = Math.max(d.anchorDay, d.curDay);
    cleanup(d);
    if (!commit || !d.moved) {
      laneDraft?.setAttribute("hidden", "");
      endPublish(frame, true);
      if (!d.moved) optsRef.current.onCanvasClick?.();
      return;
    }
    const id = optsRef.current.commitCreate({
      dayIndex: lo,
      endDayIndex: hi,
      startMin: 0,
      endMin: 0,
      allDay: true
    });
    endPublish(frame, false);
    requestAnimationFrame(
      () => requestAnimationFrame(() => {
        laneDraft?.setAttribute("hidden", "");
        optsRef.current.openEditor(id);
      })
    );
  }
  function finishLaneMove(d, cancelled) {
    const node = d.node;
    const frame = laneMoveFrame(d);
    cleanup(d);
    const done = () => {
      node.removeAttribute("data-dragging");
      d.ghost?.remove();
    };
    if (cancelled) {
      endPublish(frame, true);
      if (s.reduced) {
        node.style.transform = "";
        done();
        return;
      }
      const anim2 = node.animate(
        [{ transform: `translateX(${d.vDx}px)` }, { transform: "translateX(0px)" }],
        { duration: SPRING_MS, easing: SPRING }
      );
      anim2.onfinish = () => {
        node.style.transform = "";
        done();
      };
      return;
    }
    const { colWidth } = laneGeom();
    const span = d.event.endDayIndex - d.event.dayIndex;
    const finalDx = (d.targetStartDay - d.event.dayIndex) * colWidth;
    const commit = () => {
      flushSync(
        () => optsRef.current.commitSpan(d.event.id, {
          dayIndex: d.targetStartDay,
          endDayIndex: d.targetStartDay + span
        })
      );
      node.style.transform = "";
      done();
    };
    endPublish(frame, false);
    if (s.reduced || Math.abs(finalDx - d.vDx) < 1) {
      commit();
      return;
    }
    const anim = node.animate(
      [{ transform: `translateX(${d.vDx}px)` }, { transform: `translateX(${finalDx}px)` }],
      { duration: SPRING_MS * 0.6, easing: SPRING }
    );
    anim.onfinish = commit;
  }
  function finishLaneResize(d, cancelled) {
    const node = d.node;
    const frame = laneResizeFrame(d);
    cleanup(d);
    const done = () => node.removeAttribute("data-resizing");
    const restore = (startDay, endDay) => {
      const cs = chipStyles(startDay, endDay);
      node.style.left = cs.left;
      node.style.width = cs.width;
    };
    if (!d.moved) {
      endPublish(frame, true);
      done();
      return;
    }
    if (cancelled) {
      endPublish(frame, true);
      const { colWidth: colWidth2 } = laneGeom();
      const orig = spanPx(d.event.dayIndex, d.event.endDayIndex, colWidth2);
      if (s.reduced) {
        restore(d.event.dayIndex, d.event.endDayIndex);
        done();
        return;
      }
      const anim2 = node.animate(
        [
          { left: `${d.vLeft}px`, width: `${d.vWidth}px` },
          { left: `${orig.left}px`, width: `${orig.width}px` }
        ],
        { duration: SPRING_MS, easing: SPRING }
      );
      anim2.onfinish = () => {
        restore(d.event.dayIndex, d.event.endDayIndex);
        done();
      };
      return;
    }
    const { colWidth } = laneGeom();
    const final = spanPx(d.targetStartDay, d.targetEndDay, colWidth);
    const commit = () => {
      flushSync(
        () => optsRef.current.commitSpan(d.event.id, {
          dayIndex: d.targetStartDay,
          endDayIndex: d.targetEndDay
        })
      );
      restore(d.targetStartDay, d.targetEndDay);
      done();
    };
    endPublish(frame, false);
    if (s.reduced || Math.abs(final.left - d.vLeft) < 1 && Math.abs(final.width - d.vWidth) < 1) {
      commit();
      return;
    }
    const anim = node.animate(
      [
        { left: `${d.vLeft}px`, width: `${d.vWidth}px` },
        { left: `${final.left}px`, width: `${final.width}px` }
      ],
      { duration: SPRING_MS * 0.6, easing: SPRING }
    );
    anim.onfinish = commit;
  }
  function finishMove(d, cancelled) {
    const node = d.node;
    const frame = moveFrame(d);
    cleanup(d);
    const done = () => {
      node.removeAttribute("data-dragging");
      node.removeAttribute("data-duplicating");
      d.ghost?.remove();
    };
    if (d.dup && !cancelled && d.moved) {
      const { colWidth: colWidth2 } = geom();
      const finalDx2 = d.targetDayIndex * colWidth2 - d.originLeft;
      const finalDy2 = minutesToPx(d.targetStartMin) - d.originTop;
      const commit2 = () => {
        flushSync(
          () => optsRef.current.commitDuplicate(d.event.id, {
            dayIndex: d.targetDayIndex,
            startMin: d.targetStartMin
          })
        );
        node.style.transform = "";
        if (d.timeEl)
          d.timeEl.textContent = formatRange(d.event.startMin, d.event.endMin);
        done();
      };
      endPublish(frame, false);
      if (s.reduced || Math.abs(finalDx2 - d.vDx) < 1 && Math.abs(finalDy2 - d.vDy) < 1) {
        commit2();
        return;
      }
      const anim2 = node.animate(
        [
          { transform: `translate(${d.vDx}px, ${d.vDy}px)` },
          { transform: `translate(${finalDx2}px, ${finalDy2}px)` }
        ],
        { duration: SPRING_MS * 0.6, easing: SPRING }
      );
      anim2.onfinish = commit2;
      return;
    }
    if (cancelled) {
      const from = `translate(${d.vDx}px, ${d.vDy}px)`;
      const restoreLabel = () => {
        if (d.timeEl)
          d.timeEl.textContent = formatRange(d.event.startMin, d.event.endMin);
      };
      endPublish(frame, true);
      if (s.reduced) {
        node.style.transform = "";
        restoreLabel();
        done();
        return;
      }
      const anim2 = node.animate(
        [{ transform: from }, { transform: "translate(0px, 0px)" }],
        { duration: SPRING_MS, easing: SPRING }
      );
      anim2.onfinish = () => {
        node.style.transform = "";
        restoreLabel();
        done();
      };
      return;
    }
    const { colWidth } = geom();
    const finalDx = d.targetDayIndex * colWidth - d.originLeft;
    const finalDy = minutesToPx(d.targetStartMin) - d.originTop;
    const commit = () => {
      flushSync(
        () => optsRef.current.commitMove(d.event.id, {
          dayIndex: d.targetDayIndex,
          startMin: d.targetStartMin
        })
      );
      node.style.transform = "";
      done();
    };
    endPublish(frame, false);
    if (s.reduced || Math.abs(finalDx - d.vDx) < 1 && Math.abs(finalDy - d.vDy) < 1) {
      commit();
      return;
    }
    const anim = node.animate(
      [
        { transform: `translate(${d.vDx}px, ${d.vDy}px)` },
        { transform: `translate(${finalDx}px, ${finalDy}px)` }
      ],
      { duration: SPRING_MS * 0.6, easing: SPRING }
    );
    anim.onfinish = commit;
  }
  function finishResize(d, cancelled) {
    const node = d.node;
    const frame = resizeFrame(d);
    cleanup(d);
    const done = () => node.removeAttribute("data-resizing");
    const restore = (startMin, endMin) => {
      node.style.top = `${minutesToPx(startMin)}px`;
      node.style.height = `${Math.max(minutesToPx(endMin - startMin) - 2, 14)}px`;
      if (d.timeEl) d.timeEl.textContent = formatRange(startMin, endMin);
    };
    if (!d.moved) {
      endPublish(frame, true);
      done();
      return;
    }
    if (cancelled) {
      endPublish(frame, true);
      const origTop = minutesToPx(d.event.startMin);
      const origH = Math.max(minutesToPx(d.event.endMin - d.event.startMin) - 2, 14);
      if (s.reduced) {
        restore(d.event.startMin, d.event.endMin);
        done();
        return;
      }
      const anim2 = node.animate(
        [
          { top: `${d.vTop}px`, height: `${Math.max(d.vHeight - 2, 14)}px` },
          { top: `${origTop}px`, height: `${origH}px` }
        ],
        { duration: SPRING_MS, easing: SPRING }
      );
      anim2.onfinish = () => {
        restore(d.event.startMin, d.event.endMin);
        done();
      };
      return;
    }
    const finalTop = minutesToPx(d.targetStartMin);
    const finalH = Math.max(minutesToPx(d.targetEndMin - d.targetStartMin) - 2, 14);
    const commit = () => {
      flushSync(
        () => optsRef.current.commitResize(d.event.id, {
          startMin: d.targetStartMin,
          endMin: d.targetEndMin
        })
      );
      restore(d.targetStartMin, d.targetEndMin);
      done();
    };
    endPublish(frame, false);
    if (s.reduced || Math.abs(finalTop - d.vTop) < 1 && Math.abs(finalH - (d.vHeight - 2)) < 1) {
      commit();
      return;
    }
    const anim = node.animate(
      [
        { top: `${d.vTop}px`, height: `${Math.max(d.vHeight - 2, 14)}px` },
        { top: `${finalTop}px`, height: `${finalH}px` }
      ],
      { duration: SPRING_MS * 0.6, easing: SPRING }
    );
    anim.onfinish = commit;
  }
  useEffect(() => {
    function onMove(e) {
      const d = s.drag;
      if (!d || e.pointerId !== d.pointerId) return;
      s.altHeld = e.altKey;
      trackVelocity(e.clientX, e.clientY);
      if (!d.moved) {
        const dist = Math.hypot(e.clientX - d.downX, e.clientY - d.downY);
        if (dist >= DRAG_THRESHOLD_PX) engage(d);
      }
    }
    function onUp(e) {
      const d = s.drag;
      if (!d || e.pointerId !== d.pointerId) return;
      if (d.kind === "create") {
        finishCreate(d, d.moved);
      } else if (d.kind === "lane-create") {
        finishLaneCreate(d, d.moved);
      } else if (d.kind === "resize") {
        const wasClick = !d.moved;
        finishResize(d, d.cancelled);
        if (wasClick) optsRef.current.openEditor(d.event.id);
      } else if (d.kind === "lane-resize") {
        const wasClick = !d.moved;
        finishLaneResize(d, d.cancelled);
        if (wasClick) optsRef.current.openEditor(d.event.id);
      } else if (d.kind === "lane-move") {
        const wasClick = !d.moved;
        finishLaneMove(d, d.cancelled || !d.moved);
        if (wasClick) optsRef.current.openEditor(d.event.id);
      } else {
        const wasClick = !d.moved;
        finishMove(d, d.cancelled || !d.moved);
        if (wasClick) optsRef.current.openEditor(d.event.id);
      }
    }
    function cancelDrag(d) {
      if (d.kind === "create") finishCreate(d, false);
      else if (d.kind === "lane-create") finishLaneCreate(d, false);
      else if (d.kind === "resize") finishResize(d, true);
      else if (d.kind === "lane-resize") finishLaneResize(d, true);
      else if (d.kind === "lane-move") finishLaneMove(d, true);
      else finishMove(d, true);
    }
    function onCancel(e) {
      const d = s.drag;
      if (!d || e.pointerId !== d.pointerId) return;
      cancelDrag(d);
    }
    function onKey(e) {
      const d = s.drag;
      if (e.key === "Alt") {
        s.altHeld = e.type === "keydown";
        if (d?.kind === "move" && d.moved) setDup(d, s.altHeld);
      }
      if (!d) return;
      if (e.key === "Escape" && e.type === "keydown") {
        e.preventDefault();
        e.stopImmediatePropagation();
        cancelDrag(d);
      }
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey, { capture: true });
    window.addEventListener("keyup", onKey, { capture: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey, { capture: true });
      window.removeEventListener("keyup", onKey, { capture: true });
      stopLoop();
    };
  }, []);
  return { onCanvasPointerDown, onEventPointerDown, onLanePointerDown };
}

// src/calendar/event-context-menu.tsx
import { Fragment as Fragment4, jsx as jsx5, jsxs as jsxs4 } from "react/jsx-runtime";
var NEW_EVENT_MIN = 30;
var COLOR_KEYS = Object.keys(EVENT_COLORS);
var POPUP_MOTION = "min-w-52 motion-safe:transition-[scale,opacity] motion-safe:duration-150 motion-safe:ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-safe:data-starting-style:scale-95 motion-safe:data-starting-style:opacity-0 motion-safe:data-ending-style:scale-95 motion-safe:data-ending-style:opacity-0";
var clamp2 = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function fallbackDays(dayCount, todayIndex) {
  const today = /* @__PURE__ */ new Date();
  today.setHours(0, 0, 0, 0);
  const offset = todayIndex >= 0 ? todayIndex : (today.getDay() + 6) % 7;
  return Array.from({ length: dayCount }, (_, i) => {
    const d = new Date(today);
    d.setDate(today.getDate() + i - offset);
    return d;
  });
}
function useCalendarContextMenu({
  hostRef,
  events,
  dayCount,
  allDay = false
}) {
  const pending = useRef2(null);
  const [target, setTarget] = useState(null);
  const [open, setOpen] = useState(false);
  const onContextMenuCapture = (e) => {
    pending.current = null;
    const host = hostRef.current;
    if (!host) return;
    const node = e.target?.closest?.(
      "[data-cal-event]"
    );
    const id = node?.dataset.calEvent;
    if (id) {
      const event = events.find((ev) => ev.id === id);
      if (event) pending.current = { kind: "event", event };
      return;
    }
    const rect = host.getBoundingClientRect();
    const col = clamp2(
      Math.floor((e.clientX - rect.left) / rect.width * dayCount),
      0,
      dayCount - 1
    );
    if (allDay) {
      pending.current = { kind: "slot", col, startMin: 0, allDay: true };
      return;
    }
    const startMin = clamp2(
      snapMinutes(pxToMinutes(e.clientY - rect.top), SNAP_MIN),
      0,
      DAY_END_HOUR * 60 - NEW_EVENT_MIN
    );
    pending.current = { kind: "slot", col, startMin, allDay: false };
  };
  const onOpenChange = (next) => {
    if (next && !pending.current) return;
    if (next) setTarget(pending.current);
    setOpen(next);
  };
  const close = () => setOpen(false);
  return { open, onOpenChange, close, target, onContextMenuCapture };
}
var reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
var findNode = (host, id) => host?.querySelector(`[data-cal-event="${CSS.escape(id)}"]`) ?? null;
function popIn(host, id) {
  requestAnimationFrame(
    () => requestAnimationFrame(() => {
      const node = findNode(host, id);
      if (!node || reducedMotion()) return;
      node.animate(
        [
          { opacity: 0, transform: "scale(0.92)" },
          { opacity: 1, transform: "none" }
        ],
        { duration: KEYBOARD_SPRING_MS, easing: KEYBOARD_SPRING }
      );
    })
  );
}
function paintColor(node, from, to) {
  if (from === to) return () => {
  };
  const f = EVENT_COLORS[from];
  const t = EVENT_COLORS[to];
  const undos = [];
  const swap = (el, a, b) => {
    const remove = a.split(" ").filter((c) => c && el.classList.contains(c));
    if (!remove.length) return;
    const add = b.split(" ").filter(Boolean);
    el.classList.remove(...remove);
    el.classList.add(...add);
    undos.push(() => {
      el.classList.remove(...add);
      el.classList.add(...remove);
    });
  };
  swap(node, f.tint, t.tint);
  swap(node, f.text, t.text);
  swap(node, f.ring, t.ring);
  node.querySelectorAll("span").forEach(
    (el) => swap(el, f.bar, t.bar)
  );
  return () => {
    for (const undo of undos) undo();
  };
}
function springScrollTo(scroller, target) {
  const to = clamp2(target, 0, scroller.scrollHeight - scroller.clientHeight);
  if (reducedMotion()) {
    scroller.scrollTop = to;
    return;
  }
  let x = scroller.scrollTop;
  let v = 0;
  const stiffness = 170;
  const damping = 26;
  let last = performance.now();
  const step = (t) => {
    const dt = Math.min(0.032, (t - last) / 1e3);
    last = t;
    v += (stiffness * (to - x) - damping * v) * dt;
    x += v * dt;
    if (Math.abs(to - x) < 0.5 && Math.abs(v) < 0.5) {
      scroller.scrollTop = to;
      return;
    }
    scroller.scrollTop = x;
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function scrollParent(el) {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight)
      return p;
  }
  return null;
}
function Hint({ keys }) {
  return /* @__PURE__ */ jsx5("span", { className: "ms-auto flex shrink-0 items-center gap-1 ps-4", children: keys.map((k, i) => /* @__PURE__ */ jsx5(Kbd, { children: k }, i)) });
}
function EventContextMenu({
  event,
  selected,
  host,
  days,
  onSelect,
  close
}) {
  const store = useChronoStore();
  const restore = useRef2(null);
  const [active, setActive] = useState(event.color);
  const clearPreview = () => {
    restore.current?.();
    restore.current = null;
  };
  useEffect2(
    () => () => {
      restore.current?.();
      restore.current = null;
    },
    []
  );
  const preview = (color2) => {
    setActive(color2);
    clearPreview();
    const node = findNode(host.current, event.id);
    if (node) restore.current = paintColor(node, event.color, color2);
  };
  const commitColor = (color2) => {
    restore.current = null;
    if (color2 !== event.color) store.update(event.id, { color: color2 });
    close();
  };
  const duplicate = () => {
    const id = newEventId();
    const src = event.source;
    if (src.allDay) {
      store.add({ ...src, id });
    } else {
      const duration = wallMinutesBetween(src.start, src.end);
      const startMin = event.endMin + duration <= DAY_END_HOUR * 60 ? event.endMin : event.startMin;
      const start = instantAt({ days }, event.dayIndex, startMin);
      store.add({ ...src, id, start, end: instantPlus(start, duration) });
    }
    popIn(host.current, id);
    onSelect?.(id);
  };
  const copyICS = () => {
    const ics = toICS(event);
    void navigator.clipboard?.writeText(ics).catch(() => {
    });
  };
  const remove = () => {
    const node = findNode(host.current, event.id);
    const drop = () => {
      if (selected) onSelect?.(null);
      store.remove(event.id);
    };
    if (!node || reducedMotion()) {
      drop();
      return;
    }
    node.animate(
      [
        { opacity: 1, transform: "none" },
        { opacity: 0, transform: "scale(0.96)" }
      ],
      { duration: 130, easing: "ease-in", fill: "forwards" }
    ).onfinish = drop;
  };
  return /* @__PURE__ */ jsxs4(ContextMenuPopup, { className: POPUP_MOTION, children: [
    /* @__PURE__ */ jsxs4(
      ContextMenuItem,
      {
        onClick: () => onSelect?.(event.id),
        disabled: !onSelect,
        children: [
          /* @__PURE__ */ jsx5(Pencil, {}),
          "Edit"
        ]
      }
    ),
    /* @__PURE__ */ jsxs4(ContextMenuItem, { onClick: duplicate, children: [
      /* @__PURE__ */ jsx5(CopyPlus, {}),
      "Duplicate",
      /* @__PURE__ */ jsx5(Hint, { keys: ["\u2325", "drag"] })
    ] }),
    /* @__PURE__ */ jsx5(ContextMenuSeparator, {}),
    /* @__PURE__ */ jsxs4(
      ContextMenuItem,
      {
        className: "gap-3",
        onClick: () => commitColor(active),
        onKeyDown: (e) => {
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            clearPreview();
            setActive(event.color);
            return;
          }
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          e.stopPropagation();
          const i = COLOR_KEYS.indexOf(active);
          const next = COLOR_KEYS[(i + (e.key === "ArrowRight" ? 1 : COLOR_KEYS.length - 1)) % COLOR_KEYS.length];
          preview(next);
        },
        onMouseLeave: () => {
          clearPreview();
          setActive(event.color);
        },
        children: [
          /* @__PURE__ */ jsx5(
            "span",
            {
              className: "flex items-center gap-1.5",
              role: "radiogroup",
              "aria-label": "Event color",
              children: COLOR_KEYS.map((key) => /* @__PURE__ */ jsx5(
                "button",
                {
                  type: "button",
                  role: "radio",
                  "aria-checked": event.color === key,
                  "aria-label": key,
                  "data-color-swatch": key,
                  tabIndex: -1,
                  onMouseEnter: () => preview(key),
                  onFocus: () => preview(key),
                  onClick: (e) => {
                    e.stopPropagation();
                    commitColor(key);
                  },
                  className: cn(
                    "size-3.5 rounded-full transition-[transform,box-shadow] duration-150 hover:scale-110",
                    // tracks the *preview*, not the stored colour — the ring is
                    // the answer to "which one am I looking at right now"
                    active === key && "ring-2 ring-ring/40 ring-offset-2 ring-offset-popover"
                  ),
                  style: { backgroundColor: EVENT_COLORS[key].solid }
                },
                key
              ))
            }
          ),
          selected ? /* @__PURE__ */ jsx5(Hint, { keys: ["1", "\u2013", "5"] }) : null
        ]
      }
    ),
    /* @__PURE__ */ jsx5(ContextMenuSeparator, {}),
    /* @__PURE__ */ jsxs4(ContextMenuItem, { onClick: copyICS, children: [
      /* @__PURE__ */ jsx5(CalendarArrowDown, {}),
      "Copy as ICS"
    ] }),
    /* @__PURE__ */ jsx5(ContextMenuSeparator, {}),
    /* @__PURE__ */ jsxs4(ContextMenuItem, { variant: "destructive", onClick: remove, children: [
      /* @__PURE__ */ jsx5(Trash2, {}),
      "Delete"
    ] })
  ] });
}
var VIEW_OPTIONS = [
  { key: "day", label: "Day", icon: CalendarDays },
  { key: 3, label: "3 days", icon: Columns3 },
  { key: "week", label: "Week", icon: CalendarRange },
  { key: "month", label: "Month", icon: CalendarDays },
  { key: "agenda", label: "Schedule", icon: CalendarRange }
];
function GridContextMenu({
  slot,
  host,
  days,
  todayIndex,
  viewSetting,
  onSwitchView,
  onSelect,
  close
}) {
  const store = useChronoStore();
  const create = () => {
    const id = newEventId();
    store.add(
      slot.allDay ? {
        id,
        title: "",
        color: "blue",
        allDay: true,
        start: dateOnlyAt({ days }, slot.col),
        // one day, exclusive end — the same +1 the projection undoes
        end: dateOnlyAfter({ days }, slot.col)
      } : {
        id,
        title: "",
        color: "blue",
        start: instantAt({ days }, slot.col, slot.startMin),
        end: instantAt({ days }, slot.col, slot.startMin + NEW_EVENT_MIN)
      }
    );
    popIn(host.current, id);
    onSelect?.(id, { isNew: true });
  };
  const jumpToNow = () => {
    const scroller = scrollParent(host.current);
    if (!scroller) return;
    const now = /* @__PURE__ */ new Date();
    const nowPx = minutesToPx(now.getHours() * 60 + now.getMinutes());
    springScrollTo(scroller, nowPx - scroller.clientHeight / 2);
  };
  return /* @__PURE__ */ jsxs4(ContextMenuPopup, { className: POPUP_MOTION, children: [
    /* @__PURE__ */ jsxs4(ContextMenuItem, { onClick: create, children: [
      /* @__PURE__ */ jsx5(CalendarPlus, {}),
      slot.allDay ? "New all-day event here" : "New event here",
      slot.allDay ? null : /* @__PURE__ */ jsx5(Hint, { keys: ["dbl-click"] })
    ] }),
    slot.allDay ? null : /* @__PURE__ */ jsxs4(Fragment4, { children: [
      /* @__PURE__ */ jsx5(ContextMenuSeparator, {}),
      /* @__PURE__ */ jsxs4(ContextMenuItem, { onClick: jumpToNow, disabled: todayIndex < 0, children: [
        /* @__PURE__ */ jsx5(LocateFixed, {}),
        "Jump to now"
      ] })
    ] }),
    onSwitchView ? /* @__PURE__ */ jsxs4(Fragment4, { children: [
      /* @__PURE__ */ jsx5(ContextMenuSeparator, {}),
      /* @__PURE__ */ jsxs4(
        ContextMenuRadioGroup,
        {
          value: String(viewSetting),
          onValueChange: (value) => {
            const next = VIEW_OPTIONS.find((o) => String(o.key) === value);
            if (next) onSwitchView(next.key);
            close();
          },
          children: [
            /* @__PURE__ */ jsx5(ContextMenuGroupLabel, { children: "View" }),
            VIEW_OPTIONS.map((opt) => /* @__PURE__ */ jsx5(ContextMenuRadioItem, { value: String(opt.key), children: /* @__PURE__ */ jsxs4("span", { className: "flex items-center gap-2", children: [
              /* @__PURE__ */ jsx5(opt.icon, { className: "size-4 opacity-80" }),
              opt.label
            ] }) }, String(opt.key)))
          ]
        }
      )
    ] }) : null
  ] });
}

// src/calendar/agenda-view.tsx
import { jsx as jsx6, jsxs as jsxs5 } from "react/jsx-runtime";
var AGENDA_NEW_EVENT_MIN = 9 * 60;
function AgendaView({
  view,
  events,
  selectedId,
  registerNode,
  onSelect,
  onOpenDay,
  viewSetting,
  onSwitchView
}) {
  const hostRef = useRef3(null);
  const agenda = groupAgenda(events, view);
  const [target, setTarget] = useState2(null);
  const pending = useRef3(null);
  const [menuOpen, setMenuOpen] = useState2(false);
  const onContextMenuCapture = useCallback2(
    (e) => {
      pending.current = null;
      const el = e.target;
      const row = el?.closest?.("[data-cal-event]");
      const id = row?.dataset.calEvent;
      if (id) {
        const event = events.find((ev) => ev.id === id);
        if (event) pending.current = { kind: "event", event };
        return;
      }
      const group = el?.closest?.("[data-agenda-day]");
      const col = Number(group?.dataset.agendaDay);
      if (!Number.isFinite(col)) return;
      pending.current = {
        kind: "slot",
        col,
        startMin: AGENDA_NEW_EVENT_MIN,
        allDay: false
      };
    },
    [events]
  );
  const onOpenChange = (next) => {
    if (next && !pending.current) return;
    if (next) setTarget(pending.current);
    setMenuOpen(next);
  };
  return /* @__PURE__ */ jsxs5(ContextMenu, { open: menuOpen, onOpenChange, children: [
    /* @__PURE__ */ jsx6(
      ContextMenuTrigger,
      {
        onContextMenuCapture,
        render: /* @__PURE__ */ jsx6(
          "div",
          {
            ref: hostRef,
            className: "min-h-0 flex-1 overflow-y-auto overscroll-contain"
          }
        ),
        children: agenda.days.length === 0 ? /* @__PURE__ */ jsx6("p", { className: "px-6 py-10 text-center text-sm text-muted-foreground", children: "Nothing scheduled in this range." }) : /* @__PURE__ */ jsxs5("div", { role: "list", "aria-label": "Schedule", children: [
          agenda.days.map((day) => /* @__PURE__ */ jsxs5(
            "section",
            {
              "data-agenda-day": day.dayIndex,
              role: "listitem",
              "aria-label": dayLabel(day.date, day.entries.length),
              className: "border-b last:border-b-0",
              children: [
                /* @__PURE__ */ jsxs5("h3", { className: "sticky top-0 z-10 flex items-baseline gap-2 border-b bg-background/90 px-4 py-1.5 backdrop-blur", children: [
                  /* @__PURE__ */ jsx6(
                    "button",
                    {
                      type: "button",
                      onClick: () => onOpenDay(day.date),
                      suppressHydrationWarning: true,
                      "aria-label": `Open ${fullDate(day.date)}`,
                      className: cn(
                        "cursor-pointer rounded-md px-1 text-sm font-medium outline-none transition-colors duration-150 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
                        day.isToday ? "text-foreground" : "text-foreground/80"
                      ),
                      children: day.date.toLocaleDateString("en-US", {
                        weekday: "long",
                        month: "long",
                        day: "numeric"
                      })
                    }
                  ),
                  day.isToday ? /* @__PURE__ */ jsx6("span", { className: "rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-medium text-primary-foreground", children: "Today" }) : null,
                  /* @__PURE__ */ jsx6(
                    "span",
                    {
                      className: "ms-auto text-[11px] text-muted-foreground",
                      suppressHydrationWarning: true,
                      children: day.date.getFullYear()
                    }
                  )
                ] }),
                /* @__PURE__ */ jsx6("ul", { className: "flex flex-col py-1", children: day.entries.map((entry) => /* @__PURE__ */ jsx6("li", { children: /* @__PURE__ */ jsx6(
                  AgendaRow,
                  {
                    entry,
                    date: day.date,
                    selected: entry.event.id === selectedId,
                    registerNode: entry.continuesBefore ? void 0 : registerNode,
                    onSelect
                  }
                ) }, `${entry.event.id}:${day.dayIndex}`)) })
              ]
            },
            day.dayIndex
          )),
          agenda.emptyDays > 0 ? /* @__PURE__ */ jsxs5("p", { className: "px-4 py-3 text-center text-[11px] text-muted-foreground", children: [
            agenda.emptyDays,
            " empty ",
            agenda.emptyDays === 1 ? "day" : "days",
            " ",
            "hidden"
          ] }) : null
        ] })
      }
    ),
    target?.kind === "event" ? /* @__PURE__ */ jsx6(
      EventContextMenu,
      {
        event: target.event,
        selected: target.event.id === selectedId,
        host: hostRef,
        days: view.days,
        onSelect,
        close: () => setMenuOpen(false)
      }
    ) : target ? /* @__PURE__ */ jsx6(
      GridContextMenu,
      {
        slot: target,
        host: hostRef,
        days: view.days,
        todayIndex: -1,
        viewSetting,
        onSwitchView,
        onSelect,
        close: () => setMenuOpen(false)
      }
    ) : null
  ] });
}
var fullDate = (d) => d.toLocaleDateString("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric"
});
var dayLabel = (d, n) => `${fullDate(d)}, ${n} event${n === 1 ? "" : "s"}`;
function agendaTimeLabel(entry) {
  const { event, continuesBefore } = entry;
  if (continuesBefore) return "Continues";
  if (event.allDay) return "All day";
  return formatRange(event.startMin, event.endMin);
}
function AgendaRow({
  entry,
  date,
  selected,
  registerNode,
  onSelect
}) {
  const { event } = entry;
  const c = EVENT_COLORS[event.color];
  const time = agendaTimeLabel(entry);
  return /* @__PURE__ */ jsxs5(
    "button",
    {
      type: "button",
      "data-cal-event": event.id,
      ref: registerNode ? (node) => registerNode(event.id, node) : void 0,
      onClick: () => onSelect(event.id),
      "aria-pressed": selected,
      "aria-label": rowLabel(event, date, time, entry.continuesAfter),
      className: cn(
        "flex w-full cursor-pointer items-center gap-3 px-4 py-1.5 text-left outline-none transition-[background-color,box-shadow] duration-150",
        "hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        selected && cn("bg-accent/60 ring-2 ring-inset", c.ring)
      ),
      children: [
        /* @__PURE__ */ jsx6(
          "span",
          {
            className: "w-28 shrink-0 text-xs tabular-nums text-muted-foreground",
            suppressHydrationWarning: true,
            children: time
          }
        ),
        /* @__PURE__ */ jsx6(
          "span",
          {
            "aria-hidden": true,
            className: cn("size-2 shrink-0 rounded-full", c.bar)
          }
        ),
        /* @__PURE__ */ jsx6("span", { className: "min-w-0 flex-1 truncate text-sm font-medium", children: event.title || "Untitled" }),
        event.location ? /* @__PURE__ */ jsx6("span", { className: "hidden shrink-0 truncate text-xs text-muted-foreground sm:block", children: event.location }) : null
      ]
    }
  );
}
function rowLabel(event, date, time, continuesAfter) {
  const title = event.title || "Untitled";
  const tail = continuesAfter ? ", continues" : "";
  return `${title}, ${fullDate(date)}, ${time}${tail}`;
}

// src/calendar/month-view.tsx
import { useCallback as useCallback3, useLayoutEffect, useRef as useRef4, useState as useState3 } from "react";

// src/ui/popover.tsx
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { jsx as jsx7 } from "react/jsx-runtime";
var PopoverCreateHandle = PopoverPrimitive.createHandle;
var Popover = PopoverPrimitive.Root;
function PopoverTrigger({
  className,
  children,
  ...props
}) {
  return /* @__PURE__ */ jsx7(
    PopoverPrimitive.Trigger,
    {
      className,
      "data-slot": "popover-trigger",
      ...props,
      children
    }
  );
}
function PopoverPopup({
  children,
  className,
  side = "bottom",
  align = "center",
  sideOffset = 4,
  alignOffset = 0,
  tooltipStyle = false,
  anchor,
  portalProps,
  ...props
}) {
  return /* @__PURE__ */ jsx7(PopoverPrimitive.Portal, { ...portalProps, children: /* @__PURE__ */ jsx7(
    PopoverPrimitive.Positioner,
    {
      align,
      alignOffset,
      anchor,
      className: "z-50 h-(--positioner-height) w-(--positioner-width) max-w-(--available-width) transition-[top,left,right,bottom,transform] data-instant:transition-none",
      "data-slot": "popover-positioner",
      side,
      sideOffset,
      children: /* @__PURE__ */ jsx7(
        PopoverPrimitive.Popup,
        {
          className: cn(
            "relative flex h-(--popup-height,auto) w-(--popup-width,auto) origin-(--transform-origin) rounded-lg border bg-popover not-dark:bg-clip-padding text-popover-foreground shadow-lg/5 outline-none transition-[width,height,scale,opacity] before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)] has-data-[slot=calendar]:rounded-xl has-data-[slot=calendar]:before:rounded-[calc(var(--radius-xl)-1px)] data-starting-style:scale-98 data-starting-style:opacity-0 dark:before:shadow-[0_-1px_--theme(--color-white/6%)]",
            tooltipStyle && "w-fit text-balance rounded-md text-xs shadow-md/5 before:rounded-[calc(var(--radius-md)-1px)]",
            className
          ),
          "data-slot": "popover-popup",
          ...props,
          children: /* @__PURE__ */ jsx7(
            PopoverPrimitive.Viewport,
            {
              className: cn(
                "relative size-full max-h-(--available-height) overflow-clip px-(--viewport-inline-padding) py-4 [--viewport-inline-padding:--spacing(4)] has-data-[slot=calendar]:p-2 data-instant:transition-none **:data-current:data-ending-style:opacity-0 **:data-current:data-starting-style:opacity-0 **:data-previous:data-ending-style:opacity-0 **:data-previous:data-starting-style:opacity-0 **:data-current:w-[calc(var(--popup-width)-2*var(--viewport-inline-padding)-2px)] **:data-previous:w-[calc(var(--popup-width)-2*var(--viewport-inline-padding)-2px)] **:data-current:opacity-100 **:data-previous:opacity-100 **:data-current:transition-opacity **:data-previous:transition-opacity",
                tooltipStyle ? "py-1 [--viewport-inline-padding:--spacing(2)]" : "not-data-transitioning:overflow-y-auto"
              ),
              "data-slot": "popover-viewport",
              children
            }
          )
        }
      )
    }
  ) });
}

// src/calendar/month-view.tsx
import { jsx as jsx8, jsxs as jsxs6 } from "react/jsx-runtime";
var CHIP_H = 20;
var CELL_HEAD = 24;
var DEFAULT_SLOTS = 3;
var MONTH_NEW_EVENT_MIN = 9 * 60;
function MonthView({
  view,
  events,
  selectedId,
  registerNode,
  onSelect,
  onOpenDay,
  viewSetting,
  onSwitchView
}) {
  const gridRef = useRef4(null);
  const [slots, setSlots] = useState3(DEFAULT_SLOTS);
  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const cell = grid.querySelector("[data-month-day]");
      if (!cell) return;
      const room = cell.clientHeight - CELL_HEAD;
      setSlots(Math.max(1, Math.floor(room / CHIP_H)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(grid);
    return () => ro.disconnect();
  }, []);
  const weeks = Math.max(1, Math.ceil(view.dayCount / 7));
  const layout = layoutMonth(events, { dayCount: view.dayCount, slots });
  const month = view.month?.getMonth();
  const inMonth = (d) => month === void 0 || d.getMonth() === month;
  const [target, setTarget] = useState3(null);
  const pending = useRef4(null);
  const [menuOpen, setMenuOpen] = useState3(false);
  const onContextMenuCapture = useCallback3(
    (e) => {
      pending.current = null;
      const el = e.target;
      const chip = el?.closest?.("[data-cal-event]");
      const id = chip?.dataset.calEvent;
      if (id) {
        const event = events.find((ev) => ev.id === id);
        if (event) pending.current = { kind: "event", event };
        return;
      }
      const cell = el?.closest?.("[data-month-day]");
      const col = Number(cell?.dataset.monthDay);
      if (!Number.isFinite(col)) return;
      pending.current = {
        kind: "slot",
        col,
        startMin: MONTH_NEW_EVENT_MIN,
        allDay: false
      };
    },
    [events]
  );
  const onOpenChange = (next) => {
    if (next && !pending.current) return;
    if (next) setTarget(pending.current);
    setMenuOpen(next);
  };
  return /* @__PURE__ */ jsxs6(ContextMenu, { open: menuOpen, onOpenChange, children: [
    /* @__PURE__ */ jsxs6(
      ContextMenuTrigger,
      {
        onContextMenuCapture,
        render: /* @__PURE__ */ jsx8(
          "div",
          {
            ref: gridRef,
            role: "table",
            "aria-label": `Month of ${view.month?.toLocaleDateString("en-US", { month: "long", year: "numeric" }) ?? ""}`,
            className: "flex min-h-0 min-w-0 flex-1 flex-col"
          }
        ),
        children: [
          /* @__PURE__ */ jsx8("div", { role: "row", className: "grid shrink-0 border-b", style: COLS, children: view.days.slice(0, 7).map((d, i) => /* @__PURE__ */ jsx8(
            "div",
            {
              role: "columnheader",
              "data-cal-day-header": true,
              className: "border-l border-border/70 px-2 py-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground first:border-l-0",
              children: /* @__PURE__ */ jsx8(
                "abbr",
                {
                  title: view.namesLong[i],
                  className: "no-underline",
                  suppressHydrationWarning: true,
                  children: view.namesShort[i]
                }
              )
            },
            i
          )) }),
          /* @__PURE__ */ jsx8(
            "div",
            {
              className: "grid min-h-0 flex-1",
              style: { gridTemplateRows: `repeat(${weeks}, minmax(0, 1fr))` },
              children: Array.from({ length: weeks }, (_, w) => /* @__PURE__ */ jsx8(
                MonthWeekRow,
                {
                  week: w,
                  view,
                  layout,
                  slots,
                  inMonth,
                  selectedId,
                  registerNode,
                  onSelect,
                  onOpenDay
                },
                w
              ))
            }
          )
        ]
      }
    ),
    target?.kind === "event" ? /* @__PURE__ */ jsx8(
      EventContextMenu,
      {
        event: target.event,
        selected: target.event.id === selectedId,
        host: gridRef,
        days: view.days,
        onSelect,
        close: () => setMenuOpen(false)
      }
    ) : target ? /* @__PURE__ */ jsx8(
      GridContextMenu,
      {
        slot: target,
        host: gridRef,
        days: view.days,
        todayIndex: -1,
        viewSetting,
        onSwitchView,
        onSelect,
        close: () => setMenuOpen(false)
      }
    ) : null
  ] });
}
var COLS = {
  gridTemplateColumns: "repeat(7, minmax(0, 1fr))"
};
function MonthWeekRow({
  week,
  view,
  layout,
  slots,
  inMonth,
  selectedId,
  registerNode,
  onSelect,
  onOpenDay
}) {
  const first = week * 7;
  const cols = Array.from({ length: 7 }, (_, i) => first + i).filter(
    (d) => d < view.dayCount
  );
  const chips = layout.chips.filter((c) => c.week === week);
  return /* @__PURE__ */ jsxs6("div", { role: "row", className: "relative grid border-b", style: COLS, children: [
    cols.map((day) => {
      const date = view.days[day];
      const isToday = day === view.todayIndex;
      const count = layout.byDay[day]?.length ?? 0;
      return /* @__PURE__ */ jsxs6(
        "div",
        {
          role: "cell",
          "data-month-day": day,
          "aria-label": cellLabel(date, view.namesLong[day], count),
          className: cn(
            "relative min-w-0 border-l border-border/70 first:border-l-0",
            !inMonth(date) && "bg-muted/25"
          ),
          children: [
            /* @__PURE__ */ jsx8("div", { className: "flex h-6 items-center justify-end px-1", children: /* @__PURE__ */ jsx8(
              "button",
              {
                type: "button",
                onClick: () => onOpenDay(date),
                suppressHydrationWarning: true,
                "aria-label": `Open ${fullDate2(date)}`,
                className: cn(
                  "flex size-5 cursor-pointer items-center justify-center rounded-full text-[11px] tabular-nums outline-none transition-[background-color,color] duration-150",
                  "hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
                  isToday ? "bg-primary font-medium text-primary-foreground hover:bg-primary" : inMonth(date) ? "text-foreground/80" : "text-muted-foreground/60"
                ),
                children: date.getDate()
              }
            ) }),
            layout.overflow[day] > 0 ? /* @__PURE__ */ jsx8(
              MoreButton,
              {
                day,
                view,
                hidden: hiddenOn(layout, day),
                slots,
                onSelect
              }
            ) : null
          ]
        },
        day
      );
    }),
    chips.map((chip) => /* @__PURE__ */ jsx8(
      MonthChipBar,
      {
        chip,
        view,
        selected: chip.event.id === selectedId,
        registerNode,
        onSelect
      },
      `${chip.event.id}:${chip.week}`
    ))
  ] });
}
var fullDate2 = (d) => d.toLocaleDateString("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric"
});
function cellLabel(date, nameLong, count) {
  const when = fullDate2(date) || nameLong;
  if (count === 0) return `${when}, no events`;
  return `${when}, ${count} event${count === 1 ? "" : "s"}`;
}
function chipLabel(event, date) {
  const title = event.title || "Untitled";
  const when = fullDate2(date);
  if (event.allDay) {
    const span = event.endDayIndex - event.dayIndex + 1;
    return span > 1 ? `${title}, all day, ${span} days from ${when}` : `${title}, all day, ${when}`;
  }
  return `${title}, ${when}, ${formatRange(event.startMin, event.endMin)}`;
}
function MonthChipBar({
  chip,
  view,
  selected,
  registerNode,
  onSelect
}) {
  const { event } = chip;
  const c = EVENT_COLORS[event.color];
  const span = chip.endCol - chip.startCol + 1;
  const banner = event.allDay || span > 1;
  return /* @__PURE__ */ jsxs6(
    "button",
    {
      type: "button",
      "data-cal-event": event.id,
      ref: (node) => registerNode(event.id, node),
      onClick: () => onSelect(event.id),
      "aria-pressed": selected,
      "aria-label": chipLabel(event, view.days[chip.startDay]),
      className: cn(
        "absolute z-10 flex cursor-pointer items-center gap-1 overflow-hidden rounded-[4px] px-1 text-left text-[11px] leading-none outline-none transition-[background-color,box-shadow] duration-150",
        "focus-visible:z-20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
        banner ? cn(c.tint, c.text) : "hover:bg-accent/60",
        selected && cn("z-20 ring-2", c.ring),
        // a bar that runs past this row squares off, so the eye reads it as
        // continuing rather than as two separate events
        chip.continuesBefore && "rounded-l-none",
        chip.continuesAfter && "rounded-r-none"
      ),
      style: {
        top: CELL_HEAD + chip.slot * CHIP_H,
        height: CHIP_H - 2,
        left: `calc(${chip.startCol / 7 * 100}% + 3px)`,
        width: `calc(${span / 7 * 100}% - 6px)`
      },
      children: [
        banner ? null : /* @__PURE__ */ jsx8(
          "span",
          {
            "aria-hidden": true,
            className: cn("size-1.5 shrink-0 rounded-full", c.bar)
          }
        ),
        /* @__PURE__ */ jsx8("span", { className: "truncate font-medium", children: event.title || "Untitled" }),
        banner ? null : /* @__PURE__ */ jsx8("span", { className: "shrink-0 truncate text-muted-foreground", children: formatRange(event.startMin, event.endMin).split(" \u2013 ")[0] })
      ]
    }
  );
}
function MoreButton({ day, view, hidden, slots, onSelect }) {
  const [open, setOpen] = useState3(false);
  const date = view.days[day];
  const n = hidden.length;
  if (n === 0) return null;
  return /* @__PURE__ */ jsxs6(Popover, { open, onOpenChange: setOpen, children: [
    /* @__PURE__ */ jsxs6(
      PopoverTrigger,
      {
        className: "absolute right-1 z-20 cursor-pointer truncate rounded-[4px] px-1 text-[11px] leading-none text-muted-foreground outline-none transition-colors duration-150 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
        style: { top: CELL_HEAD + (slots - 1) * CHIP_H, height: CHIP_H - 2 },
        "aria-label": `Show ${n} more event${n === 1 ? "" : "s"} on ${fullDate2(date)}`,
        children: [
          "+",
          n,
          " more"
        ]
      }
    ),
    /* @__PURE__ */ jsx8(PopoverPopup, { className: "w-56", side: "bottom", align: "center", children: /* @__PURE__ */ jsxs6("div", { className: "flex flex-col gap-1", children: [
      /* @__PURE__ */ jsx8(
        "div",
        {
          className: "px-1 pb-1 text-xs font-medium text-muted-foreground",
          suppressHydrationWarning: true,
          children: fullDate2(date)
        }
      ),
      hidden.map((event) => {
        const c = EVENT_COLORS[event.color];
        return /* @__PURE__ */ jsxs6(
          "button",
          {
            type: "button",
            "aria-label": chipLabel(event, date),
            onClick: () => {
              setOpen(false);
              onSelect(event.id);
            },
            className: "flex cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-xs outline-none transition-colors duration-150 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
            children: [
              /* @__PURE__ */ jsx8(
                "span",
                {
                  "aria-hidden": true,
                  className: cn("size-1.5 shrink-0 rounded-full", c.bar)
                }
              ),
              /* @__PURE__ */ jsx8("span", { className: "truncate font-medium", children: event.title || "Untitled" }),
              event.allDay ? null : /* @__PURE__ */ jsx8("span", { className: "ms-auto shrink-0 text-muted-foreground", children: formatRange(event.startMin, event.endMin).split(" \u2013 ")[0] })
            ]
          },
          event.id
        );
      })
    ] }) })
  ] });
}

// src/calendar/nav.tsx
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLayoutEffect as useLayoutEffect2, useRef as useRef5 } from "react";
import { jsx as jsx9, jsxs as jsxs7 } from "react/jsx-runtime";
var VIEW_OPTIONS2 = [
  { key: "day", label: "Day", hint: "d" },
  { key: 3, label: "3 days", hint: "3" },
  { key: "week", label: "Week", hint: "w" },
  { key: "month", label: "Month", hint: "m" },
  { key: "agenda", label: "Schedule", hint: "a" }
];
var reducedMotion2 = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
function CalendarNav({
  view,
  viewSetting,
  onStep,
  onToday,
  onSwitchView,
  atToday,
  lastStep
}) {
  const title = formatViewTitle(view);
  const titleRef = useRef5(null);
  const lastTitle = useRef5(title);
  useLayoutEffect2(() => {
    const node = titleRef.current;
    if (!node) return;
    if (lastTitle.current === title) return;
    lastTitle.current = title;
    if (reducedMotion2() || !lastStep) return;
    const dx = lastStep * 8;
    node.animate(
      [
        { transform: `translateX(${dx}px)`, opacity: 0 },
        { transform: "none", opacity: 1 }
      ],
      { duration: 200, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }
    );
  }, [title, lastStep]);
  return /* @__PURE__ */ jsxs7("div", { className: "flex items-center gap-2", children: [
    /* @__PURE__ */ jsxs7("div", { className: "flex items-center", children: [
      /* @__PURE__ */ jsx9(StepButton, { dir: -1, view: viewSetting, onStep }),
      /* @__PURE__ */ jsx9(StepButton, { dir: 1, view: viewSetting, onStep })
    ] }),
    /* @__PURE__ */ jsxs7(Tooltip, { children: [
      /* @__PURE__ */ jsx9(
        TooltipTrigger,
        {
          render: /* @__PURE__ */ jsx9(
            Button,
            {
              variant: "ghost",
              size: "xs",
              className: "text-muted-foreground",
              onClick: onToday,
              "data-active": atToday || void 0,
              children: "Today"
            }
          )
        }
      ),
      /* @__PURE__ */ jsx9(TooltipPopup, { children: /* @__PURE__ */ jsxs7("span", { className: "flex items-center gap-1.5", children: [
        "Jump to today ",
        /* @__PURE__ */ jsx9(Kbd, { children: "t" })
      ] }) })
    ] }),
    /* @__PURE__ */ jsx9(
      "span",
      {
        ref: titleRef,
        className: "min-w-40 text-sm text-muted-foreground",
        suppressHydrationWarning: true,
        "aria-live": "polite",
        children: title
      }
    ),
    /* @__PURE__ */ jsx9(
      "div",
      {
        className: "flex items-center rounded-md border p-0.5",
        role: "group",
        "aria-label": "Calendar view",
        children: VIEW_OPTIONS2.map((opt) => {
          const active = viewSetting === opt.key || // any numeric view lights the n-day preset, relabelled with its n
          typeof viewSetting === "number" && typeof opt.key === "number";
          return /* @__PURE__ */ jsx9(
            Button,
            {
              variant: "ghost",
              size: "xs",
              "aria-pressed": active,
              "data-active": active || void 0,
              className: cn(
                "h-6 rounded-[5px] px-2 text-xs text-muted-foreground",
                "data-active:bg-accent data-active:text-foreground"
              ),
              onClick: () => onSwitchView(opt.key),
              children: typeof viewSetting === "number" && typeof opt.key === "number" ? `${viewSetting} days` : opt.label
            },
            String(opt.key)
          );
        })
      }
    )
  ] });
}
function StepButton({
  dir,
  view,
  onStep
}) {
  const label = stepLabel(view, dir);
  const Icon = dir < 0 ? ChevronLeft : ChevronRight;
  return /* @__PURE__ */ jsxs7(Tooltip, { children: [
    /* @__PURE__ */ jsx9(
      TooltipTrigger,
      {
        render: /* @__PURE__ */ jsx9(
          Button,
          {
            variant: "ghost",
            size: "icon-xs",
            "aria-label": label,
            className: "text-muted-foreground",
            onClick: (e) => {
              const icon = e.currentTarget.querySelector("svg");
              if (icon && !reducedMotion2())
                icon.animate(
                  [
                    { transform: "none" },
                    { transform: `translateX(${dir * 3}px)` },
                    { transform: "none" }
                  ],
                  { duration: 220, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }
                );
              onStep(dir);
            },
            children: /* @__PURE__ */ jsx9(Icon, {})
          }
        )
      }
    ),
    /* @__PURE__ */ jsx9(TooltipPopup, { children: /* @__PURE__ */ jsxs7("span", { className: "flex items-center gap-1.5", children: [
      label,
      " ",
      /* @__PURE__ */ jsx9(Kbd, { children: dir < 0 ? "\u2190" : "\u2192" })
    ] }) })
  ] });
}

// src/calendar/all-day-lane.tsx
import { useState as useState7 } from "react";

// src/calendar/slots.ts
import { createContext as createContext2, useContext as useContext2 } from "react";

// src/calendar/all-day-chip.tsx
import { jsx as jsx10, jsxs as jsxs8 } from "react/jsx-runtime";
function AllDayChip({
  event,
  dayCount,
  dayNamesShort,
  row,
  rowHeight,
  selected,
  tabIndex,
  registerNode,
  onPointerDown
}) {
  const c = EVENT_COLORS[event.color];
  const startDay = event.dayIndex;
  const endDay = event.endDayIndex;
  const title = event.title || "Untitled";
  const label = `${title}, ${formatDaySpan(startDay, endDay, dayNamesShort)}, all day`;
  return /* @__PURE__ */ jsxs8(
    "div",
    {
      "data-cal-event": event.id,
      "data-selected": selected || void 0,
      role: "button",
      "aria-pressed": selected,
      "aria-label": label,
      tabIndex: tabIndex ?? (selected ? 0 : -1),
      ref: (node) => registerNode(event.id, node),
      onPointerDown: (e) => onPointerDown(e, event),
      className: cn(
        "group absolute flex h-[22px] cursor-grab items-center overflow-hidden rounded-md pl-2.5 pr-2 outline-none transition-[background-color,box-shadow] duration-150",
        "focus-visible:z-20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
        c.tint,
        c.text,
        selected && cn("z-20 shadow-md ring-2", c.ring)
      ),
      style: {
        top: row * rowHeight + 3,
        left: `calc(${startDay / dayCount * 100}% + 2px)`,
        width: `calc(${(endDay - startDay + 1) / dayCount * 100}% - 5px)`
      },
      children: [
        /* @__PURE__ */ jsx10(
          "span",
          {
            "aria-hidden": true,
            className: cn("absolute inset-y-1 left-1 w-0.75 rounded-full", c.bar)
          }
        ),
        /* @__PURE__ */ jsx10("span", { className: "truncate text-xs font-medium leading-none", children: title }),
        /* @__PURE__ */ jsx10(
          "div",
          {
            "aria-hidden": true,
            "data-lane-edge": "left",
            className: "absolute -left-1 top-0 bottom-0 flex w-2 cursor-ew-resize items-center justify-center pointer-coarse:-left-3 pointer-coarse:w-6",
            children: /* @__PURE__ */ jsx10(
              "span",
              {
                className: cn(
                  "h-3 w-0.75 rounded-full opacity-0 transition-opacity duration-150 group-hover:opacity-60",
                  c.bar
                )
              }
            )
          }
        ),
        /* @__PURE__ */ jsx10(
          "div",
          {
            "aria-hidden": true,
            "data-lane-edge": "right",
            className: "absolute -right-1 top-0 bottom-0 flex w-2 cursor-ew-resize items-center justify-center pointer-coarse:-right-3 pointer-coarse:w-6",
            children: /* @__PURE__ */ jsx10(
              "span",
              {
                className: cn(
                  "h-3 w-0.75 rounded-full opacity-0 transition-opacity duration-150 group-hover:opacity-60",
                  c.bar
                )
              }
            )
          }
        )
      ]
    }
  );
}

// src/calendar/day-header.tsx
import { jsx as jsx11, jsxs as jsxs9 } from "react/jsx-runtime";
function DayHeader({ date, isToday, nameShort }) {
  return /* @__PURE__ */ jsxs9(
    "div",
    {
      "data-cal-day-header": true,
      className: "flex items-center gap-1.5 border-l border-border/70 px-2.5 py-2 text-xs first:border-l-0",
      children: [
        /* @__PURE__ */ jsx11(
          "span",
          {
            className: isToday ? "font-medium text-foreground" : "text-muted-foreground",
            children: nameShort
          }
        ),
        /* @__PURE__ */ jsx11(
          "span",
          {
            suppressHydrationWarning: true,
            className: isToday ? "flex size-5 items-center justify-center rounded-full bg-primary font-medium text-primary-foreground tabular-nums" : "text-muted-foreground/70 tabular-nums",
            children: date.getDate()
          }
        )
      ]
    }
  );
}

// src/calendar/event-panel.tsx
import {
  AlignLeft,
  CalendarArrowDown as CalendarArrowDown2,
  Clock,
  ExternalLink,
  Lock,
  MapPin,
  Repeat as Repeat2,
  Trash2 as Trash22,
  UserPlus,
  Users,
  Video,
  X
} from "lucide-react";
import {
  useEffect as useEffect4,
  useLayoutEffect as useLayoutEffect3,
  useRef as useRef7,
  useState as useState5
} from "react";

// src/ui/input.tsx
import { Input as InputPrimitive } from "@base-ui/react/input";
import { jsx as jsx12 } from "react/jsx-runtime";
function Input({
  className,
  size = "default",
  unstyled = false,
  nativeInput = false,
  style,
  ...props
}) {
  const inputClassName = cn(
    "h-8.5 w-full min-w-0 rounded-[inherit] px-[calc(--spacing(3)-1px)] text-foreground leading-8.5 outline-none [transition:background-color_5000000s_ease-in-out_0s] placeholder:text-muted-foreground/72 sm:h-7.5 sm:leading-7.5 autofill:[-webkit-text-fill-color:var(--foreground)]",
    size === "sm" && "h-7.5 px-[calc(--spacing(2.5)-1px)] leading-7.5 sm:h-6.5 sm:leading-6.5",
    size === "lg" && "h-9.5 leading-9.5 sm:h-8.5 sm:leading-8.5",
    props.type === "search" && "[&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none [&::-webkit-search-results-button]:appearance-none [&::-webkit-search-results-decoration]:appearance-none",
    props.type === "file" && "text-muted-foreground file:me-3 file:bg-transparent file:font-medium file:text-foreground file:text-sm"
  );
  return /* @__PURE__ */ jsx12(
    "span",
    {
      className: cn(
        !unstyled && "relative inline-flex w-full rounded-lg border border-input bg-background not-dark:bg-clip-padding text-base shadow-xs/5 ring-ring/24 transition-shadow before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] not-has-disabled:not-has-focus-visible:not-has-aria-invalid:before:shadow-[0_1px_--theme(--color-black/4%)] has-focus-visible:has-aria-invalid:border-destructive/64 has-focus-visible:has-aria-invalid:ring-destructive/16 has-aria-invalid:border-destructive/36 has-focus-visible:border-ring has-autofill:bg-foreground/4 has-disabled:opacity-64 has-[:disabled,:focus-visible,[aria-invalid]]:shadow-none has-focus-visible:ring-[3px] sm:text-sm dark:bg-input/32 dark:has-autofill:bg-foreground/8 dark:has-aria-invalid:ring-destructive/24 dark:not-has-disabled:not-has-focus-visible:not-has-aria-invalid:before:shadow-[0_-1px_--theme(--color-white/6%)]",
        className
      ) || void 0,
      "data-size": size,
      "data-slot": "input-control",
      children: nativeInput ? /* @__PURE__ */ jsx12(
        "input",
        {
          className: inputClassName,
          "data-slot": "input",
          size: typeof size === "number" ? size : void 0,
          style: typeof style === "function" ? void 0 : style,
          ...props
        }
      ) : /* @__PURE__ */ jsx12(
        InputPrimitive,
        {
          className: inputClassName,
          "data-slot": "input",
          size: typeof size === "number" ? size : void 0,
          style,
          ...props
        }
      )
    }
  );
}

// src/ui/input-group.tsx
import { cva as cva2 } from "class-variance-authority";

// src/ui/textarea.tsx
import { Field as FieldPrimitive } from "@base-ui/react/field";
import { mergeProps as mergeProps2 } from "@base-ui/react/merge-props";
import { jsx as jsx13 } from "react/jsx-runtime";
function Textarea({
  className,
  size = "default",
  unstyled = false,
  ref,
  ...props
}) {
  return /* @__PURE__ */ jsx13(
    "span",
    {
      className: cn(
        !unstyled && "relative inline-flex w-full rounded-lg border border-input bg-background not-dark:bg-clip-padding text-base shadow-xs/5 ring-ring/24 transition-shadow before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] has-focus-visible:has-aria-invalid:border-destructive/64 has-focus-visible:has-aria-invalid:ring-destructive/16 has-aria-invalid:border-destructive/36 has-focus-visible:border-ring has-disabled:opacity-64 has-[:disabled,:focus-visible,[aria-invalid]]:shadow-none has-focus-visible:ring-[3px] not-has-disabled:has-not-focus-visible:not-has-aria-invalid:before:shadow-[0_1px_--theme(--color-black/4%)] sm:text-sm dark:bg-input/32 dark:has-aria-invalid:ring-destructive/24 dark:not-has-disabled:has-not-focus-visible:not-has-aria-invalid:before:shadow-[0_-1px_--theme(--color-white/6%)]",
        className
      ) || void 0,
      "data-size": size,
      "data-slot": "textarea-control",
      children: /* @__PURE__ */ jsx13(
        FieldPrimitive.Control,
        {
          ref,
          value: props.value,
          defaultValue: props.defaultValue,
          disabled: props.disabled,
          id: props.id,
          name: props.name,
          render: (defaultProps) => /* @__PURE__ */ jsx13(
            "textarea",
            {
              className: cn(
                "field-sizing-content min-h-17.5 w-full rounded-[inherit] px-[calc(--spacing(3)-1px)] py-[calc(--spacing(1.5)-1px)] text-foreground outline-none placeholder:text-muted-foreground/72 max-sm:min-h-20.5",
                size === "sm" && "min-h-16.5 px-[calc(--spacing(2.5)-1px)] py-[calc(--spacing(1)-1px)] max-sm:min-h-19.5",
                size === "lg" && "min-h-18.5 py-[calc(--spacing(2)-1px)] max-sm:min-h-21.5"
              ),
              "data-slot": "textarea",
              ...mergeProps2(defaultProps, props)
            }
          )
        }
      )
    }
  );
}

// src/ui/input-group.tsx
import { jsx as jsx14 } from "react/jsx-runtime";
var inputGroupAddonVariants = cva2(
  "flex h-auto cursor-text select-none items-center justify-center gap-2 [&>kbd]:rounded-[calc(var(--radius)-5px)] in-[[data-slot=input-group]:has([data-slot=input-control],[data-slot=textarea-control])]:[&_svg:not([class*='size-'])]:size-4.5 sm:in-[[data-slot=input-group]:has([data-slot=input-control],[data-slot=textarea-control])]:[&_svg:not([class*='size-'])]:size-4 [&_svg]:-mx-0.5 not-has-[button]:**:[svg:not([class*='opacity-'])]:opacity-80",
  {
    defaultVariants: {
      align: "inline-start"
    },
    variants: {
      align: {
        "block-end": "order-last w-full justify-start px-[calc(--spacing(3)-1px)] pb-[calc(--spacing(3)-1px)] [.border-t]:pt-[calc(--spacing(3)-1px)] [[data-size=sm]+&]:px-[calc(--spacing(2.5)-1px)]",
        "block-start": "order-first w-full justify-start px-[calc(--spacing(3)-1px)] pt-[calc(--spacing(3)-1px)] [.border-b]:pb-[calc(--spacing(3)-1px)] [[data-size=sm]+&]:px-[calc(--spacing(2.5)-1px)]",
        "inline-end": "order-last pe-[calc(--spacing(3)-1px)] has-[>:last-child[data-slot=badge]]:-me-1.5 has-[>button]:-me-2 has-[>kbd:last-child]:me-[-0.35rem] [[data-size=sm]+&]:pe-[calc(--spacing(2.5)-1px)]",
        "inline-start": "order-first ps-[calc(--spacing(3)-1px)] has-[>:last-child[data-slot=badge]]:-ms-1.5 has-[>button]:-ms-2 has-[>kbd:last-child]:ms-[-0.35rem] [[data-size=sm]+&]:ps-[calc(--spacing(2.5)-1px)]"
      }
    }
  }
);
function InputGroup({
  className,
  ...props
}) {
  return /* @__PURE__ */ jsx14(
    "div",
    {
      className: cn(
        "relative inline-flex w-full min-w-0 items-center rounded-lg border border-input bg-background not-dark:bg-clip-padding text-base text-foreground shadow-xs/5 ring-ring/24 transition-shadow before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] not-has-[input:disabled,textarea:disabled]:not-has-[input:focus-visible,textarea:focus-visible]:not-has-[input[aria-invalid],textarea[aria-invalid]]:before:shadow-[0_1px_--theme(--color-black/4%)] has-[input:focus-visible,textarea:focus-visible]:has-[input[aria-invalid],textarea[aria-invalid]]:border-destructive/64 has-[input:focus-visible,textarea:focus-visible]:has-[input[aria-invalid],textarea[aria-invalid]]:ring-destructive/16 has-[textarea]:h-auto has-data-[align=block-end]:h-auto has-data-[align=block-start]:h-auto has-data-[align=block-end]:flex-col has-data-[align=block-start]:flex-col has-[input:focus-visible,textarea:focus-visible]:border-ring has-[input[aria-invalid],textarea[aria-invalid]]:border-destructive/36 has-autofill:bg-foreground/4 has-[input:disabled,textarea:disabled]:opacity-64 has-[input:disabled,textarea:disabled,input:focus-visible,textarea:focus-visible,input[aria-invalid],textarea[aria-invalid]]:shadow-none has-[input:focus-visible,textarea:focus-visible]:ring-[3px] sm:text-sm dark:bg-input/32 dark:has-autofill:bg-foreground/8 dark:has-[input[aria-invalid],textarea[aria-invalid]]:ring-destructive/24 dark:not-has-[input:disabled,textarea:disabled]:not-has-[input:focus-visible,textarea:focus-visible]:not-has-[input[aria-invalid],textarea[aria-invalid]]:before:shadow-[0_-1px_--theme(--color-white/6%)] has-data-[align=inline-start]:**:[[data-size=sm]_input]:ps-1.5 has-data-[align=inline-end]:**:[[data-size=sm]_input]:pe-1.5 *:[[data-slot=input-control],[data-slot=textarea-control]]:contents *:[[data-slot=input-control],[data-slot=textarea-control]]:before:hidden has-[[data-align=block-start],[data-align=block-end]]:**:[input]:h-auto has-data-[align=inline-start]:**:[input]:ps-2 has-data-[align=inline-end]:**:[input]:pe-2 has-data-[align=block-end]:**:[input]:pt-1.5 has-data-[align=block-start]:**:[input]:pb-1.5 **:[textarea]:min-h-20.5 **:[textarea]:resize-none **:[textarea]:py-[calc(--spacing(3)-1px)] **:[textarea]:max-sm:min-h-23.5 **:[textarea_button]:rounded-[calc(var(--radius-md)-1px)]",
        className
      ),
      "data-slot": "input-group",
      role: "group",
      ...props
    }
  );
}
function InputGroupAddon({
  className,
  align = "inline-start",
  ...props
}) {
  return /* @__PURE__ */ jsx14(
    "div",
    {
      className: cn(inputGroupAddonVariants({ align }), className),
      "data-align": align,
      "data-slot": "input-group-addon",
      onMouseDown: (e) => {
        const target = e.target;
        const isInteractive = target.closest(
          "button, a, input, select, textarea, [role='button'], [role='combobox'], [role='listbox'], [data-slot='select-trigger']"
        );
        if (isInteractive) return;
        e.preventDefault();
        const parent = e.currentTarget.parentElement;
        const input = parent?.querySelector("input, textarea");
        if (input && !parent?.querySelector("input:focus, textarea:focus")) {
          input.focus();
        }
      },
      ...props
    }
  );
}

// src/ui/separator.tsx
import { Separator as SeparatorPrimitive } from "@base-ui/react/separator";
import { jsx as jsx15 } from "react/jsx-runtime";
function Separator({
  className,
  orientation = "horizontal",
  ...props
}) {
  return /* @__PURE__ */ jsx15(
    SeparatorPrimitive,
    {
      className: cn(
        "shrink-0 bg-border data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-full data-[orientation=vertical]:w-px data-[orientation=vertical]:not-[[class^='h-']]:not-[[class*='_h-']]:self-stretch",
        className
      ),
      "data-slot": "separator",
      orientation,
      ...props
    }
  );
}

// src/lib/attendees.ts
var EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/;
function isValidEmail(value) {
  return EMAIL_RE.test(value.trim());
}
var emailKey = (email) => email.trim().toLowerCase();
function parseAttendee(raw) {
  const input = raw.trim();
  if (!input) return null;
  const angled = /^(.*?)<([^<>]+)>$/.exec(input);
  if (angled) {
    const email = angled[2].trim();
    if (!isValidEmail(email)) return null;
    const name = angled[1].trim().replace(/^["']|["']$/g, "").trim();
    return name ? { email, name, status: "pending" } : { email, status: "pending" };
  }
  if (!isValidEmail(input)) return null;
  return { email: input, status: "pending" };
}
function splitAttendeeInput(raw) {
  return raw.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
}
function addAttendee(list, raw) {
  const parsed = parseAttendee(raw);
  if (!parsed) return null;
  const current = list ?? [];
  if (current.some((a) => emailKey(a.email) === emailKey(parsed.email))) return null;
  return [...current, parsed];
}
function addAttendees(list, raw) {
  let next = null;
  for (const entry of splitAttendeeInput(raw)) {
    const grown = addAttendee(next ?? list, entry);
    if (grown) next = grown;
  }
  return next;
}
function removeAttendee(list, email) {
  return (list ?? []).filter((a) => emailKey(a.email) !== emailKey(email));
}
function attendeeLabel(a) {
  return a.name?.trim() || a.email;
}
function initialsFor(a) {
  const source = a.name?.trim() || a.email.split("@")[0] || "";
  const words = source.split(/[\s._\-+]+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) {
    const letters = words[0].replace(/[^\p{L}\p{N}]/gu, "");
    return (letters.slice(0, 2) || "?").toUpperCase();
  }
  return (words[0][0] + words[1][0]).toUpperCase();
}
function avatarHue(email) {
  const key = emailKey(email);
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h % 360;
}
var attendeeStatus = (a) => a.status ?? "pending";
function summarize(list) {
  const s = {
    total: 0,
    accepted: 0,
    declined: 0,
    tentative: 0,
    pending: 0
  };
  for (const a of list ?? []) {
    s.total++;
    s[attendeeStatus(a)]++;
  }
  return s;
}
function summaryLabel(list) {
  const s = summarize(list);
  if (s.total === 0) return "No guests";
  const head = `${s.total} guest${s.total === 1 ? "" : "s"}`;
  const parts = [];
  if (s.accepted) parts.push(`${s.accepted} yes`);
  if (s.declined) parts.push(`${s.declined} no`);
  if (s.tentative) parts.push(`${s.tentative} maybe`);
  return parts.length ? `${head} \xB7 ${parts.join(", ")}` : head;
}
var CYCLE = ["pending", "accepted", "tentative", "declined"];
function cycleStatus(status) {
  const i = CYCLE.indexOf(status ?? "pending");
  return CYCLE[(i + 1) % CYCLE.length];
}
var STATUS_LABEL = {
  accepted: "Accepted",
  declined: "Declined",
  tentative: "Maybe",
  pending: "Awaiting reply"
};
function isJoinableUrl(url) {
  if (!url) return false;
  try {
    const u = new URL(url.trim());
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}
function shortUrl(url) {
  try {
    const u = new URL(url.trim());
    const path = u.pathname === "/" ? "" : u.pathname;
    return `${u.host}${path}`.replace(/\/$/, "");
  } catch {
    return url.trim();
  }
}

// src/calendar/rrule-builder.tsx
import { Check, ChevronDown, ChevronLeft as ChevronLeft2, Repeat } from "lucide-react";
import {
  useEffect as useEffect3,
  useRef as useRef6,
  useState as useState4
} from "react";

// src/lib/rrule.ts
var WEEKDAY_CODES = [
  "SU",
  "MO",
  "TU",
  "WE",
  "TH",
  "FR",
  "SA"
];
var WEEKDAY_INDEX = {
  SU: 0,
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6
};
var WORKWEEK = ["MO", "TU", "WE", "TH", "FR"];
var weekdayCodeOf = (date) => WEEKDAY_CODES[date.getDay()];
var pad2 = (n, width = 2) => String(n).padStart(width, "0");
var daysInMonth = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();
var toInt = (raw) => {
  if (!/^[+-]?\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) ? n : null;
};
var toIntList = (raw, ok) => {
  if (raw === "") return null;
  const out = [];
  for (const item of raw.split(",")) {
    const n = toInt(item);
    if (n === null || !ok(n)) return null;
    out.push(n);
  }
  return out;
};
var listJoin = (items, conjunction) => {
  if (items.length === 0) return "";
  if (items.length === 1) return items[0];
  return `${items.slice(0, -1).join(", ")} ${conjunction} ${items[items.length - 1]}`;
};
var FREQS = ["DAILY", "WEEKLY", "MONTHLY", "YEARLY"];
var BYDAY_TOKEN = /^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/;
var UNTIL_FORM = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/;
var KNOWN = /* @__PURE__ */ new Set([
  "FREQ",
  "INTERVAL",
  "BYDAY",
  "BYMONTHDAY",
  "BYMONTH",
  "BYSETPOS",
  "COUNT",
  "UNTIL",
  "WKST"
]);
var parseByDay = (raw) => {
  if (raw === "") return null;
  const out = [];
  for (const token of raw.split(",")) {
    const m = BYDAY_TOKEN.exec(token);
    if (!m) return null;
    const weekday = m[2];
    if (m[1] === void 0) {
      out.push({ weekday });
      continue;
    }
    const ordinal = toInt(m[1]);
    if (ordinal === null || ordinal === 0 || Math.abs(ordinal) > 53) {
      return null;
    }
    out.push({ weekday, ordinal });
  }
  return out;
};
var parseUntil = (raw) => {
  const m = UNTIL_FORM.exec(raw);
  if (!m) return null;
  const [, y, mo, d, h, mi, s, z] = m;
  const year = Number(y);
  const month = Number(mo);
  const day = Number(d);
  if (month < 1 || month > 12) return null;
  if (day < 1 || day > daysInMonth(year, month)) return null;
  if (h === void 0) return { year, month, day };
  const hour = Number(h);
  const minute = Number(mi);
  const second = Number(s);
  if (hour > 23 || minute > 59 || second > 60) return null;
  const until = { year, month, day, time: { hour, minute, second } };
  if (z) until.utc = true;
  return until;
};
var parseRRule = (rule) => {
  if (typeof rule !== "string") return null;
  let body = rule.trim();
  if (/^RRULE:/i.test(body)) body = body.slice(6).trim();
  body = body.replace(/;+$/, "");
  if (body === "") return null;
  const seen = /* @__PURE__ */ new Set();
  const parts = {};
  const extra = [];
  for (const segment of body.split(";")) {
    const eq = segment.indexOf("=");
    if (eq <= 0) return null;
    const name = segment.slice(0, eq).trim().toUpperCase();
    const value = segment.slice(eq + 1).trim();
    if (!/^[A-Z][A-Z0-9-]*$/.test(name)) return null;
    if (seen.has(name)) return null;
    seen.add(name);
    if (!KNOWN.has(name)) {
      if (value === "") return null;
      extra.push({ name, value });
      continue;
    }
    const upper = value.toUpperCase();
    switch (name) {
      case "FREQ": {
        if (!FREQS.includes(upper)) return null;
        parts.freq = upper;
        break;
      }
      case "INTERVAL": {
        const n = toInt(value);
        if (n === null || n < 1) return null;
        parts.interval = n;
        break;
      }
      case "BYDAY": {
        const byDay = parseByDay(upper);
        if (!byDay) return null;
        parts.byDay = byDay;
        break;
      }
      case "BYMONTHDAY": {
        const list = toIntList(
          value,
          (n) => n !== 0 && n >= -31 && n <= 31
        );
        if (!list) return null;
        parts.byMonthDay = list;
        break;
      }
      case "BYMONTH": {
        const list = toIntList(value, (n) => n >= 1 && n <= 12);
        if (!list) return null;
        parts.byMonth = list;
        break;
      }
      case "BYSETPOS": {
        const list = toIntList(
          value,
          (n) => n !== 0 && n >= -366 && n <= 366
        );
        if (!list) return null;
        parts.bySetPos = list;
        break;
      }
      case "COUNT": {
        const n = toInt(value);
        if (n === null || n < 1) return null;
        parts.count = n;
        break;
      }
      case "UNTIL": {
        const until = parseUntil(upper);
        if (!until) return null;
        parts.until = until;
        break;
      }
      case "WKST": {
        if (!WEEKDAY_CODES.includes(upper)) return null;
        parts.wkst = upper;
        break;
      }
    }
  }
  if (!parts.freq) return null;
  if (parts.count !== void 0 && parts.until !== void 0) return null;
  if (extra.length > 0) parts.extra = extra;
  return parts;
};
var orderIn = (weekday, wkst) => (WEEKDAY_INDEX[weekday] - WEEKDAY_INDEX[wkst] + 7) % 7;
var sortByDay = (byDay, wkst) => {
  const list = [...byDay];
  if (list.some((d) => d.ordinal !== void 0)) return list;
  return list.sort((a, b) => orderIn(a.weekday, wkst) - orderIn(b.weekday, wkst));
};
var formatByDay = (d) => d.ordinal === void 0 ? d.weekday : `${d.ordinal}${d.weekday}`;
var formatUntilValue = (until) => {
  const date = `${pad2(until.year, 4)}${pad2(until.month)}${pad2(until.day)}`;
  if (!until.time) return date;
  const { hour, minute, second } = until.time;
  return `${date}T${pad2(hour)}${pad2(minute)}${pad2(second)}${until.utc ? "Z" : ""}`;
};
var serializeRRule = (parts, opts = {}) => {
  if (parts.count !== void 0 && parts.until !== void 0) {
    throw new RangeError(
      "RRULE cannot carry both COUNT and UNTIL (RFC 5545 \xA73.3.10)"
    );
  }
  const wkst = parts.wkst ?? "MO";
  const segments = [`FREQ=${parts.freq}`];
  if (parts.interval !== void 0 && parts.interval !== 1) {
    segments.push(`INTERVAL=${parts.interval}`);
  }
  if (parts.wkst !== void 0 && parts.wkst !== "MO") {
    segments.push(`WKST=${parts.wkst}`);
  }
  if (parts.byMonth?.length) segments.push(`BYMONTH=${parts.byMonth.join(",")}`);
  if (parts.byMonthDay?.length) {
    segments.push(`BYMONTHDAY=${parts.byMonthDay.join(",")}`);
  }
  if (parts.byDay?.length) {
    segments.push(
      `BYDAY=${sortByDay(parts.byDay, wkst).map(formatByDay).join(",")}`
    );
  }
  if (parts.bySetPos?.length) {
    segments.push(`BYSETPOS=${parts.bySetPos.join(",")}`);
  }
  if (parts.count !== void 0) segments.push(`COUNT=${parts.count}`);
  if (parts.until !== void 0) {
    segments.push(`UNTIL=${formatUntilValue(parts.until)}`);
  }
  for (const { name, value } of parts.extra ?? []) {
    segments.push(`${name}=${value}`);
  }
  return (opts.prefix ? "RRULE:" : "") + segments.join(";");
};
var withEnd = (parts, end) => {
  const rest = { ...parts };
  delete rest.count;
  delete rest.until;
  if (end.type === "count") rest.count = end.count;
  if (end.type === "until") rest.until = end.until;
  return rest;
};
var endOf = (parts) => {
  if (parts.count !== void 0) return { type: "count", count: parts.count };
  if (parts.until !== void 0) return { type: "until", until: parts.until };
  return { type: "never" };
};
var untilToDate = (until) => new Date(
  until.year,
  until.month - 1,
  until.day,
  until.time?.hour ?? 0,
  until.time?.minute ?? 0,
  until.time?.second ?? 0,
  0
);
var untilFromDate = (date, opts = {}) => {
  const until = {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate()
  };
  if (opts.withTime) {
    until.time = {
      hour: date.getHours(),
      minute: date.getMinutes(),
      second: date.getSeconds()
    };
    if (opts.utc !== false) until.utc = true;
  }
  return until;
};
var DEFAULT_WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday"
];
var DEFAULT_WEEKDAYS_SHORT = [
  "Sun",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat"
];
var DEFAULT_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December"
];
var DEFAULT_MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec"
];
var DEFAULT_ORDINALS = [
  "first",
  "second",
  "third",
  "fourth",
  "fifth"
];
var DEFAULT_DESCRIBE_OPTIONS = {
  weekdays: DEFAULT_WEEKDAYS,
  weekdaysShort: DEFAULT_WEEKDAYS_SHORT,
  months: DEFAULT_MONTHS,
  monthsShort: DEFAULT_MONTHS_SHORT,
  ordinals: DEFAULT_ORDINALS,
  lastOrdinal: "last",
  fallback: "Custom rule"
};
var resolveNames = (opts = {}) => {
  const monthsShort = opts.monthsShort ?? DEFAULT_MONTHS_SHORT;
  return {
    weekdays: opts.weekdays ?? DEFAULT_WEEKDAYS,
    weekdaysShort: opts.weekdaysShort ?? DEFAULT_WEEKDAYS_SHORT,
    months: opts.months ?? DEFAULT_MONTHS,
    monthsShort,
    ordinals: opts.ordinals ?? DEFAULT_ORDINALS,
    lastOrdinal: opts.lastOrdinal ?? "last",
    formatUntil: opts.formatUntil ?? ((until) => `${until.day} ${monthsShort[until.month - 1]} ${until.year}`),
    fallback: opts.fallback ?? "Custom rule"
  };
};
var ordinalWord = (n, names) => {
  if (n === -1) return names.lastOrdinal;
  const magnitude = Math.abs(n);
  const word = names.ordinals[magnitude - 1] ?? `${magnitude}th`;
  return n < 0 ? `${word} to ${names.lastOrdinal}` : word;
};
var sameWeekdaySet = (byDay, expected) => {
  if (byDay.length !== expected.length) return false;
  if (byDay.some((d) => d.ordinal !== void 0)) return false;
  const got = new Set(byDay.map((d) => d.weekday));
  return got.size === expected.length && expected.every((w) => got.has(w));
};
var weekdayList = (byDay, wkst, names, conjunction = "and") => listJoin(
  sortByDay(byDay, wkst).map(
    (d) => names.weekdaysShort[WEEKDAY_INDEX[d.weekday]]
  ),
  conjunction
);
var nthWeekdayPhrase = (parts, names) => {
  const byDay = parts.byDay;
  if (!byDay?.length) return null;
  const ordinals = byDay.map((d) => d.ordinal).filter((o) => o !== void 0);
  const setPos = parts.bySetPos?.length === 1 ? parts.bySetPos[0] : void 0;
  let position;
  if (ordinals.length === byDay.length && new Set(ordinals).size === 1) {
    position = ordinals[0];
  } else if (ordinals.length === 0 && setPos !== void 0) {
    position = setPos;
  }
  if (position === void 0) return null;
  const wkst = parts.wkst ?? "MO";
  const subject = sameWeekdaySet(
    byDay.map((d) => ({ weekday: d.weekday })),
    WORKWEEK
  ) ? "weekday" : byDay.length === 1 ? names.weekdays[WEEKDAY_INDEX[byDay[0].weekday]] : weekdayList(byDay, wkst, names, "or");
  return `the ${ordinalWord(position, names)} ${subject}`;
};
var monthDayPhrase = (days, names) => {
  const negatives = days.filter((d) => d < 0);
  if (negatives.length === days.length) {
    return listJoin(
      days.map((d) => `the ${ordinalWord(d, names)} day`),
      "and"
    );
  }
  const label = days.length === 1 ? "day" : "days";
  return `${label} ${listJoin(days.map(String), "and")}`;
};
var monthList = (months, names) => listJoin(
  months.map((m) => names.months[m - 1]),
  "and"
);
var everyPhrase = (unit, interval) => interval === 1 ? `Every ${unit}` : `Every ${interval} ${unit}s`;
var describeDaily = (parts, names) => {
  const base = everyPhrase("day", parts.interval ?? 1);
  const wkst = parts.wkst ?? "MO";
  return parts.byDay?.length ? `${base} on ${weekdayList(parts.byDay, wkst, names)}` : base;
};
var describeWeekly = (parts, names) => {
  const interval = parts.interval ?? 1;
  const wkst = parts.wkst ?? "MO";
  const byDay = parts.byDay;
  if (interval === 1 && byDay && sameWeekdaySet(byDay, WORKWEEK)) {
    return "Every weekday";
  }
  const base = everyPhrase("week", interval);
  return byDay?.length ? `${base} on ${weekdayList(byDay, wkst, names)}` : base;
};
var monthlyClause = (parts, names) => {
  const nth = nthWeekdayPhrase(parts, names);
  if (nth) return nth;
  if (parts.byMonthDay?.length) return monthDayPhrase(parts.byMonthDay, names);
  if (parts.byDay?.length) {
    return weekdayList(parts.byDay, parts.wkst ?? "MO", names);
  }
  return null;
};
var describeMonthly = (parts, names) => {
  const base = everyPhrase("month", parts.interval ?? 1);
  const clause = monthlyClause(parts, names);
  return clause ? `${base} on ${clause}` : base;
};
var describeYearly = (parts, names) => {
  const base = everyPhrase("year", parts.interval ?? 1);
  const months = parts.byMonth;
  const nth = nthWeekdayPhrase(parts, names);
  if (!months?.length) {
    const clause2 = monthlyClause(parts, names);
    return clause2 ? `${base} on ${clause2}` : base;
  }
  if (nth) return `${base} on ${nth} of ${monthList(months, names)}`;
  if (parts.byMonthDay?.length === 1 && parts.byMonthDay[0] > 0) {
    return `${base} on ${parts.byMonthDay[0]} ${monthList(months, names)}`;
  }
  const clause = monthlyClause(parts, names);
  return clause ? `${base} in ${monthList(months, names)} on ${clause}` : `${base} in ${monthList(months, names)}`;
};
var describeRRule = (rule, opts = {}) => {
  const names = resolveNames(opts);
  const parts = typeof rule === "string" ? parseRRule(rule) : rule;
  if (!parts) return names.fallback;
  let text;
  switch (parts.freq) {
    case "DAILY":
      text = describeDaily(parts, names);
      break;
    case "WEEKLY":
      text = describeWeekly(parts, names);
      break;
    case "MONTHLY":
      text = describeMonthly(parts, names);
      break;
    case "YEARLY":
      text = describeYearly(parts, names);
      break;
    default:
      return names.fallback;
  }
  if (parts.count !== void 0) {
    text += parts.count === 1 ? ", once" : `, ${parts.count} times`;
  } else if (parts.until !== void 0) {
    text += `, until ${names.formatUntil(parts.until)}`;
  }
  return text;
};
var isExpressible = (rule) => {
  const parts = typeof rule === "string" ? parseRRule(rule) : rule;
  if (!parts) return false;
  if (!FREQS.includes(parts.freq)) return false;
  if (parts.extra?.length) return false;
  if (parts.count !== void 0 && parts.until !== void 0) return false;
  if (parts.interval !== void 0 && parts.interval < 1) return false;
  const byDay = parts.byDay ?? [];
  const byMonth = parts.byMonth ?? [];
  const byMonthDay = parts.byMonthDay ?? [];
  const bySetPos = parts.bySetPos ?? [];
  if (byMonth.length > 1 || byMonthDay.length > 1 || bySetPos.length > 1) {
    return false;
  }
  if (byDay.length > 0 && byMonthDay.length > 0) return false;
  if (bySetPos.length > 0 && byDay.length !== 1) return false;
  const ordinals = byDay.filter((d) => d.ordinal !== void 0);
  if (ordinals.length > 0) {
    if (byDay.length > 1) return false;
    if (bySetPos.length > 0) return false;
    const n = ordinals[0].ordinal;
    if (n === 0 || Math.abs(n) > 5) return false;
  }
  if (bySetPos.length === 1 && Math.abs(bySetPos[0]) > 5) return false;
  switch (parts.freq) {
    case "DAILY":
      return byDay.length === 0 && byMonthDay.length === 0 && byMonth.length === 0;
    case "WEEKLY":
      return byMonthDay.length === 0 && byMonth.length === 0 && bySetPos.length === 0 && ordinals.length === 0;
    case "MONTHLY":
      return byMonth.length === 0;
    case "YEARLY":
      return byMonth.length === 1 || byMonth.length === 0 && byDay.length === 0 && byMonthDay.length === 0;
    default:
      return false;
  }
};
var PRESET_IDS = [
  "none",
  "daily",
  "weekly",
  "weekdays",
  "monthly-day",
  "monthly-nth",
  "yearly",
  "custom"
];
var nthWeekdayOfMonth = (date) => {
  const day = date.getDate();
  const nth = Math.ceil(day / 7);
  const monthLength = daysInMonth(date.getFullYear(), date.getMonth() + 1);
  return day + 7 > monthLength ? -1 : nth;
};
var presetsFor = (date, opts = {}) => {
  const names = resolveNames(opts);
  const weekday = weekdayCodeOf(date);
  const weekdayName = names.weekdays[date.getDay()];
  const dayOfMonth = date.getDate();
  const month = date.getMonth() + 1;
  const nth = nthWeekdayOfMonth(date);
  const nthWord = ordinalWord(nth, names);
  return [
    { id: "none", label: opts.noneLabel ?? "Does not repeat", rule: null },
    { id: "daily", label: "Daily", rule: "FREQ=DAILY" },
    {
      id: "weekly",
      label: `Weekly on ${weekdayName}`,
      rule: `FREQ=WEEKLY;BYDAY=${weekday}`
    },
    {
      id: "weekdays",
      label: "Every weekday (Mon\u2013Fri)",
      rule: `FREQ=WEEKLY;BYDAY=${WORKWEEK.join(",")}`
    },
    {
      id: "monthly-day",
      label: `Monthly on day ${dayOfMonth}`,
      rule: `FREQ=MONTHLY;BYMONTHDAY=${dayOfMonth}`
    },
    {
      id: "monthly-nth",
      label: `Monthly on the ${nthWord} ${weekdayName}`,
      rule: `FREQ=MONTHLY;BYDAY=${nth}${weekday}`
    },
    {
      id: "yearly",
      label: `Annually on ${dayOfMonth} ${names.months[month - 1]}`,
      rule: `FREQ=YEARLY;BYMONTH=${month};BYMONTHDAY=${dayOfMonth}`
    },
    { id: "custom", label: opts.customLabel ?? "Custom\u2026", rule: null }
  ];
};
var presetIdFor = (rule, date) => {
  if (rule === null || rule === void 0 || rule === "") return "none";
  const parts = typeof rule === "string" ? parseRRule(rule) : rule;
  if (!parts) return "custom";
  const normalised = serializeRRule(parts);
  for (const preset of presetsFor(date)) {
    if (!preset.rule) continue;
    const presetParts = parseRRule(preset.rule);
    if (presetParts && serializeRRule(presetParts) === normalised) {
      return preset.id;
    }
  }
  return "custom";
};

// src/calendar/rrule-builder.tsx
import { jsx as jsx16, jsxs as jsxs10 } from "react/jsx-runtime";
var DEFAULT_COUNT = 10;
var forwardNth = (date) => Math.ceil(date.getDate() / 7);
var monthlyModeOf = (parts) => {
  const ordinal = parts.byDay?.[0]?.ordinal ?? parts.bySetPos?.[0];
  if (ordinal === void 0) return "day";
  return ordinal < 0 ? "last" : "nth";
};
var bare = (parts) => {
  const next = { ...parts };
  delete next.byDay;
  delete next.byMonthDay;
  delete next.byMonth;
  delete next.bySetPos;
  return next;
};
var setMonthlyMode = (parts, mode, date) => {
  const next = bare(parts);
  if (parts.byMonth?.length) next.byMonth = [...parts.byMonth];
  if (mode === "day") {
    next.byMonthDay = [date.getDate()];
    return next;
  }
  next.byDay = [
    {
      weekday: weekdayCodeOf(date),
      ordinal: mode === "last" ? -1 : forwardNth(date)
    }
  ];
  return next;
};
var setFreq = (parts, freq, date) => {
  if (freq === parts.freq) return parts;
  const next = bare({ ...parts, freq });
  switch (freq) {
    case "DAILY":
      return next;
    case "WEEKLY":
      return { ...next, byDay: [{ weekday: weekdayCodeOf(date) }] };
    case "MONTHLY":
      return setMonthlyMode(next, carriedMode(parts), date);
    case "YEARLY":
      return setMonthlyMode(
        { ...next, byMonth: [date.getMonth() + 1] },
        carriedMode(parts),
        date
      );
  }
};
var carriedMode = (parts) => parts.freq === "MONTHLY" || parts.freq === "YEARLY" ? monthlyModeOf(parts) : "day";
var defaultPartsFor = (date) => ({
  freq: "WEEKLY",
  byDay: [{ weekday: weekdayCodeOf(date) }]
});
var toggleWeekday = (parts, weekday) => {
  const current = parts.byDay ?? [];
  const has = current.some((d) => d.weekday === weekday);
  if (has && current.length === 1) return parts;
  return {
    ...parts,
    byDay: has ? current.filter((d) => d.weekday !== weekday) : [...current, { weekday }]
  };
};
var parseInterval = (raw) => {
  if (!/^\d+$/.test(raw.trim())) return null;
  const n = Number(raw.trim());
  return n >= 1 && n <= 999 ? n : null;
};
var parseCount = parseInterval;
var defaultUntilDate = (date, freq) => {
  const out = new Date(date);
  out.setHours(0, 0, 0, 0);
  const months = { DAILY: 1, WEEKLY: 3, MONTHLY: 12, YEARLY: 60 }[freq];
  out.setMonth(out.getMonth() + months);
  return out;
};
var pad22 = (n) => String(n).padStart(2, "0");
var untilInputValue = (parts) => {
  const until = parts.until;
  if (!until) return "";
  return `${String(until.year).padStart(4, "0")}-${pad22(until.month)}-${pad22(until.day)}`;
};
var dateFromInputValue = (value) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const [, y, mo, d] = m;
  const date = new Date(Number(y), Number(mo) - 1, Number(d));
  return Number.isNaN(date.getTime()) ? null : date;
};
var EASE2 = "cubic-bezier(0.2, 0.8, 0.2, 1)";
var reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
var GHOST_ROW = cn(
  "flex w-full items-center gap-2 rounded-lg border border-transparent bg-transparent",
  "px-2 py-1 text-left text-xs transition-[background-color,border-color] duration-150",
  "hover:border-input hover:bg-background dark:hover:bg-transparent dark:hover:bg-input/32",
  "focus-visible:border-input focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/24"
);
var SEGMENT = cn(
  "cursor-pointer rounded-[calc(var(--radius-md)-2px)] px-2 py-0.5 text-[11px]",
  "text-muted-foreground transition-colors hover:text-foreground",
  "aria-checked:bg-background aria-checked:text-foreground aria-checked:shadow-xs/5"
);
var ORDINAL_WORDS = ["first", "second", "third", "fourth", "fifth"];
var MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec"
];
var WEEKDAY_INITIALS = ["S", "M", "T", "W", "T", "F", "S"];
var WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday"
];
function revealBody(el) {
  if (!el || reduced() || el.dataset.revealed !== void 0) return;
  el.dataset.revealed = "";
  el.animate(
    [
      { opacity: 0, transform: "translateY(-4px)" },
      { opacity: 1, transform: "none" }
    ],
    { duration: 160, easing: EASE2 }
  );
}
function Row({ label, children }) {
  return /* @__PURE__ */ jsxs10("div", { className: "flex items-center justify-between gap-2", children: [
    /* @__PURE__ */ jsx16("span", { className: "shrink-0 text-[11px] text-muted-foreground", children: label }),
    children
  ] });
}
function Segmented({
  label,
  options,
  value,
  onSelect,
  className
}) {
  return /* @__PURE__ */ jsx16(
    "div",
    {
      role: "radiogroup",
      "aria-label": label,
      className: cn(
        "flex items-center gap-0.5 rounded-md bg-muted p-0.5",
        className
      ),
      children: options.map((o) => /* @__PURE__ */ jsx16(
        "button",
        {
          type: "button",
          role: "radio",
          "aria-checked": value === o.key,
          title: o.title,
          onClick: () => onSelect(o.key),
          className: SEGMENT,
          children: o.label
        },
        o.key
      ))
    }
  );
}
function RRuleBuilder({
  value,
  date,
  onChange,
  readOnly = false,
  describeOptions,
  triggerRef,
  className
}) {
  const [open, setOpen] = useState4(false);
  const [page, setPage] = useState4("presets");
  const [typing, setTyping] = useState4({});
  const rootRef = useRef6(null);
  const parts = value ? parseRRule(value) : null;
  const editable = !value || parts !== null && isExpressible(parts);
  const summary = value ? describeRRule(value, describeOptions) : describeOptions?.noneLabel ?? "Does not repeat";
  useEffect3(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      const root = rootRef.current;
      if (!root || !root.contains(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      triggerRef?.current?.focus();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [open, triggerRef]);
  if (readOnly || !editable) {
    return /* @__PURE__ */ jsxs10(
      "div",
      {
        className: cn("flex items-center gap-2 px-2 py-1 text-xs", className),
        title: !editable ? value : void 0,
        children: [
          /* @__PURE__ */ jsx16(Repeat, { "aria-hidden": true, className: "size-3.5 shrink-0 text-muted-foreground" }),
          /* @__PURE__ */ jsx16("span", { className: "min-w-0 flex-1 truncate text-foreground", children: summary }),
          !editable ? /* @__PURE__ */ jsx16("span", { className: "shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground", children: "Custom rule" }) : null
        ]
      }
    );
  }
  const commit = (next) => onChange(serializeRRule(next));
  const current = parts ?? defaultPartsFor(date);
  const end = endOf(current);
  const setEnd = (next) => commit(withEnd(current, next));
  const presets = presetsFor(date, describeOptions);
  const activeId = presetIdFor(value ?? null, date);
  const pickPreset = (id, rule) => {
    if (id === "custom") {
      if (!parts) commit(defaultPartsFor(date));
      setPage("custom");
      return;
    }
    onChange(rule ?? void 0);
    setOpen(false);
  };
  const interval = current.interval ?? 1;
  const monthlyMode = monthlyModeOf(current);
  const anchorWeekday = WEEKDAY_NAMES[date.getDay()];
  const nthWord = ORDINAL_WORDS[forwardNth(date) - 1] ?? "fifth";
  const FREQ_OPTIONS = [
    { key: "DAILY", label: interval === 1 ? "day" : "days" },
    { key: "WEEKLY", label: interval === 1 ? "week" : "weeks" },
    { key: "MONTHLY", label: interval === 1 ? "month" : "months" },
    { key: "YEARLY", label: interval === 1 ? "year" : "years" }
  ];
  return /* @__PURE__ */ jsxs10("div", { ref: rootRef, className: cn("flex flex-col gap-1", className), children: [
    /* @__PURE__ */ jsxs10(
      "button",
      {
        ref: triggerRef,
        type: "button",
        "aria-expanded": open,
        "aria-label": `Recurrence \u2014 ${summary}`,
        className: cn(GHOST_ROW, "group"),
        onClick: () => {
          setOpen((v) => !v);
          setPage(activeId === "custom" ? "custom" : "presets");
        },
        children: [
          /* @__PURE__ */ jsx16(Repeat, { "aria-hidden": true, className: "size-3.5 shrink-0 text-muted-foreground" }),
          /* @__PURE__ */ jsx16("span", { className: "min-w-0 flex-1 truncate text-foreground", children: summary }),
          /* @__PURE__ */ jsx16(
            ChevronDown,
            {
              "aria-hidden": true,
              className: cn(
                "size-3 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none",
                open && "rotate-180"
              )
            }
          )
        ]
      }
    ),
    open ? /* @__PURE__ */ jsx16(
      "div",
      {
        ref: revealBody,
        className: "max-h-[min(20rem,45vh)] overflow-y-auto rounded-lg border bg-background/40 p-1.5 dark:bg-input/16",
        children: page === "presets" ? /* @__PURE__ */ jsx16("div", { role: "radiogroup", "aria-label": "Repeat", className: "flex flex-col", children: presets.map((p) => /* @__PURE__ */ jsxs10(
          "button",
          {
            type: "button",
            role: "radio",
            "aria-checked": activeId === p.id,
            onClick: () => pickPreset(p.id, p.rule),
            className: cn(
              "flex items-center gap-2 rounded-md px-2 py-1 text-left text-xs transition-colors",
              "text-foreground hover:bg-accent",
              activeId === p.id && "bg-accent/60"
            ),
            children: [
              /* @__PURE__ */ jsx16(
                Check,
                {
                  "aria-hidden": true,
                  className: cn(
                    "size-3 shrink-0 text-muted-foreground",
                    activeId !== p.id && "opacity-0"
                  )
                }
              ),
              /* @__PURE__ */ jsx16("span", { className: "min-w-0 flex-1 truncate", children: p.label })
            ]
          },
          p.id
        )) }) : /* @__PURE__ */ jsxs10("div", { className: "flex flex-col gap-2 p-1", children: [
          /* @__PURE__ */ jsxs10("div", { className: "flex items-center gap-1", children: [
            /* @__PURE__ */ jsx16(
              "button",
              {
                type: "button",
                "aria-label": "Back to repeat presets",
                className: "-ml-1 inline-flex size-5 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
                onClick: () => setPage("presets"),
                children: /* @__PURE__ */ jsx16(ChevronLeft2, { "aria-hidden": true, className: "size-3.5" })
              }
            ),
            /* @__PURE__ */ jsx16("span", { className: "text-[11px] text-muted-foreground", children: "Custom recurrence" })
          ] }),
          /* @__PURE__ */ jsx16(Row, { label: "Repeat every", children: /* @__PURE__ */ jsxs10("div", { className: "flex items-center gap-1.5", children: [
            /* @__PURE__ */ jsx16(
              Input,
              {
                type: "number",
                min: 1,
                max: 999,
                size: "sm",
                "aria-label": "Repeat interval",
                className: "w-14",
                value: typing.interval ?? String(interval),
                onChange: (e) => {
                  const raw = e.target.value;
                  setTyping((t) => ({ ...t, interval: raw }));
                  const n = parseInterval(raw);
                  if (n !== null) commit({ ...current, interval: n });
                },
                onBlur: () => setTyping((t) => ({ ...t, interval: void 0 }))
              }
            ),
            /* @__PURE__ */ jsx16(
              Segmented,
              {
                label: "Repeat unit",
                value: current.freq,
                options: FREQ_OPTIONS,
                onSelect: (key) => commit(setFreq(current, key, date))
              }
            )
          ] }) }),
          current.freq === "WEEKLY" ? /* @__PURE__ */ jsx16(
            "div",
            {
              className: "flex items-center justify-between gap-0.5",
              role: "group",
              "aria-label": "Repeat on",
              children: WEEKDAY_CODES.map((code, i) => {
                const on = (current.byDay ?? []).some(
                  (d) => d.weekday === code
                );
                return /* @__PURE__ */ jsx16(
                  "button",
                  {
                    type: "button",
                    "aria-pressed": on,
                    "aria-label": WEEKDAY_NAMES[i],
                    onClick: () => commit(toggleWeekday(current, code)),
                    className: cn(
                      "size-6 rounded-full text-[11px] transition-colors",
                      on ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground"
                    ),
                    children: WEEKDAY_INITIALS[i]
                  },
                  code
                );
              })
            }
          ) : null,
          current.freq === "YEARLY" ? /* @__PURE__ */ jsx16(
            "div",
            {
              role: "radiogroup",
              "aria-label": "Month",
              className: "grid grid-cols-6 gap-0.5",
              children: MONTHS_SHORT.map((m, i) => {
                const on = (current.byMonth ?? [])[0] === i + 1;
                return /* @__PURE__ */ jsx16(
                  "button",
                  {
                    type: "button",
                    role: "radio",
                    "aria-checked": on,
                    onClick: () => commit({ ...current, byMonth: [i + 1] }),
                    className: cn(
                      "rounded-md py-0.5 text-[11px] transition-colors",
                      on ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground"
                    ),
                    children: m
                  },
                  m
                );
              })
            }
          ) : null,
          current.freq === "MONTHLY" || current.freq === "YEARLY" ? /* @__PURE__ */ jsx16(
            "div",
            {
              role: "radiogroup",
              "aria-label": "Repeat on",
              className: "flex flex-col gap-0.5",
              children: [
                ["day", `on day ${date.getDate()}`],
                ["nth", `on the ${nthWord} ${anchorWeekday}`],
                ["last", `on the last ${anchorWeekday}`]
              ].map(([mode, label]) => /* @__PURE__ */ jsxs10(
                "button",
                {
                  type: "button",
                  role: "radio",
                  "aria-checked": monthlyMode === mode,
                  onClick: () => commit(setMonthlyMode(current, mode, date)),
                  className: cn(
                    "flex items-center gap-2 rounded-md px-1.5 py-0.5 text-left text-[11px] transition-colors hover:bg-accent",
                    monthlyMode === mode ? "text-foreground" : "text-muted-foreground"
                  ),
                  children: [
                    /* @__PURE__ */ jsx16(
                      "span",
                      {
                        "aria-hidden": true,
                        className: cn(
                          "size-2 shrink-0 rounded-full",
                          monthlyMode === mode ? "bg-primary" : "bg-muted-foreground/30"
                        )
                      }
                    ),
                    label
                  ]
                },
                mode
              ))
            }
          ) : null,
          /* @__PURE__ */ jsx16(Separator, {}),
          /* @__PURE__ */ jsx16(Row, { label: "Ends", children: /* @__PURE__ */ jsx16(
            Segmented,
            {
              label: "Ends",
              value: end.type,
              options: [
                { key: "never", label: "Never" },
                { key: "until", label: "On" },
                { key: "count", label: "After" }
              ],
              onSelect: (key) => {
                if (key === "never") return setEnd({ type: "never" });
                if (key === "count") {
                  return setEnd({
                    type: "count",
                    count: current.count ?? DEFAULT_COUNT
                  });
                }
                setEnd({
                  type: "until",
                  until: current.until ?? untilFromDate(defaultUntilDate(date, current.freq))
                });
              }
            }
          ) }),
          end.type === "until" ? /* @__PURE__ */ jsx16(
            Input,
            {
              type: "date",
              size: "sm",
              "aria-label": "Repeat until",
              min: untilInputValue({
                ...current,
                until: untilFromDate(date)
              }),
              value: untilInputValue(current),
              onChange: (e) => {
                const picked = dateFromInputValue(e.target.value);
                if (!picked) return;
                setEnd({ type: "until", until: untilFromDate(picked) });
              }
            }
          ) : null,
          end.type === "count" ? /* @__PURE__ */ jsxs10("div", { className: "flex items-center gap-2", children: [
            /* @__PURE__ */ jsx16(
              Input,
              {
                type: "number",
                min: 1,
                max: 999,
                size: "sm",
                "aria-label": "Number of occurrences",
                className: "w-16",
                value: typing.count ?? String(end.count),
                onChange: (e) => {
                  const raw = e.target.value;
                  setTyping((t) => ({ ...t, count: raw }));
                  const n = parseCount(raw);
                  if (n !== null) setEnd({ type: "count", count: n });
                },
                onBlur: () => setTyping((t) => ({ ...t, count: void 0 }))
              }
            ),
            /* @__PURE__ */ jsx16("span", { className: "text-[11px] text-muted-foreground", children: end.count === 1 ? "time" : "times" })
          ] }) : null,
          /* @__PURE__ */ jsx16(
            "p",
            {
              "aria-live": "polite",
              className: "rounded-md bg-muted/60 px-2 py-1 text-[11px] text-muted-foreground",
              children: describeRRule(current, describeOptions)
            }
          ),
          /* @__PURE__ */ jsx16(
            "button",
            {
              type: "button",
              className: "self-start rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
              onClick: () => {
                onChange(void 0);
                setPage("presets");
                setOpen(false);
              },
              children: "Remove recurrence"
            }
          )
        ] })
      }
    ) : null
  ] });
}

// src/calendar/event-panel.tsx
import { Fragment as Fragment5, jsx as jsx17, jsxs as jsxs11 } from "react/jsx-runtime";
var PANEL_W = 320;
var GAP = 10;
var MARGIN = 8;
var EASE3 = "cubic-bezier(0.2, 0.8, 0.2, 1)";
function reduced2() {
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}
var GHOST_FIELD = cn(
  "border-transparent bg-transparent shadow-none before:hidden dark:bg-transparent",
  "transition-[background-color,border-color] duration-150",
  "hover:border-input hover:bg-background dark:hover:bg-input/32",
  "has-[input:focus-visible,textarea:focus-visible]:border-input",
  "has-[input:focus-visible,textarea:focus-visible]:bg-background",
  "dark:has-[input:focus-visible,textarea:focus-visible]:bg-input/32"
);
function formatDuration(minutes) {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (h === 0) return `${rest}min`;
  return rest === 0 ? `${h}h` : `${h}h ${rest}min`;
}
var freshDisclosure = (id) => ({
  id,
  fields: {},
  draft: "",
  invalid: false
});
var ADDABLE = [
  ["rrule", Repeat2, "Add recurrence"],
  ["location", MapPin, "Add location"],
  ["meetingUrl", Video, "Add video call"],
  ["attendees", UserPlus, "Add guests"]
];
function revealRow(el) {
  if (!el || reduced2() || el.dataset.revealed !== void 0) return;
  el.dataset.revealed = "";
  el.animate(
    [
      { opacity: 0, transform: "translateY(-4px)" },
      { opacity: 1, transform: "none" }
    ],
    { duration: 180, easing: EASE3 }
  );
}
var STATUS_RING = {
  accepted: "bg-emerald-500",
  declined: "bg-rose-500",
  tentative: "bg-amber-500",
  pending: "bg-muted-foreground/40"
};
function AttendeeChip({
  attendee,
  readOnly,
  onRemove,
  onCycle
}) {
  const hue = avatarHue(attendee.email);
  const status = attendeeStatus(attendee);
  const label = attendeeLabel(attendee);
  return /* @__PURE__ */ jsxs11(
    "li",
    {
      className: "group/att flex items-center gap-2 rounded-md py-0.5 pr-0.5 pl-px transition-colors hover:bg-accent/60",
      title: attendee.name ? `${attendee.name} \u2014 ${attendee.email}` : attendee.email,
      children: [
        /* @__PURE__ */ jsxs11("span", { className: "relative shrink-0", children: [
          /* @__PURE__ */ jsx17(
            "span",
            {
              "aria-hidden": true,
              className: cn(
                "grid size-6 place-items-center rounded-full text-[10px] font-medium tabular-nums",
                status === "declined" && "opacity-56"
              ),
              style: {
                backgroundColor: `color-mix(in oklab, hsl(${hue} 68% 50%) 18%, transparent)`,
                color: `color-mix(in oklab, hsl(${hue} 68% 46%) 72%, var(--foreground))`
              },
              children: initialsFor(attendee)
            }
          ),
          /* @__PURE__ */ jsx17(
            "span",
            {
              "aria-hidden": true,
              className: cn(
                "absolute -right-px -bottom-px size-2 rounded-full ring-2 ring-card",
                STATUS_RING[status]
              )
            }
          )
        ] }),
        /* @__PURE__ */ jsxs11("span", { className: "min-w-0 flex-1 leading-tight", children: [
          /* @__PURE__ */ jsxs11(
            "span",
            {
              className: cn(
                "block truncate text-xs text-foreground",
                status === "declined" && "line-through opacity-64"
              ),
              children: [
                label,
                attendee.optional ? /* @__PURE__ */ jsx17("span", { className: "ml-1 text-[10px] text-muted-foreground", children: "optional" }) : null
              ]
            }
          ),
          /* @__PURE__ */ jsx17("span", { className: "block truncate text-[10px] text-muted-foreground", children: STATUS_LABEL[status] })
        ] }),
        readOnly ? null : /* @__PURE__ */ jsxs11("span", { className: "flex items-center opacity-0 transition-opacity group-hover/att:opacity-100 focus-within:opacity-100", children: [
          /* @__PURE__ */ jsx17(
            Button,
            {
              variant: "ghost",
              size: "icon-xs",
              "aria-label": `Set RSVP for ${label} \u2014 currently ${STATUS_LABEL[status]}`,
              className: "text-muted-foreground",
              onClick: onCycle,
              children: /* @__PURE__ */ jsx17(
                "span",
                {
                  "aria-hidden": true,
                  className: cn("size-2.5 rounded-full", STATUS_RING[status])
                }
              )
            }
          ),
          /* @__PURE__ */ jsx17(
            Button,
            {
              variant: "ghost",
              size: "icon-xs",
              "aria-label": `Remove ${label}`,
              className: "text-muted-foreground hover:text-destructive-foreground",
              onClick: onRemove,
              children: /* @__PURE__ */ jsx17(X, {})
            }
          )
        ] })
      ]
    }
  );
}
function ReadOnlyRow({
  icon,
  children
}) {
  return /* @__PURE__ */ jsxs11("div", { className: "flex items-start gap-2 px-0.5 text-sm text-foreground", children: [
    /* @__PURE__ */ jsx17("span", { "aria-hidden": true, className: "mt-0.5 shrink-0 text-muted-foreground [&_svg]:size-4", children: icon }),
    /* @__PURE__ */ jsx17("span", { className: "min-w-0 flex-1 break-words", children })
  ] });
}
function EventPanel({
  event,
  dayNamesLong,
  dayNamesShort,
  isNew,
  getAnchor,
  onClose,
  onCancel
}) {
  const calendarStore = useChronoStore();
  const spanLabel = (a, b) => a === b ? dayNamesShort[a] ?? "" : `${dayNamesShort[a] ?? ""} \u2013 ${dayNamesShort[b] ?? ""}`;
  const wrapRef = useRef7(null);
  const inputRef = useRef7(null);
  const timeRef = useRef7(null);
  const dayRef = useRef7(null);
  const durRef = useRef7(null);
  const posRef = useRef7({ x: 0, y: 0, side: "right" });
  const mountedRef = useRef7(false);
  const eventId = event.id;
  const readOnly = event.readOnly === true;
  const attendees = event.attendees ?? [];
  const locationRef = useRef7(null);
  const urlRef = useRef7(null);
  const guestRef = useRef7(null);
  const repeatRef = useRef7(null);
  const rrule = event.source.rrule;
  const anchorMs = parseInstant(event.source.start);
  const anchorDate = new Date(Number.isNaN(anchorMs) ? Date.now() : anchorMs);
  const [disc, setDisc] = useState5(() => freshDisclosure(eventId));
  const d = disc.id === eventId ? disc : freshDisclosure(eventId);
  const { draft, invalid: draftInvalid } = d;
  const hasValue = {
    rrule: Boolean(rrule),
    location: Boolean(event.location),
    meetingUrl: Boolean(event.meetingUrl),
    attendees: attendees.length > 0
  };
  const shows = (f) => hasValue[f] || d.fields[f] === true;
  const focusField = (f) => {
    if (f === "rrule") repeatRef.current?.focus();
    else if (f === "location") locationRef.current?.focus();
    else if (f === "meetingUrl") urlRef.current?.focus();
    else guestRef.current?.focus();
  };
  const reveal = (f) => {
    setDisc({ ...d, fields: { ...d.fields, [f]: true } });
    requestAnimationFrame(() => focusField(f));
  };
  const commitGuests = (raw) => {
    const next = addAttendees(attendees, raw);
    if (!next) {
      setDisc({ ...d, invalid: raw.trim().length > 0 });
      return false;
    }
    calendarStore.update(eventId, { attendees: next });
    setDisc({ ...d, draft: "", invalid: false });
    return true;
  };
  const computePos = (anchor) => {
    const wrap = wrapRef.current;
    const h = wrap?.offsetHeight ?? 200;
    let side = "right";
    let x = anchor.right + GAP;
    if (x + PANEL_W > window.innerWidth - MARGIN) {
      side = "left";
      x = anchor.left - GAP - PANEL_W;
      if (x < MARGIN) x = MARGIN;
    }
    const y = Math.min(
      Math.max(anchor.top, MARGIN),
      Math.max(MARGIN, window.innerHeight - h - MARGIN)
    );
    return { x, y, side };
  };
  const applyPos = (p) => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    posRef.current = p;
    wrap.style.transform = `translate(${p.x}px, ${p.y}px)`;
    wrap.dataset.side = p.side;
  };
  const reanchor = (animate) => {
    const anchor = getAnchor(eventId);
    const wrap = wrapRef.current;
    if (!anchor || !wrap) return;
    const prev = posRef.current;
    const next = computePos(anchor.getBoundingClientRect());
    if (animate && !reduced2()) {
      wrap.animate(
        [
          { transform: `translate(${prev.x}px, ${prev.y}px)` },
          { transform: `translate(${next.x}px, ${next.y}px)` }
        ],
        { duration: 200, easing: EASE3 }
      );
    }
    applyPos(next);
  };
  useLayoutEffect3(() => {
    const wrap = wrapRef.current;
    const anchor = getAnchor(eventId);
    if (!wrap || !anchor) return;
    if (!mountedRef.current) {
      mountedRef.current = true;
      const p = computePos(anchor.getBoundingClientRect());
      applyPos(p);
      const card = wrap.querySelector("[data-slot=card]");
      if (card) {
        card.style.transformOrigin = p.side === "right" ? "left top" : "right top";
        card.animate(
          reduced2() ? [{ opacity: 0 }, { opacity: 1 }] : [
            {
              opacity: 0,
              transform: `scale(0.92) translateX(${p.side === "right" ? -8 : 8}px)`
            },
            { opacity: 1, transform: "none" }
          ],
          { duration: reduced2() ? 120 : 240, easing: EASE3 }
        );
      }
    } else {
      reanchor(true);
      const card = wrap.querySelector("[data-slot=card]");
      card?.animate([{ opacity: 0.5 }, { opacity: 1 }], {
        duration: 160,
        easing: "ease-out"
      });
    }
  }, [eventId]);
  useEffect4(() => {
    const onShift = () => reanchor(false);
    window.addEventListener("scroll", onShift, { capture: true, passive: true });
    window.addEventListener("resize", onShift, { passive: true });
    return () => {
      window.removeEventListener("scroll", onShift, { capture: true });
      window.removeEventListener("resize", onShift);
    };
  }, [eventId]);
  useEffect4(() => {
    const wrap = wrapRef.current;
    if (!wrap || typeof ResizeObserver === "undefined") return;
    let first = true;
    const ro = new ResizeObserver(() => {
      if (first) {
        first = false;
        return;
      }
      if (wrap.dataset.following !== void 0) return;
      reanchor(false);
    });
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);
  useEffect4(() => {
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
        if (e.frame.endDayIndex !== void 0) {
          if (dayRef.current)
            dayRef.current.textContent = spanLabel(
              e.frame.dayIndex,
              e.frame.endDayIndex
            );
          if (timeRef.current) timeRef.current.textContent = "All day";
        } else {
          if (timeRef.current)
            timeRef.current.textContent = formatRange(e.frame.startMin, e.frame.endMin);
          if (durRef.current)
            durRef.current.textContent = formatDuration(
              e.frame.endMin - e.frame.startMin
            );
          if (dayRef.current)
            dayRef.current.textContent = dayNamesLong[e.frame.dayIndex] ?? "";
        }
        return;
      }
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
  }, [eventId]);
  useEffect4(() => {
    if (!isNew || readOnly) return;
    const t = requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => cancelAnimationFrame(t);
  }, [isNew, eventId, readOnly]);
  const cancelRef = useRef7(onCancel ?? onClose);
  cancelRef.current = onCancel ?? onClose;
  useEffect4(() => {
    const onKey = (e) => {
      if (e.key === "Escape") cancelRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const eventRef = useRef7(event);
  eventRef.current = event;
  useEffect4(() => {
    const onKey = (e) => {
      if (e.code === "KeyE" && e.shiftKey && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        downloadICS(eventRef.current);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const c = EVENT_COLORS[event.color];
  const joinable = isJoinableUrl(event.meetingUrl);
  const busy = isBusy(event);
  const addable = ADDABLE.filter(([f]) => !shows(f));
  return /* @__PURE__ */ jsx17(
    "div",
    {
      ref: wrapRef,
      "data-event-panel": true,
      className: "fixed left-0 top-0 z-40 w-80 will-change-transform",
      onKeyDown: (e) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          onClose();
        }
      },
      children: /* @__PURE__ */ jsxs11(Card, { className: "gap-0 overflow-hidden p-0 shadow-lg/10", children: [
        /* @__PURE__ */ jsxs11("div", { className: "flex flex-col gap-2 p-3 pb-2.5", children: [
          readOnly ? /* @__PURE__ */ jsxs11("div", { className: "flex items-center gap-2 px-0.5", children: [
            /* @__PURE__ */ jsx17(
              "span",
              {
                "aria-hidden": true,
                className: "size-2.5 shrink-0 rounded-full",
                style: { backgroundColor: c.solid }
              }
            ),
            /* @__PURE__ */ jsx17("h2", { className: "min-w-0 flex-1 truncate font-medium text-sm text-foreground", children: event.title || "Untitled" })
          ] }) : /* @__PURE__ */ jsxs11(InputGroup, { className: GHOST_FIELD, children: [
            /* @__PURE__ */ jsx17(InputGroupAddon, { children: /* @__PURE__ */ jsx17(
              "span",
              {
                "aria-hidden": true,
                className: "size-2.5 shrink-0 rounded-full",
                style: { backgroundColor: c.solid }
              }
            ) }),
            /* @__PURE__ */ jsx17(
              Input,
              {
                ref: inputRef,
                value: event.title,
                placeholder: "New event",
                "aria-label": "Event title",
                className: "font-medium",
                onChange: (e) => calendarStore.update(eventId, { title: e.target.value })
              }
            )
          ] }),
          /* @__PURE__ */ jsxs11("div", { className: "flex items-baseline gap-2 px-2.5 text-xs", children: [
            /* @__PURE__ */ jsx17(Clock, { "aria-hidden": true, className: "size-3.5 shrink-0 self-center text-muted-foreground" }),
            /* @__PURE__ */ jsx17("span", { className: "flex min-w-0 flex-1 flex-wrap items-baseline gap-x-1.5 tabular-nums", children: event.allDay ? /* @__PURE__ */ jsxs11(Fragment5, { children: [
              /* @__PURE__ */ jsx17("span", { ref: dayRef, className: "text-foreground", children: spanLabel(event.dayIndex, event.endDayIndex) }),
              /* @__PURE__ */ jsx17("span", { ref: timeRef, className: "text-muted-foreground", children: "All day" })
            ] }) : /* @__PURE__ */ jsxs11(Fragment5, { children: [
              /* @__PURE__ */ jsx17("span", { ref: timeRef, className: "text-foreground", children: formatRange(event.startMin, event.endMin) }),
              /* @__PURE__ */ jsx17("span", { ref: dayRef, className: "text-muted-foreground", children: dayNamesLong[event.dayIndex] ?? "" }),
              /* @__PURE__ */ jsx17("span", { ref: durRef, className: "text-muted-foreground/70", children: formatDuration(event.endMin - event.startMin) })
            ] }) })
          ] }),
          shows("rrule") ? readOnly ? rrule ? /* @__PURE__ */ jsx17(
            RRuleBuilder,
            {
              value: rrule,
              date: anchorDate,
              readOnly: true,
              onChange: () => {
              },
              className: "-mx-0.5"
            }
          ) : null : /* @__PURE__ */ jsx17("div", { ref: revealRow, children: /* @__PURE__ */ jsx17(
            RRuleBuilder,
            {
              value: rrule,
              date: anchorDate,
              triggerRef: repeatRef,
              onChange: (next) => calendarStore.update(eventId, { rrule: next })
            }
          ) }) : null,
          readOnly ? event.description ? /* @__PURE__ */ jsx17(ReadOnlyRow, { icon: /* @__PURE__ */ jsx17(AlignLeft, {}), children: /* @__PURE__ */ jsx17("span", { className: "whitespace-pre-wrap text-sm text-muted-foreground", children: event.description }) }) : null : /* @__PURE__ */ jsxs11(InputGroup, { className: GHOST_FIELD, children: [
            /* @__PURE__ */ jsx17(InputGroupAddon, { className: "self-start pt-2", children: /* @__PURE__ */ jsx17(AlignLeft, { "aria-hidden": true }) }),
            /* @__PURE__ */ jsx17(
              Textarea,
              {
                unstyled: true,
                rows: 1,
                value: event.description ?? "",
                placeholder: "Add description",
                "aria-label": "Event description",
                className: "text-sm",
                onChange: (e) => calendarStore.update(eventId, { description: e.target.value })
              }
            )
          ] }),
          shows("location") ? readOnly ? event.location ? /* @__PURE__ */ jsx17(ReadOnlyRow, { icon: /* @__PURE__ */ jsx17(MapPin, {}), children: event.location }) : null : /* @__PURE__ */ jsx17("div", { ref: revealRow, children: /* @__PURE__ */ jsxs11(InputGroup, { className: GHOST_FIELD, children: [
            /* @__PURE__ */ jsx17(InputGroupAddon, { children: /* @__PURE__ */ jsx17(MapPin, { "aria-hidden": true }) }),
            /* @__PURE__ */ jsx17(
              Input,
              {
                ref: locationRef,
                value: event.location ?? "",
                placeholder: "Add location",
                "aria-label": "Location",
                className: "text-sm",
                onChange: (e) => calendarStore.update(eventId, { location: e.target.value })
              }
            )
          ] }) }) : null,
          shows("meetingUrl") ? readOnly ? event.meetingUrl ? /* @__PURE__ */ jsx17(ReadOnlyRow, { icon: /* @__PURE__ */ jsx17(Video, {}), children: joinable ? /* @__PURE__ */ jsxs11(
            "a",
            {
              href: event.meetingUrl,
              target: "_blank",
              rel: "noreferrer noopener",
              className: "inline-flex items-center gap-1 text-sm text-foreground underline-offset-2 hover:underline",
              children: [
                shortUrl(event.meetingUrl),
                /* @__PURE__ */ jsx17(ExternalLink, { "aria-hidden": true, className: "size-3" })
              ]
            }
          ) : event.meetingUrl }) : null : /* @__PURE__ */ jsx17("div", { ref: revealRow, children: /* @__PURE__ */ jsxs11(InputGroup, { className: GHOST_FIELD, children: [
            /* @__PURE__ */ jsx17(InputGroupAddon, { children: /* @__PURE__ */ jsx17(Video, { "aria-hidden": true }) }),
            /* @__PURE__ */ jsx17(
              Input,
              {
                ref: urlRef,
                value: event.meetingUrl ?? "",
                placeholder: "Add video call link",
                "aria-label": "Video call link",
                className: "text-sm",
                onChange: (e) => calendarStore.update(eventId, { meetingUrl: e.target.value })
              }
            ),
            joinable ? /* @__PURE__ */ jsx17(InputGroupAddon, { align: "inline-end", children: /* @__PURE__ */ jsxs11(Tooltip, { children: [
              /* @__PURE__ */ jsx17(
                TooltipTrigger,
                {
                  render: /* @__PURE__ */ jsx17(
                    "a",
                    {
                      href: event.meetingUrl,
                      target: "_blank",
                      rel: "noreferrer noopener",
                      "aria-label": "Join call",
                      className: "-me-1 inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
                      children: /* @__PURE__ */ jsx17(ExternalLink, { "aria-hidden": true, className: "size-3.5" })
                    }
                  )
                }
              ),
              /* @__PURE__ */ jsxs11(TooltipPopup, { children: [
                "Join ",
                shortUrl(event.meetingUrl ?? "")
              ] })
            ] }) }) : null
          ] }) }) : null
        ] }),
        shows("attendees") ? /* @__PURE__ */ jsxs11(Fragment5, { children: [
          /* @__PURE__ */ jsx17(Separator, {}),
          /* @__PURE__ */ jsxs11("div", { ref: revealRow, className: "flex flex-col gap-1 px-3 py-2.5", children: [
            /* @__PURE__ */ jsxs11("div", { className: "flex items-center gap-1.5 text-[11px] text-muted-foreground", children: [
              /* @__PURE__ */ jsx17(Users, { "aria-hidden": true, className: "size-3.5" }),
              /* @__PURE__ */ jsx17("span", { children: summaryLabel(attendees) })
            ] }),
            attendees.length ? /* @__PURE__ */ jsx17("ul", { className: "-mx-1 flex max-h-36 flex-col overflow-y-auto px-1", children: attendees.map((a) => /* @__PURE__ */ jsx17(
              AttendeeChip,
              {
                attendee: a,
                readOnly,
                onRemove: () => calendarStore.update(eventId, {
                  attendees: removeAttendee(attendees, a.email)
                }),
                onCycle: () => calendarStore.update(eventId, {
                  attendees: attendees.map(
                    (x) => x.email === a.email ? { ...x, status: cycleStatus(x.status) } : x
                  )
                })
              },
              a.email.toLowerCase()
            )) }) : null,
            readOnly ? null : /* @__PURE__ */ jsxs11(InputGroup, { className: cn(GHOST_FIELD, "mt-0.5"), children: [
              /* @__PURE__ */ jsx17(InputGroupAddon, { children: /* @__PURE__ */ jsx17(UserPlus, { "aria-hidden": true }) }),
              /* @__PURE__ */ jsx17(
                Input,
                {
                  ref: guestRef,
                  value: draft,
                  placeholder: "Add guest by email",
                  "aria-label": "Add guest by email",
                  "aria-invalid": draftInvalid || void 0,
                  type: "email",
                  autoComplete: "off",
                  className: "text-sm",
                  onChange: (e) => setDisc({ ...d, draft: e.target.value, invalid: false }),
                  onBlur: () => {
                    if (draft.trim()) commitGuests(draft);
                  },
                  onPaste: (e) => {
                    const text = e.clipboardData.getData("text");
                    if (!/[,;\n]/.test(text)) return;
                    e.preventDefault();
                    commitGuests(text);
                  },
                  onKeyDown: (e) => {
                    if (e.key === "Enter" || e.key === "," || e.key === "Tab") {
                      if (!draft.trim()) return;
                      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) return;
                      if (commitGuests(draft) || e.key !== "Tab") e.preventDefault();
                    } else if (e.key === "Backspace" && !draft && attendees.length) {
                      e.preventDefault();
                      calendarStore.update(eventId, {
                        attendees: attendees.slice(0, -1)
                      });
                    }
                  }
                }
              )
            ] }),
            draftInvalid ? /* @__PURE__ */ jsx17("span", { role: "status", className: "text-[11px] text-destructive-foreground", children: "Enter a valid email address" }) : null
          ] })
        ] }) : null,
        /* @__PURE__ */ jsx17(Separator, {}),
        /* @__PURE__ */ jsxs11("div", { className: "flex items-center justify-between px-3 py-2.5", children: [
          /* @__PURE__ */ jsx17("span", { className: "text-xs text-muted-foreground", children: "Colour" }),
          readOnly ? null : /* @__PURE__ */ jsx17("div", { className: "flex items-center gap-1.5", role: "radiogroup", "aria-label": "Event color", children: Object.keys(EVENT_COLORS).map((key) => /* @__PURE__ */ jsx17(
            "button",
            {
              type: "button",
              role: "radio",
              "aria-checked": event.color === key,
              "aria-label": key,
              "data-color-swatch": key,
              onClick: () => calendarStore.update(eventId, { color: key }),
              className: cn(
                "size-3.5 rounded-full transition-[transform,box-shadow] duration-150 hover:scale-110",
                event.color === key && "ring-2 ring-ring/40 ring-offset-2 ring-offset-card"
              ),
              style: { backgroundColor: EVENT_COLORS[key].solid }
            },
            key
          )) })
        ] }),
        readOnly ? busy ? null : /* @__PURE__ */ jsxs11(Fragment5, { children: [
          /* @__PURE__ */ jsx17(Separator, {}),
          /* @__PURE__ */ jsx17("div", { className: "flex items-center justify-end px-3 py-2", children: /* @__PURE__ */ jsx17("span", { className: "rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground", children: "Free" }) })
        ] }) : /* @__PURE__ */ jsxs11(Fragment5, { children: [
          /* @__PURE__ */ jsx17(Separator, {}),
          /* @__PURE__ */ jsxs11("div", { className: "flex items-center justify-between gap-2 px-3 py-2", children: [
            /* @__PURE__ */ jsx17("div", { className: "flex items-center gap-0.5", children: addable.map(([field, Icon, label]) => /* @__PURE__ */ jsxs11(Tooltip, { children: [
              /* @__PURE__ */ jsx17(
                TooltipTrigger,
                {
                  render: /* @__PURE__ */ jsx17(
                    Button,
                    {
                      variant: "ghost",
                      size: "icon-xs",
                      "aria-label": label,
                      className: "text-muted-foreground",
                      onClick: () => reveal(field),
                      children: /* @__PURE__ */ jsx17(Icon, {})
                    }
                  )
                }
              ),
              /* @__PURE__ */ jsx17(TooltipPopup, { children: label })
            ] }, field)) }),
            /* @__PURE__ */ jsx17(
              "div",
              {
                className: "flex items-center gap-0.5 rounded-md bg-muted p-0.5",
                role: "radiogroup",
                "aria-label": "Availability",
                children: [true, false].map((value) => /* @__PURE__ */ jsx17(
                  "button",
                  {
                    type: "button",
                    role: "radio",
                    "aria-checked": busy === value,
                    onClick: () => calendarStore.update(eventId, { busy: value }),
                    className: cn(
                      "rounded-[calc(var(--radius-md)-2px)] px-2 py-0.5 text-[11px] transition-colors",
                      busy === value ? "bg-background text-foreground shadow-xs/5" : "text-muted-foreground hover:text-foreground"
                    ),
                    children: value ? "Busy" : "Free"
                  },
                  String(value)
                ))
              }
            )
          ] })
        ] }),
        /* @__PURE__ */ jsx17(Separator, {}),
        /* @__PURE__ */ jsxs11("div", { className: "flex items-center justify-between px-3 py-2.5", children: [
          /* @__PURE__ */ jsxs11("div", { className: "flex items-center gap-2", children: [
            readOnly ? /* @__PURE__ */ jsxs11("span", { className: "flex items-center gap-1 text-[11px] text-muted-foreground", children: [
              /* @__PURE__ */ jsx17(Lock, { "aria-hidden": true, className: "size-3" }),
              "Read-only"
            ] }) : /* @__PURE__ */ jsxs11(Tooltip, { children: [
              /* @__PURE__ */ jsx17(
                TooltipTrigger,
                {
                  render: /* @__PURE__ */ jsx17(
                    Button,
                    {
                      variant: "ghost",
                      size: "icon-xs",
                      "aria-label": "Delete event",
                      className: "text-muted-foreground hover:text-destructive-foreground",
                      onClick: () => {
                        calendarStore.remove(eventId);
                        onClose();
                      },
                      children: /* @__PURE__ */ jsx17(Trash22, {})
                    }
                  )
                }
              ),
              /* @__PURE__ */ jsx17(TooltipPopup, { children: "Delete event" })
            ] }),
            /* @__PURE__ */ jsxs11(Tooltip, { children: [
              /* @__PURE__ */ jsx17(
                TooltipTrigger,
                {
                  render: /* @__PURE__ */ jsx17(
                    Button,
                    {
                      variant: "ghost",
                      size: "icon-xs",
                      "aria-label": "Export .ics",
                      className: "text-muted-foreground",
                      onClick: () => downloadICS(event),
                      children: /* @__PURE__ */ jsx17(CalendarArrowDown2, {})
                    }
                  )
                }
              ),
              /* @__PURE__ */ jsx17(TooltipPopup, { children: "Export .ics \u2014 \u2318\u21E7E" })
            ] }),
            /* @__PURE__ */ jsxs11("span", { className: "flex items-center gap-1 text-[11px] text-muted-foreground", children: [
              /* @__PURE__ */ jsx17(Kbd, { children: "esc" }),
              "close"
            ] })
          ] }),
          /* @__PURE__ */ jsxs11(Button, { size: "xs", onClick: onClose, children: [
            isNew ? "Create event" : "Done",
            /* @__PURE__ */ jsx17(Kbd, { className: "bg-primary-foreground/16 text-primary-foreground", children: "\u2318\u21B5" })
          ] })
        ] })
      ] })
    }
  );
}

// src/calendar/now-indicator.tsx
import { useEffect as useEffect5, useState as useState6 } from "react";
import { jsx as jsx18, jsxs as jsxs12 } from "react/jsx-runtime";
function NowIndicator({ todayIndex, dayCount }) {
  const [minutes, setMinutes] = useState6(null);
  useEffect5(() => {
    const update = () => {
      const now = /* @__PURE__ */ new Date();
      setMinutes(now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60);
    };
    update();
    const t = setInterval(update, 3e4);
    return () => clearInterval(t);
  }, []);
  if (minutes === null || todayIndex < 0) return null;
  const pct = 100 / dayCount;
  return /* @__PURE__ */ jsxs12(
    "div",
    {
      className: "pointer-events-none absolute z-20 flex items-center",
      style: {
        top: minutesToPx(minutes),
        left: `${todayIndex * pct}%`,
        width: `${pct}%`
      },
      children: [
        /* @__PURE__ */ jsx18("span", { className: "-ml-[3px] size-1.5 rounded-full bg-red-500" }),
        /* @__PURE__ */ jsx18("span", { className: "h-px flex-1 bg-red-500" })
      ]
    }
  );
}

// src/calendar/time-gutter.tsx
import { jsx as jsx19 } from "react/jsx-runtime";
function TimeGutter({
  minutesToPx: minutesToPx2,
  startHour,
  endHour,
  height
}) {
  const hours = [];
  for (let h = Math.max(1, startHour); h < endHour; h++) hours.push(h);
  return /* @__PURE__ */ jsx19(
    "div",
    {
      "aria-hidden": true,
      className: "relative w-14 shrink-0 select-none",
      style: { height },
      children: hours.map((hour) => {
        const label = hour === 12 ? "12 PM" : hour < 12 ? `${hour} AM` : `${hour - 12} PM`;
        return /* @__PURE__ */ jsx19(
          "span",
          {
            className: "absolute right-2.5 -translate-y-1/2 text-[11px] tabular-nums text-muted-foreground/70",
            style: { top: minutesToPx2(hour * 60) },
            children: label
          },
          hour
        );
      })
    }
  );
}

// src/calendar/slots.ts
var DEFAULT_COMPONENTS = {
  EventBlock,
  AllDayChip,
  EventPanel,
  TimeGutter,
  DayHeader,
  NowIndicator
};
var SlotsContext = createContext2(DEFAULT_COMPONENTS);
var SlotsProvider = SlotsContext.Provider;
function useSlots() {
  return useContext2(SlotsContext);
}

// src/calendar/all-day-lane.tsx
import { jsx as jsx20, jsxs as jsxs13 } from "react/jsx-runtime";
var ROW_H = 24;
var MAX_ROWS = 3;
function layoutRows(events) {
  const rows = [];
  const out = /* @__PURE__ */ new Map();
  const sorted = [...events].sort(
    (a, b) => a.dayIndex - b.dayIndex || b.endDayIndex - a.endDayIndex
  );
  for (const e of sorted) {
    let row = rows.findIndex((last) => last < e.dayIndex);
    if (row === -1) {
      row = rows.length;
      rows.push(e.endDayIndex);
    } else {
      rows[row] = e.endDayIndex;
    }
    out.set(e.id, row);
  }
  return out;
}
function AllDayLane({
  events,
  dayCount,
  dayNamesShort,
  laneRef,
  laneDraftRef,
  selectedId,
  registerNode,
  onLanePointerDown,
  onEventPointerDown,
  days,
  onSelect
}) {
  const C = useSlots();
  const allDay = events.filter((e) => e.allDay);
  const rows = layoutRows(allDay);
  const usedRows = rows.size ? Math.max(...rows.values()) + 1 : 1;
  const rowCount = Math.max(1, Math.min(MAX_ROWS, usedRows));
  const hidden = allDay.filter((e) => (rows.get(e.id) ?? 0) >= MAX_ROWS);
  const columns = days ?? fallbackDays(dayCount, -1);
  const menu = useCalendarContextMenu({
    hostRef: laneRef,
    events: allDay,
    dayCount,
    allDay: true
  });
  return /* @__PURE__ */ jsxs13("div", { className: "flex shrink-0 border-b", children: [
    /* @__PURE__ */ jsx20("div", { className: "flex w-14 shrink-0 items-center justify-end pr-2.5 text-[10px] uppercase tracking-wide text-muted-foreground/70 select-none", children: "all-day" }),
    /* @__PURE__ */ jsxs13(ContextMenu, { open: menu.open, onOpenChange: menu.onOpenChange, children: [
      /* @__PURE__ */ jsxs13(
        ContextMenuTrigger,
        {
          onContextMenuCapture: menu.onContextMenuCapture,
          render: /* @__PURE__ */ jsx20(
            "div",
            {
              ref: laneRef,
              "data-craft": "allday-promote",
              onPointerDown: onLanePointerDown,
              className: "relative min-w-0 flex-1 touch-none select-none",
              style: { height: rowCount * ROW_H + 6 }
            }
          ),
          children: [
            Array.from({ length: dayCount }, (_, i) => /* @__PURE__ */ jsx20(
              "div",
              {
                "aria-hidden": true,
                className: "pointer-events-none absolute inset-y-0 border-l border-border/70",
                style: { left: `${i / dayCount * 100}%` }
              },
              i
            )),
            allDay.map((event) => {
              const row = rows.get(event.id) ?? 0;
              if (row >= MAX_ROWS) return null;
              return /* @__PURE__ */ jsx20(
                C.AllDayChip,
                {
                  event,
                  dayCount,
                  dayNamesShort,
                  row,
                  rowHeight: ROW_H,
                  selected: event.id === selectedId,
                  registerNode,
                  onPointerDown: onEventPointerDown
                },
                event.id
              );
            }),
            hidden.length > 0 ? /* @__PURE__ */ jsx20(LaneMoreButton, { hidden, onSelect }) : null,
            /* @__PURE__ */ jsx20("div", { ref: laneDraftRef, hidden: true, "data-cal-lane-draft": true, className: "absolute z-30", children: /* @__PURE__ */ jsx20("span", { "data-slot": "draft-label" }) })
          ]
        }
      ),
      menu.target?.kind === "event" ? /* @__PURE__ */ jsx20(
        EventContextMenu,
        {
          event: menu.target.event,
          selected: menu.target.event.id === selectedId,
          host: laneRef,
          days: columns,
          onSelect,
          close: menu.close
        }
      ) : menu.target ? /* @__PURE__ */ jsx20(
        GridContextMenu,
        {
          slot: menu.target,
          host: laneRef,
          days: columns,
          todayIndex: -1,
          onSelect,
          close: menu.close
        }
      ) : null
    ] })
  ] });
}
function LaneMoreButton({
  hidden,
  onSelect
}) {
  const [open, setOpen] = useState7(false);
  const n = hidden.length;
  return /* @__PURE__ */ jsxs13(Popover, { open, onOpenChange: setOpen, children: [
    /* @__PURE__ */ jsxs13(
      PopoverTrigger,
      {
        className: "absolute right-2 bottom-1 z-20 cursor-pointer rounded-[4px] px-1 text-[10px] leading-none text-muted-foreground outline-none transition-colors duration-150 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
        "aria-label": `Show ${n} more all-day event${n === 1 ? "" : "s"}`,
        children: [
          "+",
          n,
          " more"
        ]
      }
    ),
    /* @__PURE__ */ jsx20(PopoverPopup, { className: "w-56", side: "bottom", align: "end", children: /* @__PURE__ */ jsxs13("div", { className: "flex flex-col gap-1", children: [
      /* @__PURE__ */ jsx20("div", { className: "px-1 pb-1 text-xs font-medium text-muted-foreground", children: "All-day" }),
      hidden.map((event) => {
        const c = EVENT_COLORS[event.color];
        return /* @__PURE__ */ jsxs13(
          "button",
          {
            type: "button",
            onClick: () => {
              setOpen(false);
              onSelect?.(event.id);
            },
            className: "flex cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-xs outline-none transition-colors duration-150 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
            children: [
              /* @__PURE__ */ jsx20(
                "span",
                {
                  "aria-hidden": true,
                  className: cn("size-1.5 shrink-0 rounded-full", c.bar)
                }
              ),
              /* @__PURE__ */ jsx20("span", { className: "truncate font-medium", children: event.title || "Untitled" })
            ]
          },
          event.id
        );
      })
    ] }) })
  ] });
}

// src/calendar/kloq-command.tsx
import {
  ArrowLeft,
  CalendarClock as CalendarClock2,
  CalendarDays as CalendarDays2,
  CalendarPlus as CalendarPlus2,
  CalendarSearch,
  Check as Check2,
  ChevronLeft as ChevronLeft3,
  ChevronRight as ChevronRight2,
  Columns3 as Columns32,
  Keyboard,
  MonitorSmartphone,
  Moon,
  Palette,
  PenTool,
  RotateCcw,
  Search,
  Square,
  Sun
} from "lucide-react";
import { useCallback as useCallback4, useEffect as useEffect7, useMemo as useMemo2, useState as useState8 } from "react";

// src/lib/command-registry.ts
var registry = /* @__PURE__ */ new Map();
var listeners = /* @__PURE__ */ new Set();
var emit = () => {
  for (const l of listeners) l();
};
function registerCommands(...commands) {
  for (const c of commands) registry.set(c.id, c);
  emit();
  return () => {
    let changed = false;
    for (const c of commands) changed = registry.delete(c.id) || changed;
    if (changed) emit();
  };
}
function getCommands() {
  return [...registry.values()];
}
function subscribeCommands(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function clearCommands() {
  if (registry.size === 0) return;
  registry.clear();
  emit();
}

// src/lib/command-model.ts
var COMMAND_GROUPS = [
  "Quick add",
  "Events",
  "Calendar",
  "Navigation",
  "View",
  "Appearance",
  "App"
];
var DEFAULT_COMMAND_GROUP = "Commands";
function normalizeQuery(input) {
  return input.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}
function matchesQuery(haystack, query) {
  const q = normalizeQuery(query);
  if (!q) return true;
  const hay = normalizeQuery(haystack);
  return q.split(" ").every((token) => hay.includes(token));
}
function groupCommands(commands, groupOrder = COMMAND_GROUPS, fallbackGroup = DEFAULT_COMMAND_GROUP) {
  const buckets = /* @__PURE__ */ new Map();
  for (const c of commands) {
    const name = c.group ?? fallbackGroup;
    const bucket = buckets.get(name);
    if (bucket) bucket.push(c);
    else buckets.set(name, [c]);
  }
  const rank = new Map(groupOrder.map((name, i) => [name, i]));
  const out = [];
  for (const [value, items] of buckets) {
    out.push({ value, items: [...items].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)) });
  }
  const seen = [...buckets.keys()];
  out.sort((a, b) => {
    const ra = rank.get(a.value);
    const rb = rank.get(b.value);
    if (ra !== void 0 && rb !== void 0) return ra - rb;
    if (ra !== void 0) return -1;
    if (rb !== void 0) return 1;
    return seen.indexOf(a.value) - seen.indexOf(b.value);
  });
  return out;
}

// src/lib/event-search.ts
var FIELD_SCORE = {
  titleExact: 8,
  titlePrefix: 6,
  titleWord: 5,
  title: 4,
  location: 3,
  attendee: 2,
  description: 1
};
function scoreToken(event, token) {
  const title = normalizeQuery(event.title ?? "");
  if (title) {
    if (title === token) return FIELD_SCORE.titleExact;
    if (title.startsWith(token)) return FIELD_SCORE.titlePrefix;
    if (title.split(" ").some((w) => w.startsWith(token)))
      return FIELD_SCORE.titleWord;
    if (title.includes(token)) return FIELD_SCORE.title;
  }
  if (normalizeQuery(event.location ?? "").includes(token))
    return FIELD_SCORE.location;
  for (const a of event.attendees ?? []) {
    if (normalizeQuery(a.email).includes(token) || normalizeQuery(a.name ?? "").includes(token))
      return FIELD_SCORE.attendee;
  }
  if (normalizeQuery(event.description ?? "").includes(token))
    return FIELD_SCORE.description;
  return 0;
}
function searchEvents(events, query, opts = {}) {
  const tokens = normalizeQuery(query).split(" ").filter(Boolean);
  if (tokens.length === 0) return [];
  const nowMs = (opts.now ?? /* @__PURE__ */ new Date()).getTime();
  const limit = opts.limit ?? 8;
  const hits = [];
  for (const event of events) {
    let score = 0;
    let matched = true;
    for (const token of tokens) {
      const s = scoreToken(event, token);
      if (s === 0) {
        matched = false;
        break;
      }
      score += s;
    }
    if (!matched) continue;
    const start = parseInstant(event.start);
    hits.push({ event, score, start: Number.isNaN(start) ? nowMs : start });
  }
  hits.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const da = Math.abs(a.start - nowMs);
    const db = Math.abs(b.start - nowMs);
    if (da !== db) return da - db;
    if (a.start !== b.start) return a.start - b.start;
    return a.event.id < b.event.id ? -1 : a.event.id > b.event.id ? 1 : 0;
  });
  return limit >= 0 ? hits.slice(0, limit) : hits;
}
function formatDurationShort(minutes) {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h === 0) return `${rem}m`;
  if (rem === 0) return `${h}h`;
  return `${h}h ${rem}m`;
}
function formatDayLabel(date, now) {
  return date.toLocaleDateString("en-US", {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }
  });
}
var sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
function formatWhen(start, end, allDay, now) {
  const day = formatDayLabel(start, now);
  if (allDay) {
    return sameDay(start, end) ? `${day} \xB7 All day` : `${day} \u2013 ${formatDayLabel(end, now)} \xB7 All day`;
  }
  const startMin = minutesOfDate(start);
  const endMin = minutesOfDate(end);
  const durationMin = Math.round((end.getTime() - start.getTime()) / 6e4);
  const crossesDay = !sameDay(start, end);
  const range = `${formatMinutes(startMin)} \u2013 ${formatMinutes(endMin)}${crossesDay ? ` (${formatDayLabel(end, now)})` : ""}`;
  return `${day} \xB7 ${range} \xB7 ${formatDurationShort(durationMin)}`;
}
function allDayDisplayEnd(startMs, endMs) {
  const end = new Date(endMs);
  const back = addDays(end, -1);
  return back.getTime() < startMs ? new Date(startMs) : back;
}
function formatEventWhen(event, now) {
  const startMs = parseInstant(event.start);
  const endMs = parseInstant(event.end);
  if (Number.isNaN(startMs)) return "";
  const allDay = event.allDay === true || isDateOnly(event.start);
  const start = new Date(startMs);
  if (allDay) {
    const end = Number.isNaN(endMs) ? start : allDayDisplayEnd(startMs, endMs);
    return formatWhen(start, end, true, now);
  }
  return formatWhen(start, Number.isNaN(endMs) ? start : new Date(endMs), false, now);
}

// src/lib/quick-add.ts
var dayOf = (date) => ({
  y: date.getFullYear(),
  m: date.getMonth(),
  d: date.getDate()
});
var addDays2 = (day, delta) => {
  const d = new Date(day.y, day.m, day.d + delta);
  return dayOf(d);
};
var at2 = (day, hour, minute) => new Date(day.y, day.m, day.d, hour, minute, 0, 0);
var startOfDay = (day) => at2(day, 0, 0);
var dayIndex = (day) => new Date(day.y, day.m, day.d).getDay();
var daySerial = (day) => Math.round(new Date(day.y, day.m, day.d).getTime() / 864e5);
function nextHalfHour(now) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), 0, 0, 0);
  const mins = now.getMinutes();
  d.setMinutes(mins < 30 ? 30 : 60);
  return d;
}
var Claims = class {
  tokens = [];
  input;
  taken;
  constructor(input) {
    this.input = input;
    this.taken = new Array(input.length).fill(false);
  }
  free(start, end) {
    if (start >= end || start < 0 || end > this.input.length) return false;
    for (let i = start; i < end; i++) if (this.taken[i]) return false;
    return true;
  }
  /** Claim `[start, end)`, trimming surrounding whitespace off the token span. */
  claim(start, end, kind) {
    let s = start;
    let e = end;
    while (s < e && /\s/.test(this.input[s])) s++;
    while (e > s && /\s/.test(this.input[e - 1])) e--;
    if (!this.free(s, e)) return null;
    for (let i = s; i < e; i++) this.taken[i] = true;
    const token = { text: this.input.slice(s, e), start: s, end: e, kind };
    this.tokens.push(token);
    return token;
  }
  isTaken(i) {
    return i >= 0 && i < this.taken.length && this.taken[i];
  }
  /** First claimed offset at or after `from`, else the input length. */
  nextClaimFrom(from) {
    for (let i = from; i < this.taken.length; i++) if (this.taken[i]) return i;
    return this.taken.length;
  }
  /** Does a `date` token end exactly where the run of whitespace before `i` begins? */
  dateTokenEndsBefore(i) {
    let j = i;
    while (j > 0 && /\s/.test(this.input[j - 1])) j--;
    return this.tokens.some((t) => t.kind === "date" && t.end === j);
  }
};
var ATOM_SRC = String.raw`(?:noon|midday|midnight|\d{1,2}(?::\d{2})?(?:\s*(?:a\.m\.|p\.m\.|am|pm))?)`;
function parseAtom(raw) {
  const text = raw.trim().toLowerCase();
  if (text === "noon" || text === "midday") return { hour: 12, minute: 0, meridiem: null, named: true };
  if (text === "midnight") return { hour: 0, minute: 0, meridiem: null, named: true };
  const m = /^(\d{1,2})(?::(\d{2}))?\s*(a\.m\.|p\.m\.|am|pm)?$/.exec(text);
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = m[2] ? Number(m[2]) : 0;
  const mer = m[3] ? m[3][0] === "a" ? "am" : "pm" : null;
  if (minute > 59) return null;
  if (mer) {
    if (hour < 1 || hour > 12) return null;
    hour = hour % 12 + (mer === "pm" ? 12 : 0);
  } else if (hour > 23) {
    return null;
  }
  return { hour, minute, meridiem: mer, named: false };
}
function daytime(atom) {
  if (atom.meridiem || atom.named) return { hour: atom.hour, minute: atom.minute };
  const h = atom.hour;
  if (h >= 1 && h <= 6) return { hour: h + 12, minute: atom.minute };
  return { hour: h, minute: atom.minute };
}
var MONTHS = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11
};
var MONTH_SRC = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join("|");
var WEEKDAYS = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tues: 2,
  tue: 2,
  wednesday: 3,
  weds: 3,
  wed: 3,
  thursday: 4,
  thurs: 4,
  thur: 4,
  thu: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6
};
var WEEKDAY_SRC = Object.keys(WEEKDAYS).sort((a, b) => b.length - a.length).join("|");
var LOCATION_STOP = /* @__PURE__ */ new Set(["", "at", "on", "in", "to", "the", "a", "an", "and", "with", "for", "from"]);
var PART_OF_DAY = {
  morning: 9,
  afternoon: 14,
  evening: 19,
  night: 19,
  tonight: 19
};
function resolveWeekday(now, target, qualifier) {
  const delta = (target - dayIndex(now) + 7) % 7;
  const base = addDays2(now, delta);
  if (qualifier === "next") return addDays2(base, 7);
  if (qualifier === "last") return addDays2(base, -7);
  return base;
}
function parseQuickAdd(input, now, opts = {}) {
  const dateOrder = opts.dateOrder ?? "month-first";
  const defaultDurationMin = opts.defaultDurationMin ?? 30;
  if (!input || !input.trim()) {
    return {
      title: "",
      start: null,
      end: null,
      allDay: false,
      durationMin: null,
      attendees: [],
      location: null,
      confidence: "none",
      tokens: []
    };
  }
  const claims = new Claims(input);
  const today = dayOf(now);
  const found = {
    day: null,
    hour: null,
    minute: 0,
    endHour: null,
    endMinute: 0,
    endNextDay: false,
    impliedHour: null,
    durationMin: null,
    allDay: false,
    location: null,
    attendees: []
  };
  const scan = (re, fn) => {
    re.lastIndex = 0;
    let m;
    while (m = re.exec(input)) {
      if (m[0].length === 0) {
        re.lastIndex++;
        continue;
      }
      const before = claims.tokens.length;
      if (claims.free(m.index, m.index + m[0].length)) fn(m);
      if (claims.tokens.length === before) re.lastIndex = m.index + 1;
    }
  };
  const seen = /* @__PURE__ */ new Set();
  scan(
    /(\bwith\s+|\bw\/\s*)?([A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})/g,
    (m) => {
      const email = m[2];
      const key = email.toLowerCase();
      if (!claims.claim(m.index, m.index + m[0].length, "attendee")) return;
      if (!seen.has(key)) {
        seen.add(key);
        found.attendees.push(email);
      }
    }
  );
  scan(/\ball[-\s]?day\b/gi, (m) => {
    if (claims.claim(m.index, m.index + m[0].length, "date")) found.allDay = true;
  });
  scan(
    /\bfor\s+(half\s+an?|an?|\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m)\b/gi,
    (m) => {
      const word = m[1].toLowerCase();
      const qty = word.startsWith("half") ? 0.5 : word === "a" || word === "an" ? 1 : Number(m[1]);
      if (!Number.isFinite(qty) || qty <= 0) return;
      const unit = m[2].toLowerCase();
      const minutes = Math.round(unit.startsWith("h") ? qty * 60 : qty);
      if (minutes <= 0) return;
      if (claims.claim(m.index, m.index + m[0].length, "duration")) found.durationMin = minutes;
    }
  );
  scan(/\b(?:on\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/gi, (m) => {
    const a = Number(m[1]);
    const b = Number(m[2]);
    let month;
    let dayNum;
    if (a > 12 && b <= 12) {
      dayNum = a;
      month = b;
    } else if (b > 12 && a <= 12) {
      month = a;
      dayNum = b;
    } else if (dateOrder === "day-first") {
      dayNum = a;
      month = b;
    } else {
      month = a;
      dayNum = b;
    }
    if (month < 1 || month > 12 || dayNum < 1 || dayNum > 31) return;
    const year = m[3] ? normaliseYear(Number(m[3])) : null;
    const day = resolveYear(today, month - 1, dayNum, year);
    if (!day) return;
    if (claims.claim(m.index, m.index + m[0].length, "date")) found.day = day;
  });
  const dayMonth = new RegExp(
    String.raw`\b(?:on\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+(${MONTH_SRC})\b\.?(?:,?\s+(\d{4}))?`,
    "gi"
  );
  const monthDay = new RegExp(
    String.raw`\b(?:on\s+)?(${MONTH_SRC})\b\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?`,
    "gi"
  );
  const takeMonthDay = (monthWord, dayWord, yearWord, m) => {
    const month = MONTHS[monthWord.toLowerCase()];
    const dayNum = Number(dayWord);
    if (month === void 0 || dayNum < 1 || dayNum > 31) return;
    const day = resolveYear(today, month, dayNum, yearWord ? normaliseYear(Number(yearWord)) : null);
    if (!day) return;
    if (claims.claim(m.index, m.index + m[0].length, "date")) found.day = day;
  };
  scan(dayMonth, (m) => takeMonthDay(m[2], m[1], m[3], m));
  scan(monthDay, (m) => takeMonthDay(m[1], m[2], m[3], m));
  scan(
    /\b(today|tonight|tomorrow|tomorow|tmrw|tmw|tmr|yesterday|next\s+week|next\s+weekend|this\s+weekend)\b/gi,
    (m) => {
      const word = m[1].toLowerCase().replace(/\s+/g, " ");
      let day;
      let implied = null;
      if (word === "today") day = today;
      else if (word === "tonight") {
        day = today;
        implied = PART_OF_DAY.tonight;
      } else if (word === "yesterday") day = addDays2(today, -1);
      else if (word === "next week") day = addDays2(today, 7);
      else if (word === "this weekend") day = resolveWeekday(today, 6, null);
      else if (word === "next weekend") day = resolveWeekday(today, 6, "next");
      else day = addDays2(today, 1);
      if (!claims.claim(m.index, m.index + m[0].length, "date")) return;
      found.day = day;
      if (implied !== null) found.impliedHour = implied;
    }
  );
  scan(
    new RegExp(String.raw`\b(?:(next|this|last|coming|on)\s+)?(${WEEKDAY_SRC})\b`, "gi"),
    (m) => {
      const qualWord = m[1]?.toLowerCase();
      const qualifier = qualWord === "next" ? "next" : qualWord === "last" ? "last" : null;
      const target = WEEKDAYS[m[2].toLowerCase()];
      if (target === void 0) return;
      const day = resolveWeekday(today, target, qualifier);
      if (claims.claim(m.index, m.index + m[0].length, "date")) found.day = day;
    }
  );
  scan(/\b(?:(this|tomorrow)\s+)?(morning|afternoon|evening|night)\b/gi, (m) => {
    const prefix = m[1]?.toLowerCase();
    if (!prefix && !claims.dateTokenEndsBefore(m.index)) return;
    const hour = PART_OF_DAY[m[2].toLowerCase()];
    if (hour === void 0) return;
    if (!claims.claim(m.index, m.index + m[0].length, "date")) return;
    if (prefix === "tomorrow") found.day = addDays2(today, 1);
    found.day ??= today;
    found.impliedHour = hour;
  });
  scan(
    new RegExp(
      String.raw`\b(from\s+)?(${ATOM_SRC})\s*(?:-|–|—|\bto\b|\buntil\b|\btill\b)\s*(${ATOM_SRC})(?!\w)`,
      "gi"
    ),
    (m) => {
      if (found.hour !== null) return;
      const left = parseAtom(m[2]);
      const right = parseAtom(m[3]);
      if (!left || !right) return;
      const strong = Boolean(m[1]) || left.meridiem !== null || right.meridiem !== null || left.named || right.named || m[2].includes(":") || m[3].includes(":");
      if (!strong) return;
      if (!claims.claim(m.index, m.index + m[0].length, "time")) return;
      let s = { hour: left.hour, minute: left.minute };
      let e = { hour: right.hour, minute: right.minute };
      const asMin = (t) => t.hour * 60 + t.minute;
      if (left.meridiem === null && !left.named && right.meridiem !== null) {
        const borrowed = left.hour % 12 + (right.meridiem === "pm" ? 12 : 0);
        s = { hour: left.hour <= 12 ? borrowed : left.hour, minute: left.minute };
        if (asMin(s) >= asMin(e) && left.hour <= 12) {
          s = { hour: left.hour % 12 + (right.meridiem === "pm" ? 0 : 12), minute: left.minute };
        }
      } else if (left.meridiem === null && !left.named) {
        s = daytime(left);
      }
      if (right.meridiem === null && !right.named) {
        if (left.meridiem !== null || left.named || right.hour <= 12) {
          const sameHalf = right.hour % 12 + (s.hour >= 12 ? 12 : 0);
          e = { hour: right.hour <= 12 ? sameHalf : right.hour, minute: right.minute };
          if (asMin(e) <= asMin(s) && right.hour <= 12) {
            e = { hour: right.hour % 12 + 12, minute: right.minute };
          }
        } else {
          e = daytime(right);
        }
      }
      const inverted = asMin(e) <= asMin(s);
      found.hour = s.hour;
      found.minute = s.minute;
      if (inverted && !(s.hour >= 18 || e.hour <= 5)) return;
      found.endHour = e.hour;
      found.endMinute = e.minute;
      found.endNextDay = inverted;
    }
  );
  const takeTime = (atom, m) => {
    if (!atom || found.hour !== null) return;
    if (!claims.claim(m.index, m.index + m[0].length, "time")) return;
    const t = daytime(atom);
    found.hour = t.hour;
    found.minute = t.minute;
  };
  scan(
    /(?:\bat\s+|@\s*|\b)(\d{1,2})(?::(\d{2}))?\s*(a\.m\.|p\.m\.|am|pm)(?!\w)/gi,
    (m) => takeTime(parseAtom(`${m[1]}${m[2] ? `:${m[2]}` : ""}${m[3]}`), m)
  );
  scan(
    /\bat\s+(\d{1,2})(?::(\d{2}))?\b/gi,
    (m) => takeTime(parseAtom(`${m[1]}${m[2] ? `:${m[2]}` : ""}`), m)
  );
  scan(/\b(\d{1,2}):(\d{2})\b/g, (m) => takeTime(parseAtom(`${m[1]}:${m[2]}`), m));
  scan(/\b(noon|midday|midnight)\b/gi, (m) => takeTime(parseAtom(m[1]), m));
  if (!found.location) {
    const conn = /(^|\s)(at|@)(\s+|(?=\S))/gi;
    let cm;
    while (cm = conn.exec(input)) {
      const connStart = cm.index + cm[1].length;
      const textStart = cm.index + cm[0].length;
      if (!claims.free(connStart, textStart) || claims.isTaken(textStart)) continue;
      let stop = claims.nextClaimFrom(textStart);
      const cut = input.slice(textStart, stop).search(/[,;]|\s(?:with|at)\s|\s@\s/i);
      if (cut >= 0) stop = textStart + cut;
      const raw = input.slice(textStart, stop);
      const value = raw.replace(/[\s.,;]+$/, "");
      if (!value || /^\d/.test(value)) continue;
      if (!value.split(/\s+/).some((w) => !LOCATION_STOP.has(w.toLowerCase().replace(/[^a-z]/g, ""))))
        continue;
      const token = claims.claim(connStart, textStart + value.length, "location");
      if (token) {
        found.location = value.trim();
        break;
      }
    }
  }
  claims.tokens.sort((a, b) => a.start - b.start);
  const hasDate = found.day !== null || found.allDay;
  const hasTime = found.hour !== null || found.impliedHour !== null;
  const allDay = found.allDay || found.day !== null && !hasTime && found.durationMin === null;
  let start;
  let end;
  if (allDay) {
    const day = found.day ?? today;
    start = startOfDay(day);
    end = startOfDay(day);
  } else if (found.hour !== null || found.impliedHour !== null) {
    const hour = found.hour ?? found.impliedHour;
    const minute = found.hour !== null ? found.minute : 0;
    let day = found.day;
    if (!day) {
      day = today;
      if (at2(day, hour, minute).getTime() < now.getTime()) day = addDays2(today, 1);
    }
    start = at2(day, hour, minute);
    if (found.endHour !== null) {
      const endDay = found.endNextDay ? addDays2(day, 1) : day;
      end = at2(endDay, found.endHour, found.endMinute);
    } else {
      end = new Date(start.getTime() + (found.durationMin ?? defaultDurationMin) * 6e4);
    }
  } else {
    start = nextHalfHour(now);
    end = new Date(start.getTime() + (found.durationMin ?? defaultDurationMin) * 6e4);
  }
  if (!allDay && end.getTime() <= start.getTime()) {
    end = new Date(start.getTime() + defaultDurationMin * 6e4);
  }
  const confidence = claims.tokens.length === 0 ? "none" : hasDate && hasTime || hasDate && allDay ? "full" : "partial";
  return {
    title: stripTitle(input, claims.tokens),
    start,
    end,
    allDay,
    durationMin: allDay ? null : Math.round((end.getTime() - start.getTime()) / 6e4),
    attendees: found.attendees,
    location: found.location,
    confidence,
    tokens: claims.tokens
  };
}
var normaliseYear = (n) => n < 100 ? 2e3 + n : n;
function resolveYear(today, month, dayNum, year) {
  const build = (y) => {
    const d = new Date(y, month, dayNum);
    return d.getMonth() === month && d.getDate() === dayNum ? dayOf(d) : null;
  };
  if (year !== null) return build(year);
  const thisYear = build(today.y);
  if (!thisYear) return null;
  return daySerial(thisYear) >= daySerial(today) ? thisYear : build(today.y + 1);
}
function stripTitle(input, tokens) {
  if (tokens.length === 0) return input.replace(/\s+/g, " ").trim();
  let out = "";
  let cursor = 0;
  for (const t of [...tokens].sort((a, b) => a.start - b.start)) {
    out += input.slice(cursor, t.start);
    out += " ";
    cursor = t.end;
  }
  out += input.slice(cursor);
  out = out.replace(/\s+/g, " ").trim();
  const edge = /^(?:and|with|w\/|on|at|from|for|to|in|@|[-–—,;.:])\s*/i;
  const edgeEnd = /\s*(?:and|with|w\/|on|at|from|for|to|in|@|[-–—,;.:])$/i;
  let prev;
  do {
    prev = out;
    out = out.replace(edge, "").replace(edgeEnd, "").trim();
  } while (out !== prev);
  return out.replace(/\s+/g, " ").trim();
}

// src/lib/quick-add-view.ts
function highlightSegments(input, tokens) {
  const out = [];
  let cursor = 0;
  for (const t of tokens) {
    if (t.start < cursor || t.end > input.length || t.end <= t.start) continue;
    if (t.start > cursor)
      out.push({ text: input.slice(cursor, t.start), kind: null });
    out.push({ text: input.slice(t.start, t.end), kind: t.kind });
    cursor = t.end;
  }
  if (cursor < input.length)
    out.push({ text: input.slice(cursor), kind: null });
  return out;
}
var UNTITLED = "New event";
function quickAddPreview(result, now) {
  const chips = [];
  if (result.location) chips.push(result.location);
  for (const a of result.attendees) chips.push(a);
  return {
    title: result.title.trim() || UNTITLED,
    when: result.start && result.end ? (
      // The parser's all-day `end` is the INCLUSIVE last day (it mirrors
      // the lane's convention, not the store's exclusive one), so it goes
      // straight into `formatWhen` without a ±1.
      formatWhen(result.start, result.end, result.allDay, now)
    ) : null,
    chips,
    confidence: result.confidence
  };
}

// src/ui/command.tsx
import { Dialog as CommandDialogPrimitive } from "@base-ui/react/dialog";
import { SearchIcon } from "lucide-react";

// src/ui/autocomplete.tsx
import { Autocomplete as AutocompletePrimitive } from "@base-ui/react/autocomplete";
import { ChevronsUpDownIcon, XIcon } from "lucide-react";

// src/ui/scroll-area.tsx
import { ScrollArea as ScrollAreaPrimitive } from "@base-ui/react/scroll-area";
import { jsx as jsx21, jsxs as jsxs14 } from "react/jsx-runtime";
function ScrollArea({
  className,
  children,
  scrollFade = false,
  scrollbarGutter = false,
  fill = false,
  clampContentMinWidth = true,
  overscrollContain = false,
  ...props
}) {
  return /* @__PURE__ */ jsxs14(
    ScrollAreaPrimitive.Root,
    {
      className: cn("size-full min-h-0", className),
      ...props,
      children: [
        /* @__PURE__ */ jsx21(
          ScrollAreaPrimitive.Viewport,
          {
            className: cn(
              "h-full rounded-[inherit] outline-none transition-shadows focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
              overscrollContain && "data-has-overflow-y:overscroll-y-contain data-has-overflow-x:overscroll-x-contain",
              scrollFade && "mask-t-from-[calc(100%-min(var(--fade-size),var(--scroll-area-overflow-y-start)))] mask-b-from-[calc(100%-min(var(--fade-size),var(--scroll-area-overflow-y-end)))] mask-l-from-[calc(100%-min(var(--fade-size),var(--scroll-area-overflow-x-start)))] mask-r-from-[calc(100%-min(var(--fade-size),var(--scroll-area-overflow-x-end)))] [--fade-size:1.5rem]",
              scrollbarGutter && "data-has-overflow-y:pe-2.5 data-has-overflow-x:pb-2.5"
            ),
            "data-slot": "scroll-area-viewport",
            children: /* @__PURE__ */ jsx21(
              ScrollAreaPrimitive.Content,
              {
                className: cn(fill && "size-full"),
                "data-slot": "scroll-area-content",
                style: clampContentMinWidth ? { minWidth: 0 } : void 0,
                children
              }
            )
          }
        ),
        /* @__PURE__ */ jsx21(ScrollBar, { orientation: "vertical" }),
        /* @__PURE__ */ jsx21(ScrollBar, { orientation: "horizontal" }),
        /* @__PURE__ */ jsx21(ScrollAreaPrimitive.Corner, { "data-slot": "scroll-area-corner" })
      ]
    }
  );
}
function ScrollBar({
  className,
  orientation = "vertical",
  ...props
}) {
  return /* @__PURE__ */ jsx21(
    ScrollAreaPrimitive.Scrollbar,
    {
      className: cn(
        "m-1 flex opacity-0 transition-opacity delay-300 data-[orientation=horizontal]:h-1.5 data-[orientation=vertical]:w-1.5 data-[orientation=horizontal]:flex-col data-hovering:opacity-100 data-scrolling:opacity-100 data-hovering:delay-0 data-scrolling:delay-0 data-hovering:duration-100 data-scrolling:duration-100",
        className
      ),
      "data-slot": "scroll-area-scrollbar",
      orientation,
      ...props,
      children: /* @__PURE__ */ jsx21(
        ScrollAreaPrimitive.Thumb,
        {
          className: "relative flex-1 rounded-full bg-foreground/20",
          "data-slot": "scroll-area-thumb"
        }
      )
    }
  );
}

// src/ui/autocomplete.tsx
import { jsx as jsx22, jsxs as jsxs15 } from "react/jsx-runtime";
var Autocomplete = AutocompletePrimitive.Root;
function AutocompleteInput({
  className,
  showTrigger = false,
  showClear = false,
  startAddon,
  size,
  triggerProps,
  clearProps,
  ...props
}) {
  const sizeValue = size ?? "default";
  return /* @__PURE__ */ jsxs15(
    AutocompletePrimitive.InputGroup,
    {
      className: "relative not-has-[>*.w-full]:w-fit w-full text-foreground has-disabled:opacity-64",
      "data-slot": "autocomplete-input-group",
      children: [
        startAddon && /* @__PURE__ */ jsx22(
          "div",
          {
            "aria-hidden": "true",
            className: "pointer-events-none absolute inset-y-0 start-px z-10 flex items-center ps-[calc(--spacing(3)-1px)] opacity-80 has-[+[data-size=sm]]:ps-[calc(--spacing(2.5)-1px)] [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg]:-mx-0.5",
            "data-slot": "autocomplete-start-addon",
            children: startAddon
          }
        ),
        /* @__PURE__ */ jsx22(
          AutocompletePrimitive.Input,
          {
            className: cn(
              startAddon && "data-[size=sm]:*:data-[slot=autocomplete-input]:ps-[calc(--spacing(7.5)-1px)] *:data-[slot=autocomplete-input]:ps-[calc(--spacing(8.5)-1px)] sm:data-[size=sm]:*:data-[slot=autocomplete-input]:ps-[calc(--spacing(7)-1px)] sm:*:data-[slot=autocomplete-input]:ps-[calc(--spacing(8)-1px)]",
              sizeValue === "sm" ? "has-[+[data-slot=autocomplete-trigger],+[data-slot=autocomplete-clear]]:*:data-[slot=autocomplete-input]:pe-6.5" : "has-[+[data-slot=autocomplete-trigger],+[data-slot=autocomplete-clear]]:*:data-[slot=autocomplete-input]:pe-7",
              className
            ),
            "data-slot": "autocomplete-input",
            render: /* @__PURE__ */ jsx22(Input, { nativeInput: true, size: sizeValue }),
            ...props
          }
        ),
        showTrigger && /* @__PURE__ */ jsx22(
          AutocompleteTrigger,
          {
            className: cn(
              "absolute top-1/2 inline-flex size-8 shrink-0 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md border border-transparent opacity-80 outline-none transition-colors pointer-coarse:after:absolute pointer-coarse:after:min-h-11 pointer-coarse:after:min-w-11 hover:opacity-100 has-[+[data-slot=autocomplete-clear]]:hidden sm:size-7 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
              sizeValue === "sm" ? "end-0" : "end-0.5"
            ),
            ...triggerProps,
            children: /* @__PURE__ */ jsx22(AutocompletePrimitive.Icon, { "data-slot": "autocomplete-icon", children: /* @__PURE__ */ jsx22(ChevronsUpDownIcon, {}) })
          }
        ),
        showClear && /* @__PURE__ */ jsx22(
          AutocompleteClear,
          {
            className: cn(
              "absolute top-1/2 inline-flex size-8 shrink-0 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md border border-transparent opacity-80 outline-none transition-colors pointer-coarse:after:absolute pointer-coarse:after:min-h-11 pointer-coarse:after:min-w-11 hover:opacity-100 has-[+[data-slot=autocomplete-clear]]:hidden sm:size-7 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
              sizeValue === "sm" ? "end-0" : "end-0.5"
            ),
            ...clearProps,
            children: /* @__PURE__ */ jsx22(XIcon, {})
          }
        )
      ]
    }
  );
}
function AutocompleteItem({
  className,
  children,
  ...props
}) {
  return /* @__PURE__ */ jsx22(
    AutocompletePrimitive.Item,
    {
      className: cn(
        "flex min-h-8 cursor-default select-none items-center rounded-sm px-2 py-1 text-base outline-none data-disabled:pointer-events-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:opacity-64 sm:min-h-7 sm:text-sm",
        className
      ),
      "data-slot": "autocomplete-item",
      ...props,
      children
    }
  );
}
function AutocompleteGroup({
  className,
  ...props
}) {
  return /* @__PURE__ */ jsx22(
    AutocompletePrimitive.Group,
    {
      className: cn("[[role=group]+&]:mt-1.5", className),
      "data-slot": "autocomplete-group",
      ...props
    }
  );
}
function AutocompleteGroupLabel({
  className,
  ...props
}) {
  return /* @__PURE__ */ jsx22(
    AutocompletePrimitive.GroupLabel,
    {
      className: cn(
        "px-2 py-1.5 font-medium text-muted-foreground text-xs",
        className
      ),
      "data-slot": "autocomplete-group-label",
      ...props
    }
  );
}
function AutocompleteEmpty({
  className,
  ...props
}) {
  return /* @__PURE__ */ jsx22(
    AutocompletePrimitive.Empty,
    {
      className: cn(
        "not-empty:p-2 text-center text-base text-muted-foreground sm:text-sm",
        className
      ),
      "data-slot": "autocomplete-empty",
      ...props
    }
  );
}
var AutocompleteValue = AutocompletePrimitive.Value;
function AutocompleteList({
  className,
  ...props
}) {
  return /* @__PURE__ */ jsx22(ScrollArea, { overscrollContain: true, scrollbarGutter: true, scrollFade: true, children: /* @__PURE__ */ jsx22(
    AutocompletePrimitive.List,
    {
      className: cn(
        "not-empty:scroll-py-1 not-empty:p-1 in-data-has-overflow-y:pe-3",
        className
      ),
      "data-slot": "autocomplete-list",
      ...props
    }
  ) });
}
function AutocompleteClear({
  className,
  ...props
}) {
  return /* @__PURE__ */ jsx22(
    AutocompletePrimitive.Clear,
    {
      className: cn(
        "absolute end-0.5 top-1/2 inline-flex size-8 shrink-0 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md border border-transparent opacity-80 outline-none transition-[color,background-color,box-shadow,opacity] pointer-coarse:after:absolute pointer-coarse:after:min-h-11 pointer-coarse:after:min-w-11 hover:opacity-100 sm:size-7 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
        className
      ),
      "data-slot": "autocomplete-clear",
      ...props,
      children: /* @__PURE__ */ jsx22(XIcon, {})
    }
  );
}
var AutocompleteCollection = AutocompletePrimitive.Collection;
function AutocompleteTrigger({
  className,
  children,
  ...props
}) {
  return /* @__PURE__ */ jsx22(
    AutocompletePrimitive.Trigger,
    {
      className,
      "data-slot": "autocomplete-trigger",
      ...props,
      children
    }
  );
}
var useAutocompleteFilter = AutocompletePrimitive.useFilter;

// src/ui/command.tsx
import { jsx as jsx23, jsxs as jsxs16 } from "react/jsx-runtime";
var CommandDialog = CommandDialogPrimitive.Root;
var CommandDialogPortal = CommandDialogPrimitive.Portal;
var CommandCreateHandle = CommandDialogPrimitive.createHandle;
function CommandDialogBackdrop({
  className,
  ...props
}) {
  return /* @__PURE__ */ jsx23(
    CommandDialogPrimitive.Backdrop,
    {
      className: cn(
        "fixed inset-0 z-50 bg-black/32 backdrop-blur-sm transition-all duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0",
        className
      ),
      "data-slot": "command-dialog-backdrop",
      ...props
    }
  );
}
function CommandDialogViewport({
  className,
  ...props
}) {
  return /* @__PURE__ */ jsx23(
    CommandDialogPrimitive.Viewport,
    {
      className: cn(
        "fixed inset-0 z-50 flex flex-col items-center px-4 py-[max(--spacing(4),4vh)] sm:py-[10vh]",
        className
      ),
      "data-slot": "command-dialog-viewport",
      ...props
    }
  );
}
function CommandDialogPopup({
  className,
  children,
  portalProps,
  ...props
}) {
  return /* @__PURE__ */ jsxs16(CommandDialogPortal, { ...portalProps, children: [
    /* @__PURE__ */ jsx23(CommandDialogBackdrop, {}),
    /* @__PURE__ */ jsx23(CommandDialogViewport, { children: /* @__PURE__ */ jsx23(
      CommandDialogPrimitive.Popup,
      {
        className: cn(
          "relative row-start-2 flex max-h-105 min-h-0 w-full min-w-0 max-w-xl -translate-y-[calc(1.25rem*var(--nested-dialogs))] scale-[calc(1-0.1*var(--nested-dialogs))] flex-col rounded-2xl border bg-popover not-dark:bg-clip-padding text-popover-foreground opacity-[calc(1-0.1*var(--nested-dialogs))] shadow-lg/5 outline-none transition-[scale,opacity,translate] duration-200 ease-in-out will-change-transform before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-2xl)-1px)] before:bg-muted/72 before:shadow-[0_1px_--theme(--color-black/4%)] data-nested:data-ending-style:translate-y-8 data-nested:data-starting-style:translate-y-8 data-nested-dialog-open:origin-top data-ending-style:scale-98 data-starting-style:scale-98 data-ending-style:opacity-0 data-starting-style:opacity-0 **:data-[slot=scroll-area-viewport]:data-has-overflow-y:pe-1 dark:before:shadow-[0_-1px_--theme(--color-white/6%)]",
          className
        ),
        "data-slot": "command-dialog-popup",
        ...props,
        children
      }
    ) })
  ] });
}
function Command({
  autoHighlight = "always",
  keepHighlight = true,
  ...props
}) {
  return /* @__PURE__ */ jsx23(
    Autocomplete,
    {
      autoHighlight,
      inline: true,
      keepHighlight,
      open: true,
      ...props
    }
  );
}
function CommandInput({
  className,
  placeholder = void 0,
  ...props
}) {
  return /* @__PURE__ */ jsx23("div", { className: "px-2.5 py-1.5", children: /* @__PURE__ */ jsx23(
    AutocompleteInput,
    {
      autoFocus: true,
      className: cn(
        "border-transparent! bg-transparent! shadow-none before:hidden has-focus-visible:ring-0",
        className
      ),
      placeholder,
      size: "lg",
      startAddon: /* @__PURE__ */ jsx23(SearchIcon, {}),
      ...props
    }
  ) });
}
function CommandList({
  className,
  ...props
}) {
  return /* @__PURE__ */ jsx23(
    AutocompleteList,
    {
      className: cn("not-empty:scroll-py-2 not-empty:p-2", className),
      "data-slot": "command-list",
      ...props
    }
  );
}
function CommandEmpty({
  className,
  ...props
}) {
  return /* @__PURE__ */ jsx23(
    AutocompleteEmpty,
    {
      className: cn("not-empty:py-6", className),
      "data-slot": "command-empty",
      ...props
    }
  );
}
function CommandGroup({
  className,
  ...props
}) {
  return /* @__PURE__ */ jsx23(
    AutocompleteGroup,
    {
      className,
      "data-slot": "command-group",
      ...props
    }
  );
}
function CommandGroupLabel({
  className,
  ...props
}) {
  return /* @__PURE__ */ jsx23(
    AutocompleteGroupLabel,
    {
      className,
      "data-slot": "command-group-label",
      ...props
    }
  );
}
var CommandCollection = AutocompleteCollection;
function CommandItem({
  className,
  ...props
}) {
  return /* @__PURE__ */ jsx23(
    AutocompleteItem,
    {
      className: cn("py-1.5", className),
      "data-slot": "command-item",
      ...props
    }
  );
}
function CommandFooter({
  className,
  ...props
}) {
  return /* @__PURE__ */ jsx23(
    "div",
    {
      className: cn(
        "flex items-center justify-between gap-2 rounded-b-[calc(var(--radius-2xl)-1px)] border-t px-5 py-3 text-muted-foreground text-xs",
        className
      ),
      "data-slot": "command-footer",
      ...props
    }
  );
}

// src/calendar/quick-add-input.tsx
import { CalendarClock, CornerDownLeft } from "lucide-react";
import { useEffect as useEffect6, useMemo, useRef as useRef8 } from "react";
import { Fragment as Fragment6, jsx as jsx24, jsxs as jsxs17 } from "react/jsx-runtime";
var KIND_STYLE = {
  date: "decoration-blue-500 dark:decoration-blue-400 bg-blue-500/10 dark:bg-blue-400/15",
  time: "decoration-violet-500 dark:decoration-violet-400 bg-violet-500/10 dark:bg-violet-400/15",
  duration: "decoration-emerald-500 dark:decoration-emerald-400 bg-emerald-500/10 dark:bg-emerald-400/15",
  location: "decoration-amber-500 dark:decoration-amber-400 bg-amber-500/12 dark:bg-amber-400/15",
  attendee: "decoration-rose-500 dark:decoration-rose-400 bg-rose-500/10 dark:bg-rose-400/15"
};
var KIND_SWATCH = {
  date: "bg-blue-500 dark:bg-blue-400",
  time: "bg-violet-500 dark:bg-violet-400",
  duration: "bg-emerald-500 dark:bg-emerald-400",
  location: "bg-amber-500 dark:bg-amber-400",
  attendee: "bg-rose-500 dark:bg-rose-400"
};
var KIND_LABEL = {
  date: "date",
  time: "time",
  duration: "duration",
  location: "location",
  attendee: "person"
};
var TYPE = "px-3 py-2 text-base leading-6 font-sans tracking-normal";
function QuickAddInput({
  value,
  onValueChange,
  result,
  now,
  onCommit,
  onBack,
  autoFocus = true
}) {
  const inputRef = useRef8(null);
  const mirrorRef = useRef8(null);
  const segments = useMemo(
    () => result.confidence === "none" ? [{ text: value, kind: null }] : highlightSegments(value, result.tokens),
    [value, result]
  );
  const preview = useMemo(() => quickAddPreview(result, now), [result, now]);
  const ready = value.trim().length > 0;
  useEffect6(() => {
    const input = inputRef.current;
    const mirror = mirrorRef.current;
    if (!input || !mirror) return;
    mirror.scrollLeft = input.scrollLeft;
  }, [value]);
  useEffect6(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);
  const onKeyDown = (e) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (ready) onCommit();
      return;
    }
    if (e.key === "Escape" && onBack) {
      e.preventDefault();
      e.stopPropagation();
      if (value) onValueChange("");
      else onBack();
    }
  };
  return /* @__PURE__ */ jsxs17("div", { className: "flex flex-col", children: [
    /* @__PURE__ */ jsx24("div", { className: "relative px-2.5 py-1.5", children: /* @__PURE__ */ jsxs17("div", { className: "relative", children: [
      /* @__PURE__ */ jsx24(
        "div",
        {
          "aria-hidden": true,
          ref: mirrorRef,
          className: cn(
            "pointer-events-none absolute inset-0 select-none overflow-hidden whitespace-pre text-transparent",
            TYPE
          ),
          children: segments.map(
            (s, i) => s.kind ? /* @__PURE__ */ jsx24(
              "span",
              {
                className: cn(
                  "rounded-[3px] underline decoration-2 underline-offset-4 motion-safe:transition-colors",
                  KIND_STYLE[s.kind]
                ),
                children: s.text
              },
              i
            ) : /* @__PURE__ */ jsx24("span", { children: s.text }, i)
          )
        }
      ),
      /* @__PURE__ */ jsx24(
        "input",
        {
          ref: inputRef,
          value,
          onChange: (e) => onValueChange(e.target.value),
          onScroll: () => {
            const mirror = mirrorRef.current;
            if (mirror && inputRef.current)
              mirror.scrollLeft = inputRef.current.scrollLeft;
          },
          onKeyDown,
          placeholder: "lunch with sam@acme.com tomorrow 1pm at Padella",
          "aria-label": "Quick add an event",
          "aria-describedby": "kloq-quick-add-preview",
          autoComplete: "off",
          spellCheck: false,
          className: cn(
            "relative w-full bg-transparent text-foreground caret-foreground outline-none placeholder:text-muted-foreground",
            TYPE
          )
        }
      )
    ] }) }),
    /* @__PURE__ */ jsx24(
      "div",
      {
        id: "kloq-quick-add-preview",
        "aria-live": "polite",
        className: "flex min-h-14 flex-col gap-1 border-t px-5 py-3",
        children: ready ? /* @__PURE__ */ jsxs17(Fragment6, { children: [
          /* @__PURE__ */ jsxs17("div", { className: "flex items-baseline gap-2", children: [
            /* @__PURE__ */ jsx24("span", { className: "truncate font-medium text-sm text-foreground", children: preview.title }),
            preview.confidence !== "full" ? /* @__PURE__ */ jsx24("span", { className: "shrink-0 text-[11px] text-muted-foreground", children: preview.confidence === "none" ? "no date found" : "partial match" }) : null
          ] }),
          /* @__PURE__ */ jsxs17("div", { className: "flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground", children: [
            /* @__PURE__ */ jsxs17("span", { className: "inline-flex items-center gap-1.5", children: [
              /* @__PURE__ */ jsx24(CalendarClock, { className: "size-3.5" }),
              preview.when ?? "\u2014"
            ] }),
            preview.chips.map((chip) => /* @__PURE__ */ jsx24(
              "span",
              {
                className: "rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground",
                children: chip
              },
              chip
            ))
          ] })
        ] }) : /* @__PURE__ */ jsx24("p", { className: "text-xs text-muted-foreground", children: "Type a sentence \u2014 a date, a time, \u201Cfor 45 minutes\u201D, \u201Cat Padella\u201D, or an email address all get picked up." })
      }
    ),
    /* @__PURE__ */ jsxs17("div", { className: "flex items-center justify-between gap-2 rounded-b-[calc(var(--radius-2xl)-1px)] border-t px-5 py-3 text-muted-foreground text-xs", children: [
      /* @__PURE__ */ jsx24("span", { className: "flex flex-wrap items-center gap-x-3 gap-y-1", children: Object.keys(KIND_LABEL).map((kind) => /* @__PURE__ */ jsxs17("span", { className: "inline-flex items-center gap-1.5", children: [
        /* @__PURE__ */ jsx24(
          "span",
          {
            className: cn("h-0.5 w-3 rounded-full", KIND_SWATCH[kind])
          }
        ),
        KIND_LABEL[kind]
      ] }, kind)) }),
      /* @__PURE__ */ jsxs17("span", { className: "flex shrink-0 items-center gap-1.5", children: [
        /* @__PURE__ */ jsx24(Kbd, { children: /* @__PURE__ */ jsx24(CornerDownLeft, { className: "size-3" }) }),
        "create"
      ] })
    ] })
  ] });
}

// src/calendar/kloq-command.tsx
import { Fragment as Fragment7, jsx as jsx25, jsxs as jsxs18 } from "react/jsx-runtime";
var DEFAULT_QUICK_ADD_MIN = 30;
function KloqCommandMenu({
  open,
  onOpenChange,
  days,
  namesLong,
  viewSetting,
  onSwitchView,
  onJumpToDay,
  onToday,
  onStepRange,
  onQuickCreate,
  onReset,
  onShortcuts,
  events,
  onSelectEvent,
  defaultDurationMin = DEFAULT_QUICK_ADD_MIN
}) {
  const { toggle: toggleDesignMode } = useDesignMode();
  const store = useChronoStore();
  const [mode, setMode] = useState8("commands");
  const [query, setQuery] = useState8("");
  const [quickValue, setQuickValue] = useState8("");
  const [isDark, setIsDark] = useState8(false);
  const [themeId, setThemeId] = useState8("");
  const [now, setNow] = useState8(() => /* @__PURE__ */ new Date(0));
  useEffect7(() => {
    if (!open) return;
    setIsDark(resolveScheme() === "dark");
    setThemeId(getTheme());
    setNow(/* @__PURE__ */ new Date());
    setMode("commands");
    setQuery("");
    setQuickValue("");
  }, [open]);
  const [registered, setRegistered] = useState8([]);
  useEffect7(() => {
    const sync = () => setRegistered(getCommands());
    sync();
    return subscribeCommands(sync);
  }, []);
  const close = useCallback4(() => onOpenChange(false), [onOpenChange]);
  const parsed = useMemo2(
    () => parseQuickAdd(quickValue, now, { defaultDurationMin }),
    [quickValue, now, defaultDurationMin]
  );
  const commitQuickAdd = useCallback4(() => {
    const r = parsed;
    if (!r.start || !r.end) return;
    const preview = quickAddPreview(r, now);
    const base = {
      id: newEventId(),
      title: preview.title,
      color: "blue",
      ...r.location ? { location: r.location } : {},
      ...r.attendees.length ? { attendees: r.attendees.map((email) => ({ email })) } : {}
    };
    const event = r.allDay ? {
      ...base,
      allDay: true,
      start: toDateOnlyString(r.start),
      end: toDateOnlyString(addDays(r.end, 1))
    } : {
      ...base,
      start: formatInstant(r.start),
      end: formatInstant(r.end)
    };
    store.add(event);
    close();
    onSelectEvent?.(event);
  }, [parsed, now, store, close, onSelectEvent]);
  const openQuickAdd = useCallback4((seed) => {
    setQuickValue(seed);
    setMode("quick-add");
  }, []);
  const run = useCallback4(
    (a) => {
      if (a.disabled) return;
      if (!a.nested && !a.keepOpen) close();
      a.run();
    },
    [close]
  );
  const commandActions = useMemo2(() => {
    const out = [];
    const trimmed = query.trim();
    if (trimmed) {
      const r = parseQuickAdd(trimmed, now, { defaultDurationMin });
      const preview = quickAddPreview(r, now);
      out.push({
        id: "quick-add:query",
        search: trimmed,
        always: true,
        label: `Quick add \u201C${preview.title}\u201D`,
        meta: preview.when ?? void 0,
        icon: /* @__PURE__ */ jsx25(CalendarClock2, {}),
        group: "Quick add",
        run: () => openQuickAdd(trimmed),
        nested: true
      });
    }
    for (const hit of searchEvents(events ?? [], trimmed, { now, limit: 6 })) {
      const e = hit.event;
      out.push({
        id: `event:${e.id}`,
        search: `${e.title} ${e.location ?? ""}`,
        always: true,
        label: e.title || "Untitled event",
        meta: formatEventWhen(e, now),
        icon: /* @__PURE__ */ jsx25(Search, {}),
        group: "Events",
        disabled: !onSelectEvent,
        run: () => onSelectEvent?.(e)
      });
    }
    out.push(
      {
        id: "new-event",
        search: "new event create",
        label: "New event",
        hint: "c",
        icon: /* @__PURE__ */ jsx25(CalendarPlus2, {}),
        group: "Calendar",
        order: 0,
        run: onQuickCreate
      },
      {
        id: "quick-add",
        search: "quick add natural language parse",
        label: "Quick add\u2026",
        meta: "Type \u201Clunch tomorrow 1pm\u201D",
        icon: /* @__PURE__ */ jsx25(CalendarClock2, {}),
        group: "Calendar",
        order: 1,
        nested: true,
        run: () => openQuickAdd("")
      },
      {
        id: "reset",
        search: "reset sample events restore",
        label: "Reset sample events",
        icon: /* @__PURE__ */ jsx25(RotateCcw, {}),
        group: "Calendar",
        order: 2,
        run: onReset
      }
    );
    out.push(
      {
        id: "today",
        search: "go to today now",
        label: "Go to today",
        hint: "t",
        icon: /* @__PURE__ */ jsx25(CalendarDays2, {}),
        group: "Navigation",
        order: 0,
        run: onToday
      },
      {
        id: "go-to-date",
        search: "go to date jump picker calendar",
        label: "Go to date\u2026",
        icon: /* @__PURE__ */ jsx25(CalendarSearch, {}),
        group: "Navigation",
        order: 1,
        nested: true,
        run: () => {
          setQuery("");
          setMode("date");
        }
      }
    );
    if (onStepRange) {
      out.push(
        {
          id: "range:prev",
          search: "previous range back week day month earlier",
          label: "Previous range",
          hint: "\u2190",
          icon: /* @__PURE__ */ jsx25(ChevronLeft3, {}),
          group: "Navigation",
          order: 100,
          run: () => onStepRange(-1)
        },
        {
          id: "range:next",
          search: "next range forward week day month later",
          label: "Next range",
          hint: "\u2192",
          icon: /* @__PURE__ */ jsx25(ChevronRight2, {}),
          group: "Navigation",
          order: 101,
          run: () => onStepRange(1)
        }
      );
    }
    days.forEach((d, i) => {
      out.push({
        id: `jump:${d.toDateString()}`,
        search: `jump ${namesLong[i] ?? ""} ${d.getDate()} ${formatDayLabel(d, now)}`,
        label: `Jump to ${namesLong[i] ?? ""} ${d.getDate()}`,
        icon: /* @__PURE__ */ jsx25(CalendarDays2, {}),
        group: "Navigation",
        order: 2 + i,
        run: () => onJumpToDay(d)
      });
    });
    [
      ["day", "Day view", "d"],
      [3, "3-day view", void 0],
      ["week", "Week view", "w"],
      ["month", "Month view", "m"],
      ["agenda", "Schedule view", "a"]
    ].forEach(([key, label, hint], order) => {
      out.push({
        id: `view:${String(key)}`,
        search: `view ${label}`,
        label,
        hint,
        icon: key === "week" || key === "month" ? /* @__PURE__ */ jsx25(Columns32, {}) : key === "agenda" ? /* @__PURE__ */ jsx25(CalendarDays2, {}) : /* @__PURE__ */ jsx25(Square, {}),
        group: "View",
        order,
        checked: key === viewSetting,
        run: () => onSwitchView(key)
      });
    });
    out.push(
      {
        id: "scheme:toggle",
        search: `appearance ${isDark ? "light" : "dark"} mode theme`,
        label: `Switch to ${isDark ? "light" : "dark"} mode`,
        icon: isDark ? /* @__PURE__ */ jsx25(Sun, {}) : /* @__PURE__ */ jsx25(Moon, {}),
        group: "Appearance",
        order: 0,
        run: () => setScheme(isDark ? "light" : "dark")
      },
      {
        id: "scheme:system",
        search: "appearance system mode follow os",
        label: "Match system appearance",
        icon: /* @__PURE__ */ jsx25(MonitorSmartphone, {}),
        group: "Appearance",
        order: 1,
        run: () => setScheme("system")
      },
      {
        id: "theme:picker",
        // searchable by every theme name, so "nord" still finds the way in
        search: `set theme ${THEMES.map((t) => `${t.name} ${t.credit ?? ""}`).join(" ")}`,
        label: "Set theme\u2026",
        meta: THEMES.find((t) => t.id === themeId)?.name,
        icon: /* @__PURE__ */ jsx25(Palette, {}),
        group: "Appearance",
        order: 2,
        nested: true,
        run: () => {
          setQuery("");
          setMode("theme");
        }
      }
    );
    out.push(
      {
        id: "design-mode",
        search: "design mode inspect annotate",
        label: "Toggle design mode",
        hint: "\u2325D",
        icon: /* @__PURE__ */ jsx25(PenTool, {}),
        group: "App",
        order: 0,
        run: toggleDesignMode
      },
      {
        id: "shortcuts",
        search: "keyboard shortcuts help",
        label: "Keyboard shortcuts",
        hint: "?",
        icon: /* @__PURE__ */ jsx25(Keyboard, {}),
        group: "App",
        order: 1,
        run: onShortcuts
      }
    );
    for (const c of registered) {
      out.push({
        id: c.id,
        search: `${c.label} ${c.keywords ?? ""}`,
        label: c.label,
        hint: c.hint,
        group: c.group ?? DEFAULT_COMMAND_GROUP,
        order: c.order,
        checked: c.checked,
        disabled: c.disabled,
        run: c.run
      });
    }
    return out;
  }, [
    query,
    now,
    defaultDurationMin,
    events,
    onSelectEvent,
    openQuickAdd,
    onQuickCreate,
    onReset,
    onToday,
    onStepRange,
    onJumpToDay,
    days,
    namesLong,
    viewSetting,
    onSwitchView,
    isDark,
    themeId,
    toggleDesignMode,
    onShortcuts,
    registered
  ]);
  const dateActions = useMemo2(() => {
    const out = [];
    const trimmed = query.trim();
    if (trimmed) {
      const r = parseQuickAdd(trimmed, now);
      if (r.start && r.confidence !== "none") {
        const target = r.start;
        out.push({
          id: "date:parsed",
          search: trimmed,
          always: true,
          label: `Go to ${formatDayLabel(target, now)}`,
          icon: /* @__PURE__ */ jsx25(CalendarSearch, {}),
          group: "Go to",
          run: () => onJumpToDay(target)
        });
      }
    }
    const presets = [
      ["today", "Today"],
      ["tomorrow", "Tomorrow"],
      ["yesterday", "Yesterday"],
      ["next monday", "Next Monday"],
      ["next week", "Next week"]
    ];
    presets.forEach(([phrase, label], i) => {
      const d = parseQuickAdd(phrase, now).start;
      if (!d) return;
      out.push({
        id: `date:${phrase}`,
        search: `${label} ${phrase} ${formatDayLabel(d, now)}`,
        label,
        meta: formatDayLabel(d, now),
        icon: /* @__PURE__ */ jsx25(CalendarDays2, {}),
        group: "Quick jumps",
        order: i,
        run: () => onJumpToDay(d)
      });
    });
    days.forEach((d, i) => {
      out.push({
        id: `date:col:${d.toDateString()}`,
        search: `${namesLong[i] ?? ""} ${formatDayLabel(d, now)}`,
        label: formatDayLabel(d, now),
        icon: /* @__PURE__ */ jsx25(CalendarDays2, {}),
        group: "In view",
        order: i,
        run: () => onJumpToDay(d)
      });
    });
    return out;
  }, [query, now, onJumpToDay, days, namesLong]);
  const themeActions = useMemo2(() => {
    const out = THEMES.map((t, i) => ({
      id: `theme:${t.id}`,
      search: `${t.name} ${t.credit ?? ""} ${t.family} theme`,
      label: t.name,
      meta: t.credit,
      hint: t.family === "editor" ? "editor" : void 0,
      icon: /* @__PURE__ */ jsx25(Palette, {}),
      group: "Theme",
      order: i,
      checked: t.id === themeId,
      run: () => {
        setTheme(t.id);
        setThemeId(t.id);
      },
      keepOpen: true
    }));
    out.push(
      {
        id: "theme:light",
        search: "light mode appearance",
        label: "Light",
        icon: /* @__PURE__ */ jsx25(Sun, {}),
        group: "Appearance",
        order: 0,
        checked: !isDark,
        keepOpen: true,
        run: () => {
          setScheme("light");
          setIsDark(false);
        }
      },
      {
        id: "theme:dark",
        search: "dark mode appearance",
        label: "Dark",
        icon: /* @__PURE__ */ jsx25(Moon, {}),
        group: "Appearance",
        order: 1,
        checked: isDark,
        keepOpen: true,
        run: () => {
          setScheme("dark");
          setIsDark(true);
        }
      },
      {
        id: "theme:system",
        search: "system appearance follow os",
        label: "Match system",
        icon: /* @__PURE__ */ jsx25(MonitorSmartphone, {}),
        group: "Appearance",
        order: 2,
        keepOpen: true,
        run: () => {
          setScheme("system");
          setIsDark(resolveScheme() === "dark");
        }
      }
    );
    return out;
  }, [themeId, isDark]);
  const surface = useMemo2(() => {
    switch (mode) {
      case "date":
        return {
          title: "Go to date",
          placeholder: "Try \u201Cnext friday\u201D, \u201C12 aug\u201D, \u201Ctomorrow\u201D\u2026",
          groups: groupCommands(dateActions, ["Go to", "Quick jumps", "In view"])
        };
      case "theme":
        return {
          title: "Set theme",
          placeholder: "Search themes\u2026",
          groups: groupCommands(themeActions, ["Theme", "Appearance"])
        };
      default:
        return {
          title: null,
          placeholder: "Type a command, search events, or write an event\u2026",
          groups: groupCommands(commandActions)
        };
    }
  }, [mode, dateActions, themeActions, commandActions]);
  const back = () => {
    setMode("commands");
    setQuery("");
  };
  return /* @__PURE__ */ jsx25(CommandDialog, { open, onOpenChange, children: /* @__PURE__ */ jsx25(CommandDialogPopup, { "aria-label": "Command menu", children: mode === "quick-add" ? /* @__PURE__ */ jsxs18(Fragment7, { children: [
    /* @__PURE__ */ jsx25(SurfaceHeader, { title: "Quick add", onBack: back }),
    /* @__PURE__ */ jsx25(
      QuickAddInput,
      {
        value: quickValue,
        onValueChange: setQuickValue,
        result: parsed,
        now,
        onCommit: commitQuickAdd,
        onBack: back
      }
    )
  ] }) : /* @__PURE__ */ jsxs18(
    Command,
    {
      items: surface.groups,
      value: query,
      onValueChange: setQuery,
      filter: (item, q) => {
        const a = item;
        return a.always === true || matchesQuery(a.search, q);
      },
      children: [
        surface.title ? /* @__PURE__ */ jsx25(SurfaceHeader, { title: surface.title, onBack: back }) : null,
        /* @__PURE__ */ jsx25(
          CommandInput,
          {
            placeholder: surface.placeholder,
            onKeyDown: (e) => {
              if (e.key === "Escape" && mode !== "commands") {
                e.preventDefault();
                e.stopPropagation();
                back();
              }
            }
          }
        ),
        /* @__PURE__ */ jsxs18(CommandList, { className: "max-h-80", children: [
          /* @__PURE__ */ jsx25(CommandEmpty, { children: "Nothing matches." }),
          /* @__PURE__ */ jsx25(CommandCollection, { children: (group) => /* @__PURE__ */ jsxs18(CommandGroup, { items: group.items, children: [
            /* @__PURE__ */ jsx25(CommandGroupLabel, { children: group.value }),
            /* @__PURE__ */ jsx25(CommandCollection, { children: (a) => /* @__PURE__ */ jsxs18(
              CommandItem,
              {
                value: a.search,
                disabled: a.disabled,
                onClick: () => run(a),
                children: [
                  /* @__PURE__ */ jsx25("span", { className: "mr-2 flex size-4 shrink-0 items-center justify-center text-muted-foreground [&_svg]:size-4", children: a.icon }),
                  /* @__PURE__ */ jsxs18("span", { className: "flex-1 truncate", children: [
                    a.label,
                    a.meta ? /* @__PURE__ */ jsx25("span", { className: "ml-2 text-muted-foreground text-xs", children: a.meta }) : null
                  ] }),
                  a.checked ? /* @__PURE__ */ jsx25(
                    Check2,
                    {
                      "aria-hidden": true,
                      className: "ml-2 size-4 shrink-0 text-muted-foreground"
                    }
                  ) : null,
                  a.nested && !a.checked ? /* @__PURE__ */ jsx25(
                    ChevronRight2,
                    {
                      "aria-hidden": true,
                      className: "ml-2 size-4 shrink-0 text-muted-foreground/60"
                    }
                  ) : null,
                  a.hint ? /* @__PURE__ */ jsx25(Kbd, { className: "ml-2 text-muted-foreground", children: a.hint }) : null
                ]
              },
              a.id
            ) })
          ] }, group.value) })
        ] }),
        /* @__PURE__ */ jsxs18(CommandFooter, { children: [
          /* @__PURE__ */ jsxs18("span", { className: "flex items-center gap-1.5", children: [
            /* @__PURE__ */ jsx25(Kbd, { children: "\u2191" }),
            /* @__PURE__ */ jsx25(Kbd, { children: "\u2193" }),
            "navigate"
          ] }),
          /* @__PURE__ */ jsxs18("span", { className: "flex items-center gap-1.5", children: [
            /* @__PURE__ */ jsx25(Kbd, { children: "\u21B5" }),
            "run"
          ] })
        ] })
      ]
    }
  ) }) });
}
function SurfaceHeader({
  title,
  onBack
}) {
  return /* @__PURE__ */ jsxs18("div", { className: "flex items-center gap-2 border-b px-3 py-2", children: [
    /* @__PURE__ */ jsxs18(
      "button",
      {
        type: "button",
        onClick: onBack,
        className: cn(
          "inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-muted-foreground text-xs",
          "outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
          "motion-safe:transition-colors"
        ),
        children: [
          /* @__PURE__ */ jsx25(ArrowLeft, { className: "size-3.5" }),
          "Back"
        ]
      }
    ),
    /* @__PURE__ */ jsx25("span", { className: "font-medium text-sm", children: title })
  ] });
}

// src/ui/dialog.tsx
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { mergeProps as mergeProps3 } from "@base-ui/react/merge-props";
import { useRender as useRender2 } from "@base-ui/react/use-render";
import { XIcon as XIcon2 } from "lucide-react";
import { jsx as jsx26, jsxs as jsxs19 } from "react/jsx-runtime";
var DialogCreateHandle = DialogPrimitive.createHandle;
var Dialog = DialogPrimitive.Root;
var DialogPortal = DialogPrimitive.Portal;
function DialogBackdrop({
  className,
  ...props
}) {
  return /* @__PURE__ */ jsx26(
    DialogPrimitive.Backdrop,
    {
      className: cn(
        "fixed inset-0 z-50 bg-black/32 backdrop-blur-sm transition-all duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0",
        className
      ),
      "data-slot": "dialog-backdrop",
      ...props
    }
  );
}
function DialogViewport({
  className,
  ...props
}) {
  return /* @__PURE__ */ jsx26(
    DialogPrimitive.Viewport,
    {
      className: cn(
        "fixed inset-0 z-50 grid grid-rows-[1fr_auto_3fr] justify-items-center p-4",
        className
      ),
      "data-slot": "dialog-viewport",
      ...props
    }
  );
}
function DialogPopup({
  className,
  children,
  showCloseButton = true,
  bottomStickOnMobile = true,
  closeProps,
  portalProps,
  ...props
}) {
  return /* @__PURE__ */ jsxs19(DialogPortal, { ...portalProps, children: [
    /* @__PURE__ */ jsx26(DialogBackdrop, {}),
    /* @__PURE__ */ jsx26(
      DialogViewport,
      {
        className: cn(
          bottomStickOnMobile && "max-sm:grid-rows-[1fr_auto] max-sm:p-0 max-sm:pt-12"
        ),
        children: /* @__PURE__ */ jsxs19(
          DialogPrimitive.Popup,
          {
            className: cn(
              "relative row-start-2 flex max-h-full min-h-0 w-full min-w-0 max-w-lg origin-center flex-col rounded-2xl border bg-popover not-dark:bg-clip-padding text-popover-foreground opacity-[calc(1-var(--nested-dialogs))] shadow-lg/5 outline-none transition-[scale,opacity,translate] duration-200 ease-in-out will-change-transform before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-2xl)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)] data-ending-style:opacity-0 data-starting-style:opacity-0 sm:scale-[calc(1-0.1*var(--nested-dialogs))] sm:data-ending-style:scale-98 sm:data-starting-style:scale-98 dark:before:shadow-[0_-1px_--theme(--color-white/6%)]",
              bottomStickOnMobile && "max-sm:max-w-none max-sm:origin-bottom max-sm:rounded-none max-sm:border-x-0 max-sm:border-t max-sm:border-b-0 max-sm:data-ending-style:translate-y-4 max-sm:data-starting-style:translate-y-4 max-sm:before:hidden max-sm:before:rounded-none",
              className
            ),
            "data-slot": "dialog-popup",
            ...props,
            children: [
              children,
              showCloseButton && /* @__PURE__ */ jsx26(
                DialogPrimitive.Close,
                {
                  "aria-label": "Close",
                  className: "absolute end-2 top-2",
                  render: /* @__PURE__ */ jsx26(Button, { size: "icon", variant: "ghost" }),
                  ...closeProps,
                  children: /* @__PURE__ */ jsx26(XIcon2, {})
                }
              )
            ]
          }
        )
      }
    )
  ] });
}
function DialogHeader({
  className,
  render,
  ...props
}) {
  const defaultProps = {
    className: cn(
      "flex flex-col gap-2 p-6 in-[[data-slot=dialog-popup]:has([data-slot=dialog-panel])]:pb-3 max-sm:pb-4",
      className
    ),
    "data-slot": "dialog-header"
  };
  return useRender2({
    defaultTagName: "div",
    props: mergeProps3(defaultProps, props),
    render
  });
}
function DialogTitle({
  className,
  ...props
}) {
  return /* @__PURE__ */ jsx26(
    DialogPrimitive.Title,
    {
      className: cn(
        "font-heading font-semibold text-xl leading-none",
        className
      ),
      "data-slot": "dialog-title",
      ...props
    }
  );
}
function DialogPanel({
  className,
  scrollFade = true,
  render,
  ...props
}) {
  const defaultProps = {
    className: cn(
      "p-6 in-[[data-slot=dialog-popup]:has([data-slot=dialog-header])]:pt-1 in-[[data-slot=dialog-popup]:has([data-slot=dialog-footer]:not(.border-t))]:pb-1",
      className
    ),
    "data-slot": "dialog-panel"
  };
  return /* @__PURE__ */ jsx26(ScrollArea, { overscrollContain: true, scrollFade, children: useRender2({
    defaultTagName: "div",
    props: mergeProps3(defaultProps, props),
    render
  }) });
}

// src/calendar/shortcuts-overlay.tsx
import { jsx as jsx27, jsxs as jsxs20 } from "react/jsx-runtime";
var SECTIONS = [
  {
    title: "Create & edit",
    rows: [
      { keys: ["drag"], label: "Draw an event on the grid" },
      { keys: ["c"], label: "New event at the next hour" },
      { keys: ["dbl-click"], label: "New 30-min event under the cursor" },
      { keys: ["\u2318", "\u21B5"], label: "Save the open panel" },
      { keys: ["esc"], label: "Close panel / cancel a drag" },
      { keys: ["1", "\u2013", "5"], label: "Recolor the selected event" },
      { keys: ["\u21E7", "\u2318", "E"], label: "Export the selected event as .ics" }
    ]
  },
  {
    title: "Pointer",
    rows: [
      { keys: ["\u2325", "drag"], label: "Move \u2192 duplicate (ghost solidifies)" },
      { keys: ["\u2325"], label: "Create/resize \u2192 5-minute snap" },
      { keys: ["edges"], label: "Resize \u2014 handles overhang the block" }
    ]
  },
  {
    title: "Navigate",
    rows: [
      { keys: ["\u2190", "\u2192"], label: "Previous / next range (nothing selected)" },
      { keys: ["PgUp", "PgDn"], label: "Previous / next range" },
      { keys: ["t"], label: "Back to today" },
      { keys: ["d"], label: "Day view" },
      { keys: ["w"], label: "Week view" },
      { keys: ["m"], label: "Month view" },
      { keys: ["a"], label: "Schedule view" }
    ]
  },
  {
    title: "Keyboard",
    rows: [
      { keys: ["\u2191", "\u2193", "\u2190", "\u2192"], label: "Walk selection between events" },
      { keys: ["\u2325", "arrows"], label: "Nudge the selected event" },
      { keys: ["\u2325", "\u21E7", "\u2191\u2193"], label: "Grow / shrink from the end" },
      { keys: ["\u2318", "Z"], label: "Undo" },
      { keys: ["\u21E7", "\u2318", "Z"], label: "Redo" }
    ]
  },
  {
    title: "App",
    rows: [
      { keys: ["\u2318", "K"], label: "Command menu \u2014 every action, grouped" },
      { keys: ["\u2325", "D"], label: "Design mode" },
      { keys: ["?"], label: "This sheet" }
    ]
  },
  {
    // Not keystrokes — surfaces. They live here because the honest answer to
    // "what's the shortcut for X?" is increasingly "⌘K, then type it", and a
    // shortcuts sheet that doesn't say so is hiding half the product.
    title: "Inside \u2318K",
    rows: [
      { keys: ["\u2318", "K"], label: "Quick add \u2014 write \u201Clunch tomorrow 1pm\u201D" },
      { keys: ["\u2318", "K"], label: "Search every event, not just this week" },
      { keys: ["\u2318", "K"], label: "Go to date\u2026 \xB7 Go to today \xB7 Jump to a day" },
      { keys: ["\u2318", "K"], label: "Set theme\u2026 \xB7 light / dark / system" },
      { keys: ["esc"], label: "Step back out of a \u2318K picker" }
    ]
  }
];
function ShortcutsOverlay({ open, onOpenChange }) {
  return /* @__PURE__ */ jsx27(Dialog, { open, onOpenChange, children: /* @__PURE__ */ jsxs20(DialogPopup, { className: "max-w-md", children: [
    /* @__PURE__ */ jsx27(DialogHeader, { children: /* @__PURE__ */ jsx27(DialogTitle, { children: "Keyboard shortcuts" }) }),
    /* @__PURE__ */ jsx27(DialogPanel, { className: "flex flex-col gap-4", children: SECTIONS.map((section, i) => /* @__PURE__ */ jsxs20("div", { className: "flex flex-col gap-2", children: [
      i > 0 ? /* @__PURE__ */ jsx27(Separator, { className: "mb-1" }) : null,
      /* @__PURE__ */ jsx27("div", { className: "text-xs font-medium uppercase tracking-wide text-muted-foreground", children: section.title }),
      section.rows.map((row) => /* @__PURE__ */ jsxs20(
        "div",
        {
          className: "flex items-center justify-between gap-4 text-sm",
          children: [
            /* @__PURE__ */ jsx27("span", { className: "text-foreground/90", children: row.label }),
            /* @__PURE__ */ jsx27("span", { className: "flex shrink-0 items-center gap-1", children: row.keys.map((k, j) => /* @__PURE__ */ jsx27(Kbd, { children: k }, j)) })
          ]
        },
        row.label
      ))
    ] }, section.title)) })
  ] }) });
}

// src/calendar/use-calendar-keys.ts
import { useEffect as useEffect8, useRef as useRef9 } from "react";
import { flushSync as flushSync2 } from "react-dom";
var COLOR_ORDER = Object.keys(EVENT_COLORS);
var VIEW_KEYS = {
  d: "day",
  w: "week",
  m: "month",
  a: "agenda"
};
function isTyping(e) {
  return isTypingEvent(e);
}
function useCalendarKeys(opts) {
  const o = useRef9(opts);
  useEffect8(() => {
    o.current = opts;
  });
  useEffect8(() => {
    const scope = watchKeyboardScope(() => o.current.rootRef.current);
    const applyAnimated = (id, patch) => {
      const { registry: registry2, updateEvent } = o.current;
      const node = registry2.get(id);
      const old = node?.getBoundingClientRect();
      flushSync2(() => updateEvent(id, patch));
      const after = registry2.get(id);
      if (!old || !after || matchMedia("(prefers-reduced-motion: reduce)").matches)
        return;
      const now = after.getBoundingClientRect();
      const dx = old.left - now.left;
      const dy = old.top - now.top;
      const sy = now.height > 0 ? old.height / now.height : 1;
      const sx = now.width > 0 ? old.width / now.width : 1;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sy - 1) < 0.01 && Math.abs(sx - 1) < 0.01)
        return;
      after.animate(
        [
          {
            transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`,
            transformOrigin: "top left"
          },
          { transform: "none", transformOrigin: "top left" }
        ],
        { duration: KEYBOARD_SPRING_MS, easing: KEYBOARD_SPRING }
      );
    };
    const reveal = (id) => {
      o.current.registry.get(id)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    };
    const walk = (cur, key) => {
      const timed = o.current.projected.filter((e) => !e.allDay).sort((a, b) => a.dayIndex - b.dayIndex || a.startMin - b.startMin);
      if (key === "ArrowUp" || key === "ArrowDown") {
        const col = timed.filter((e) => e.dayIndex === cur.dayIndex);
        const i = col.findIndex((e) => e.id === cur.id);
        return col[key === "ArrowDown" ? i + 1 : i - 1] ?? null;
      }
      const dir = key === "ArrowRight" ? 1 : -1;
      for (let day = cur.dayIndex + dir; day >= 0 && day < o.current.view.dayCount; day += dir) {
        const col = timed.filter((e) => e.dayIndex === day);
        if (!col.length) continue;
        return col.reduce(
          (best, e) => Math.abs(e.startMin - cur.startMin) < Math.abs(best.startMin - cur.startMin) ? e : best
        );
      }
      return null;
    };
    const onKey = (e) => {
      if (e.defaultPrevented) return;
      const { selectedId, projected, view } = o.current;
      const owned = scope.owns();
      const global = o.current.globalShortcuts ?? false;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        if (!owned && !global) return;
        e.preventDefault();
        o.current.openCommand();
        return;
      }
      if (isTyping(e)) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        if (!owned && !global) return;
        e.preventDefault();
        if (e.shiftKey) o.current.redo();
        else o.current.undo();
        return;
      }
      if (!owned) return;
      if (e.metaKey || e.ctrlKey) return;
      if (e.key === "?") {
        e.preventDefault();
        o.current.openShortcuts();
        return;
      }
      if (e.key === "c" && !e.altKey) {
        e.preventDefault();
        o.current.quickCreate();
        return;
      }
      if (e.key === "PageUp" || e.key === "PageDown") {
        e.preventDefault();
        o.current.stepRange(e.key === "PageUp" ? -1 : 1);
        return;
      }
      if (e.key === "t" && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        o.current.goToday();
        return;
      }
      if (!e.altKey && !e.shiftKey && VIEW_KEYS[e.key] !== void 0) {
        e.preventDefault();
        o.current.switchView(VIEW_KEYS[e.key]);
        return;
      }
      const selected = selectedId ? projected.find((ev) => ev.id === selectedId) ?? null : null;
      if (selected && /^[1-5]$/.test(e.key)) {
        e.preventDefault();
        const color2 = COLOR_ORDER[Number(e.key) - 1];
        o.current.updateEvent(selected.id, { color: color2 });
        requestAnimationFrame(() => {
          document.querySelector(`[data-color-swatch="${color2}"]`)?.animate(
            [
              { transform: "scale(1)" },
              { transform: "scale(1.35)" },
              { transform: "scale(1)" }
            ],
            { duration: 220, easing: "ease-out" }
          );
        });
        return;
      }
      if (!e.key.startsWith("Arrow")) return;
      if (e.altKey && selected) {
        e.preventDefault();
        const step = SNAP_MIN;
        if (selected.allDay) {
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            const delta = e.key === "ArrowRight" ? 1 : -1;
            const span = selected.endDayIndex - selected.dayIndex;
            const lo = Math.max(
              0,
              Math.min(view.dayCount - 1 - span, selected.dayIndex + delta)
            );
            applyAnimated(selected.id, {
              dayIndex: lo,
              endDayIndex: lo + span
            });
          }
          return;
        }
        const duration = selected.endMin - selected.startMin;
        if (e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
          const endMin = Math.max(
            selected.startMin + MIN_EVENT_MIN,
            Math.min(
              DAY_END_HOUR * 60,
              selected.endMin + (e.key === "ArrowDown" ? step : -step)
            )
          );
          applyAnimated(selected.id, { endMin });
        } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          const startMin = Math.max(
            0,
            Math.min(
              DAY_END_HOUR * 60 - duration,
              selected.startMin + (e.key === "ArrowDown" ? step : -step)
            )
          );
          applyAnimated(selected.id, {
            startMin,
            endMin: startMin + duration
          });
        } else {
          const dayIndex2 = Math.max(
            0,
            Math.min(
              view.dayCount - 1,
              selected.dayIndex + (e.key === "ArrowRight" ? 1 : -1)
            )
          );
          applyAnimated(selected.id, { dayIndex: dayIndex2 });
        }
        reveal(selected.id);
        return;
      }
      if (e.altKey) return;
      e.preventDefault();
      if (!selected) {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          o.current.stepRange(e.key === "ArrowLeft" ? -1 : 1);
          return;
        }
        const timed = projected.filter((ev) => !ev.allDay).sort((a, b) => a.dayIndex - b.dayIndex || a.startMin - b.startMin);
        const first = timed.find((ev) => ev.dayIndex === view.todayIndex) ?? timed[0];
        if (first) {
          o.current.select(first.id);
          reveal(first.id);
        }
        return;
      }
      const next = walk(selected, e.key);
      if (next) {
        o.current.select(next.id);
        reveal(next.id);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      scope.dispose();
    };
  }, []);
}

// src/calendar/use-history.ts
import { useCallback as useCallback5, useEffect as useEffect9, useRef as useRef10 } from "react";
import { flushSync as flushSync3 } from "react-dom";
var LIMIT = 100;
var SPRING2 = springLinear();
var SPRING_MS2 = 200;
function idsOf(change) {
  switch (change.type) {
    case "add":
    case "remove":
      return [change.event.id];
    case "update":
      return [change.id];
    case "reset":
      return [];
  }
}
function useHistory(store, registry2) {
  const past = useRef10([]).current;
  const future = useRef10([]).current;
  useEffect9(() => {
    if (!isHistoryCapable(store)) return;
    store.setChangeListener((change, before, after) => {
      past.push({ before, after, ids: idsOf(change) });
      if (past.length > LIMIT) past.shift();
      future.length = 0;
    });
    return () => store.setChangeListener(null);
  }, [store, past, future]);
  const replay = useCallback5(
    (entry, events) => {
      if (!isHistoryCapable(store)) return;
      const reduced3 = matchMedia("(prefers-reduced-motion: reduce)").matches;
      const beforeRects = /* @__PURE__ */ new Map();
      if (!reduced3)
        for (const id of entry.ids) {
          const node = registry2.get(id);
          if (node) beforeRects.set(id, node.getBoundingClientRect());
        }
      flushSync3(() => store.replaceAll(events));
      if (reduced3) return;
      for (const id of entry.ids) {
        const node = registry2.get(id);
        if (!node) continue;
        const old = beforeRects.get(id);
        const now = node.getBoundingClientRect();
        if (!old) {
          node.animate(
            [
              { opacity: 0, transform: "scale(0.94)" },
              { opacity: 1, transform: "none" }
            ],
            { duration: 180, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }
          );
          continue;
        }
        const dx = old.left - now.left;
        const dy = old.top - now.top;
        const sy = now.height > 0 ? old.height / now.height : 1;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sy - 1) < 0.01)
          continue;
        node.animate(
          [
            {
              transform: `translate(${dx}px, ${dy}px) scaleY(${sy})`,
              transformOrigin: "top left"
            },
            { transform: "none", transformOrigin: "top left" }
          ],
          { duration: SPRING_MS2, easing: SPRING2 }
        );
      }
    },
    [store, registry2]
  );
  const undo = useCallback5(() => {
    const entry = past.pop();
    if (!entry) return;
    future.push(entry);
    replay(entry, entry.before);
  }, [past, future, replay]);
  const redo = useCallback5(() => {
    const entry = future.pop();
    if (!entry) return;
    past.push(entry);
    replay(entry, entry.after);
  }, [past, future, replay]);
  return { undo, redo };
}

// src/calendar/jump-to-now.tsx
import { ArrowDown, ArrowUp } from "lucide-react";
import { useEffect as useEffect11, useRef as useRef11, useState as useState10 } from "react";

// src/calendar/time-shade.tsx
import { useEffect as useEffect10, useState as useState9 } from "react";
import { Fragment as Fragment8, jsx as jsx28, jsxs as jsxs21 } from "react/jsx-runtime";
function useNowMinutes() {
  const [minutes, setMinutes] = useState9(null);
  useEffect10(() => {
    const update = () => {
      const now = /* @__PURE__ */ new Date();
      setMinutes(
        now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60
      );
    };
    update();
    const t = setInterval(update, 3e4);
    return () => clearInterval(t);
  }, []);
  return minutes;
}
function TimeShade({ todayIndex, dayCount, workingHours }) {
  const minutes = useNowMinutes();
  const colPct = 100 / dayCount;
  const bottom = minutesToPx(DAY_END_HOUR * 60);
  return /* @__PURE__ */ jsxs21(Fragment8, { children: [
    workingHours ? /* @__PURE__ */ jsxs21(Fragment8, { children: [
      /* @__PURE__ */ jsx28(
        "div",
        {
          "aria-hidden": true,
          className: "cal-offhours",
          style: {
            top: 0,
            height: minutesToPx(workingHours.start * 60),
            left: 0,
            width: "100%"
          }
        }
      ),
      /* @__PURE__ */ jsx28(
        "div",
        {
          "aria-hidden": true,
          className: "cal-offhours",
          style: {
            top: minutesToPx(workingHours.end * 60),
            height: bottom - minutesToPx(workingHours.end * 60),
            left: 0,
            width: "100%"
          }
        }
      )
    ] }) : null,
    minutes !== null && todayIndex >= 0 ? /* @__PURE__ */ jsxs21(Fragment8, { children: [
      todayIndex > 0 ? /* @__PURE__ */ jsx28(
        "div",
        {
          "aria-hidden": true,
          className: "cal-past-shade",
          style: {
            top: 0,
            height: bottom,
            left: 0,
            width: `${todayIndex * colPct}%`
          }
        }
      ) : null,
      /* @__PURE__ */ jsx28(
        "div",
        {
          "aria-hidden": true,
          className: "cal-past-shade",
          style: {
            top: 0,
            height: minutesToPx(minutes),
            left: `${todayIndex * colPct}%`,
            width: `${colPct}%`
          }
        }
      )
    ] }) : null
  ] });
}

// src/calendar/jump-to-now.tsx
import { jsx as jsx29, jsxs as jsxs22 } from "react/jsx-runtime";
function JumpToNow({ scrollRef, todayIndex }) {
  const minutes = useNowMinutes();
  const [dir, setDir] = useState10(null);
  const animRaf = useRef11(0);
  useEffect11(() => {
    const scroll = scrollRef.current;
    if (!scroll || minutes === null || todayIndex < 0) {
      setDir(null);
      return;
    }
    let raf = 0;
    const check = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const nowPx = minutesToPx(minutes);
        const margin = 24;
        if (nowPx < scroll.scrollTop + margin) setDir("up");
        else if (nowPx > scroll.scrollTop + scroll.clientHeight - margin)
          setDir("down");
        else setDir(null);
      });
    };
    check();
    scroll.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      scroll.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
    };
  }, [scrollRef, minutes, todayIndex]);
  useEffect11(() => () => cancelAnimationFrame(animRaf.current), []);
  if (dir === null) return null;
  const jump = () => {
    const scroll = scrollRef.current;
    if (!scroll || minutes === null) return;
    const target = Math.max(
      0,
      Math.min(
        minutesToPx(minutes) - scroll.clientHeight / 2,
        scroll.scrollHeight - scroll.clientHeight
      )
    );
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      scroll.scrollTop = target;
      return;
    }
    cancelAnimationFrame(animRaf.current);
    let x = scroll.scrollTop;
    let v = 0;
    const stiffness = 170;
    const damping = 26;
    let last = performance.now();
    const step = (t) => {
      const dt = Math.min(0.032, (t - last) / 1e3);
      last = t;
      const a = stiffness * (target - x) - damping * v;
      v += a * dt;
      x += v * dt;
      if (Math.abs(target - x) < 0.5 && Math.abs(v) < 0.5) {
        scroll.scrollTop = target;
        return;
      }
      scroll.scrollTop = x;
      animRaf.current = requestAnimationFrame(step);
    };
    animRaf.current = requestAnimationFrame(step);
  };
  return /* @__PURE__ */ jsx29("div", { className: "pointer-events-none absolute inset-x-0 bottom-3 z-30 flex justify-center", children: /* @__PURE__ */ jsxs22(
    Button,
    {
      variant: "outline",
      size: "xs",
      className: "pointer-events-auto rounded-full shadow-md",
      onClick: jump,
      children: [
        dir === "up" ? /* @__PURE__ */ jsx29(ArrowUp, {}) : /* @__PURE__ */ jsx29(ArrowDown, {}),
        "Now"
      ]
    }
  ) });
}

// src/lib/overlap.ts
function layoutDay(dayEvents) {
  const out = /* @__PURE__ */ new Map();
  const sorted = [...dayEvents].sort(
    (a, b) => a.startMin - b.startMin || b.endMin - a.endMin
  );
  let cluster = [];
  let clusterEnd = -1;
  const flush = () => {
    if (!cluster.length) return;
    const colEnds = [];
    const cols = /* @__PURE__ */ new Map();
    for (const e of cluster) {
      let col = colEnds.findIndex((end) => end <= e.startMin);
      if (col === -1) {
        col = colEnds.length;
        colEnds.push(e.endMin);
      } else {
        colEnds[col] = e.endMin;
      }
      cols.set(e.id, col);
    }
    for (const e of cluster) {
      out.set(e.id, { col: cols.get(e.id), cols: colEnds.length });
    }
    cluster = [];
    clusterEnd = -1;
  };
  for (const e of sorted) {
    if (cluster.length && e.startMin >= clusterEnd) flush();
    cluster.push(e);
    clusterEnd = Math.max(clusterEnd, e.endMin);
  }
  flush();
  return out;
}

// src/calendar/week-grid.tsx
import { jsx as jsx30, jsxs as jsxs23 } from "react/jsx-runtime";
var CANVAS_HEIGHT = minutesToPx(DAY_END_HOUR * 60);
function WeekGrid({
  events,
  dayCount,
  dayNamesShort,
  todayIndex,
  canvasRef,
  draftRef,
  registerNode,
  onCanvasPointerDown,
  onCanvasDoubleClick,
  onEventPointerDown,
  selectedId,
  workingHours,
  days,
  onSelect,
  viewSetting,
  onSwitchView
}) {
  const C = useSlots();
  const timed = events.filter((e) => !e.allDay);
  const layouts = /* @__PURE__ */ new Map();
  for (let day = 0; day < dayCount; day++) {
    const dayLayout = layoutDay(timed.filter((e) => e.dayIndex === day));
    for (const [id, l] of dayLayout) layouts.set(id, l);
  }
  const columns = days ?? fallbackDays(dayCount, todayIndex);
  const menu = useCalendarContextMenu({
    hostRef: canvasRef,
    events: timed,
    dayCount
  });
  return /* @__PURE__ */ jsxs23("div", { className: "flex min-w-0 flex-1", children: [
    /* @__PURE__ */ jsx30(
      C.TimeGutter,
      {
        minutesToPx,
        startHour: 1,
        endHour: DAY_END_HOUR,
        height: CANVAS_HEIGHT
      }
    ),
    /* @__PURE__ */ jsxs23(ContextMenu, { open: menu.open, onOpenChange: menu.onOpenChange, children: [
      /* @__PURE__ */ jsxs23(
        ContextMenuTrigger,
        {
          onContextMenuCapture: menu.onContextMenuCapture,
          render: /* @__PURE__ */ jsx30(
            "div",
            {
              ref: canvasRef,
              onPointerDown: onCanvasPointerDown,
              onDoubleClick: onCanvasDoubleClick,
              "data-craft": "intent-threshold",
              className: "relative min-w-0 flex-1 touch-none select-none cal-hour-lines",
              style: { height: CANVAS_HEIGHT }
            }
          ),
          children: [
            /* @__PURE__ */ jsx30(
              TimeShade,
              {
                todayIndex,
                dayCount,
                workingHours
              }
            ),
            Array.from({ length: dayCount }, (_, i) => /* @__PURE__ */ jsx30(
              "div",
              {
                "aria-hidden": true,
                className: "pointer-events-none absolute inset-y-0 border-l border-border/70",
                style: { left: `${i / dayCount * 100}%` }
              },
              i
            )),
            timed.map((event) => /* @__PURE__ */ jsx30(
              C.EventBlock,
              {
                event,
                dayCount,
                dayNamesShort,
                layout: layouts.get(event.id) ?? { col: 0, cols: 1 },
                selected: event.id === selectedId,
                registerNode,
                onPointerDown: onEventPointerDown
              },
              event.id
            )),
            /* @__PURE__ */ jsxs23("div", { ref: draftRef, hidden: true, "data-cal-draft": true, className: "absolute z-30", children: [
              /* @__PURE__ */ jsx30("span", { "aria-hidden": true, "data-slot": "draft-bar" }),
              /* @__PURE__ */ jsx30("span", { "data-slot": "draft-label" })
            ] }),
            /* @__PURE__ */ jsx30(C.NowIndicator, { todayIndex, dayCount })
          ]
        }
      ),
      menu.target?.kind === "event" ? /* @__PURE__ */ jsx30(
        EventContextMenu,
        {
          event: menu.target.event,
          selected: menu.target.event.id === selectedId,
          host: canvasRef,
          days: columns,
          onSelect,
          close: menu.close
        }
      ) : menu.target ? /* @__PURE__ */ jsx30(
        GridContextMenu,
        {
          slot: menu.target,
          host: canvasRef,
          days: columns,
          todayIndex,
          viewSetting,
          onSwitchView,
          onSelect,
          close: menu.close
        }
      ) : null
    ] })
  ] });
}

// src/calendar/calendar-app.tsx
import { Fragment as Fragment9, jsx as jsx31, jsxs as jsxs24 } from "react/jsx-runtime";
function captureSnapshot(root) {
  const rects = /* @__PURE__ */ new Map();
  root?.querySelectorAll("[data-cal-event]").forEach(
    (el) => rects.set(el.dataset.calEvent, el.getBoundingClientRect())
  );
  const headerRects = [];
  root?.querySelectorAll("[data-cal-day-header]").forEach((el) => headerRects.push(el.getBoundingClientRect()));
  return { rects, headerRects };
}
function playViewMorph(root, before) {
  if (!root || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const EASE4 = "cubic-bezier(0.2, 0.8, 0.2, 1)";
  root.querySelectorAll("[data-cal-event]").forEach((el) => {
    const old = before.rects.get(el.dataset.calEvent);
    const now = el.getBoundingClientRect();
    if (!old) {
      el.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 200,
        easing: "ease-out"
      });
      return;
    }
    const dx = old.left - now.left;
    const dy = old.top - now.top;
    const sw = now.width > 0 ? old.width / now.width : 1;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sw - 1) < 0.01) return;
    el.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scaleX(${sw})`, transformOrigin: "left top" },
        { transform: "none", transformOrigin: "left top" }
      ],
      { duration: 220, easing: EASE4 }
    );
  });
}
function playRangeSlide(surface, dir) {
  if (!surface || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  surface.animate(
    [
      { transform: `translateX(${dir * 12}px)`, opacity: 0.4 },
      { transform: "none", opacity: 1 }
    ],
    { duration: 220, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }
  );
}
var EMPTY_PROJECTION = { all: [], timed: [], allDay: [] };
function CalendarApp({
  weekStartsOn = 1,
  components,
  designMode = true,
  workingHours = { start: 9, end: 17 },
  globalShortcuts = false,
  ...storeProps
} = {}) {
  const slots = useMemo3(
    () => ({ ...DEFAULT_COMPONENTS, ...components }),
    [components]
  );
  return /* @__PURE__ */ jsx31(SlotsProvider, { value: slots, children: /* @__PURE__ */ jsx31(
    CalendarAppInner,
    {
      weekStartsOn,
      designMode,
      workingHours,
      globalShortcuts,
      ...storeProps
    }
  ) });
}
function CalendarAppInner({
  weekStartsOn,
  view: viewProp,
  defaultView,
  onViewChange,
  date: dateProp,
  defaultDate,
  onDateChange,
  onRangeChange,
  events: eventsProp,
  onEventsChange,
  defaultEvents,
  persistence,
  onCommit,
  designMode,
  workingHours,
  globalShortcuts,
  onUndo,
  onRedo
}) {
  const C = useSlots();
  const dmEnabled = designMode !== false;
  const dmHint = dmEnabled && (designMode === true || designMode.hint !== false);
  const controlled = eventsProp !== void 0;
  const seam = useRef12({}).current;
  seam.onCommit = onCommit;
  const internalRef = useRef12(null);
  if (!controlled && internalRef.current === null) {
    internalRef.current = new InternalStore(
      defaultEvents ?? SEED_EVENTS,
      persistence === false ? false : persistence ?? localStorageAdapter(),
      seam
    );
  }
  const calendarStore = controlled ? controlledStore(eventsProp, onEventsChange ?? (() => {
  }), seam) : internalRef.current;
  const events = useStoreEvents(calendarStore);
  const [selectedId, setSelectedId] = useState11(null);
  const [newId, setNewId] = useState11(null);
  const viewControlled = viewProp !== void 0;
  const [viewState, setViewState] = useState11(defaultView ?? "week");
  const viewSetting = viewControlled ? viewProp : viewState;
  const dateControlled = dateProp !== void 0;
  const [dateState, setDateState] = useState11(
    () => defaultDate ?? /* @__PURE__ */ new Date()
  );
  const anchorDate = dateControlled ? dateProp : dateState;
  const applyView = useCallback6(
    (next) => {
      if (!viewControlled) setViewState(next);
      onViewChange?.(next);
    },
    [viewControlled, onViewChange]
  );
  const applyDate = useCallback6(
    (next) => {
      if (!dateControlled) setDateState(next);
      onDateChange?.(next);
    },
    [dateControlled, onDateChange]
  );
  const dateKey = anchorDate.toDateString();
  const view = useMemo3(
    () => resolveView(viewSetting, weekStartsOn, anchorDate),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [viewSetting, weekStartsOn, dateKey]
  );
  const isTimeGrid = isTimeGridView(view.kind);
  const isClient = useIsClient();
  const projected = useMemo3(
    () => isClient ? projectEvents(events, view) : EMPTY_PROJECTION,
    [events, view, isClient]
  );
  const rootRef = useRef12(null);
  const surfaceRef = useRef12(null);
  const scrollRef = useRef12(null);
  const canvasRef = useRef12(null);
  const draftRef = useRef12(null);
  const laneRef = useRef12(null);
  const laneDraftRef = useRef12(null);
  const registry2 = useRef12(/* @__PURE__ */ new Map()).current;
  const pendingMorph = useRef12(null);
  seam.onReverted = (ids) => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const pre = /* @__PURE__ */ new Map();
    for (const id of ids) {
      const node = registry2.get(id);
      if (node) pre.set(id, node.getBoundingClientRect());
    }
    requestAnimationFrame(
      () => requestAnimationFrame(() => {
        for (const id of ids) {
          const node = registry2.get(id);
          const old = pre.get(id);
          if (!node) continue;
          const shake = () => node.animate(
            [
              { transform: "translateX(0)" },
              { transform: "translateX(-5px)" },
              { transform: "translateX(4px)" },
              { transform: "translateX(-2px)" },
              { transform: "translateX(0)" }
            ],
            { duration: 260, easing: "ease-out" }
          );
          if (!old) {
            shake();
            continue;
          }
          const now = node.getBoundingClientRect();
          const dx = old.left - now.left;
          const dy = old.top - now.top;
          const sy = now.height > 0 ? old.height / now.height : 1;
          if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sy - 1) < 0.01) {
            shake();
            continue;
          }
          const anim = node.animate(
            [
              {
                transform: `translate(${dx}px, ${dy}px) scaleY(${sy})`,
                transformOrigin: "left top"
              },
              { transform: "none", transformOrigin: "left top" }
            ],
            { duration: 320, easing: springLinear() }
          );
          anim.onfinish = shake;
        }
      })
    );
  };
  const switchView = useCallback6(
    (next) => {
      if (next === viewSetting) return;
      pendingMorph.current = captureSnapshot(rootRef.current);
      setSelectedId(null);
      setNewId(null);
      applyView(next);
    },
    [viewSetting, applyView]
  );
  const jumpToDay = useCallback6(
    (d) => {
      pendingMorph.current = captureSnapshot(rootRef.current);
      setSelectedId(null);
      setNewId(null);
      applyDate(d);
      applyView("day");
    },
    [applyDate, applyView]
  );
  const [lastStep, setLastStep] = useState11(null);
  const pendingSlide = useRef12(null);
  const step = useCallback6(
    (dir) => {
      setLastStep(dir);
      pendingSlide.current = dir;
      setSelectedId(null);
      setNewId(null);
      applyDate(stepAnchor(viewSetting, anchorDate, dir));
    },
    [viewSetting, anchorDate, applyDate]
  );
  const goToday = useCallback6(() => {
    const next = todayAnchor(viewSetting);
    const dir = next.getTime() < startOfLocalDay(anchorDate).getTime() ? -1 : 1;
    setLastStep(dir);
    pendingSlide.current = dir;
    applyDate(next);
  }, [viewSetting, anchorDate, applyDate]);
  useLayoutEffect4(() => {
    if (pendingMorph.current) {
      const snap = pendingMorph.current;
      pendingMorph.current = null;
      pendingSlide.current = null;
      playViewMorph(rootRef.current, snap);
      return;
    }
    const dir = pendingSlide.current;
    pendingSlide.current = null;
    if (dir) playRangeSlide(surfaceRef.current, dir);
  }, [view]);
  const range = useMemo3(() => rangeOfView(view), [view]);
  const rangeCb = useRef12(onRangeChange);
  useEffect12(() => {
    rangeCb.current = onRangeChange;
  });
  const rangeKey = `${range.start.getTime()}:${range.end.getTime()}`;
  useEffect12(() => {
    rangeCb.current?.(range.start, range.end);
  }, [rangeKey]);
  const registerNode = useCallback6(
    (id, node) => {
      if (node) registry2.set(id, node);
      else registry2.delete(id);
    },
    [registry2]
  );
  const projectedRef = useRef12(projected);
  projectedRef.current = projected;
  const { onCanvasPointerDown, onEventPointerDown, onLanePointerDown } = useDragEngine({
    view,
    scrollRef,
    canvasRef,
    draftRef,
    laneRef,
    laneDraftRef,
    openEditor: (id) => {
      setNewId((cur) => cur === id ? cur : null);
      setSelectedId(id);
    },
    onCanvasClick: () => {
      setNewId(null);
      setSelectedId(null);
    },
    commitCreate: (draft) => {
      const id = newEventId();
      calendarStore.add(
        draft.allDay ? {
          id,
          title: "",
          color: "blue",
          allDay: true,
          start: dateOnlyAt(view, draft.dayIndex),
          // inclusive last column → exclusive end
          end: dateOnlyAfter(view, draft.endDayIndex ?? draft.dayIndex)
        } : {
          id,
          title: "",
          color: "blue",
          start: instantAt(view, draft.dayIndex, draft.startMin),
          end: instantAt(view, draft.dayIndex, draft.endMin)
        }
      );
      setNewId(id);
      return id;
    },
    commitMove: (id, patch) => {
      const ev = calendarStore.get(id);
      if (!ev || ev.allDay) return;
      const duration = wallMinutesBetween(ev.start, ev.end);
      const start = instantAt(view, patch.dayIndex, patch.startMin);
      calendarStore.update(id, { start, end: instantPlus(start, duration) });
    },
    commitResize: (id, patch) => {
      const placed = projectedRef.current.timed.find((e) => e.id === id);
      if (!placed) return;
      calendarStore.update(id, {
        start: instantAt(view, placed.dayIndex, patch.startMin),
        end: instantAt(view, placed.dayIndex, patch.endMin)
      });
    },
    commitSpan: (id, patch) => {
      calendarStore.update(id, {
        start: dateOnlyAt(view, patch.dayIndex),
        end: dateOnlyAfter(view, patch.endDayIndex)
      });
    },
    commitDuplicate: (sourceId, patch) => {
      const src = calendarStore.get(sourceId);
      const id = newEventId();
      if (!src || src.allDay) return id;
      const duration = wallMinutesBetween(src.start, src.end);
      const start = instantAt(view, patch.dayIndex, patch.startMin);
      calendarStore.add({ ...src, id, start, end: instantPlus(start, duration) });
      return id;
    },
    // stable per render — the engine reads this every rAF
    getTimedEvents: () => projectedRef.current.timed
  });
  const history = useHistory(calendarStore, registry2);
  const undo = controlled ? onUndo ?? (() => {
  }) : history.undo;
  const redo = controlled ? onRedo ?? (() => {
  }) : history.redo;
  const [commandOpen, setCommandOpen] = useState11(false);
  const [shortcutsOpen, setShortcutsOpen] = useState11(false);
  const quickCreate = useCallback6(
    (col, startMin) => {
      const day = col ?? (view.todayIndex >= 0 ? view.todayIndex : 0);
      const start = startMin ?? Math.min(
        ((/* @__PURE__ */ new Date()).getHours() + 1) * 60,
        DAY_END_HOUR * 60 - DEFAULT_QUICK_ADD_MIN
      );
      const id = newEventId();
      calendarStore.add({
        id,
        title: "",
        color: "blue",
        start: instantAt(view, day, start),
        end: instantAt(view, day, start + DEFAULT_QUICK_ADD_MIN)
      });
      setNewId(id);
      setSelectedId(id);
      requestAnimationFrame(
        () => requestAnimationFrame(() => {
          const node = registry2.get(id);
          if (!node) return;
          node.scrollIntoView({ block: "center", behavior: "smooth" });
          if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
            node.animate(
              [
                { opacity: 0, transform: "scale(0.92)" },
                { opacity: 1, transform: "none" }
              ],
              { duration: KEYBOARD_SPRING_MS, easing: KEYBOARD_SPRING }
            );
        })
      );
    },
    [view, calendarStore, registry2]
  );
  const onCanvasDoubleClick = useCallback6(
    (e) => {
      const canvas = canvasRef.current;
      if (!canvas || e.target.closest("[data-cal-event]"))
        return;
      const rect = canvas.getBoundingClientRect();
      const col = Math.max(
        0,
        Math.min(
          view.dayCount - 1,
          Math.floor((e.clientX - rect.left) / rect.width * view.dayCount)
        )
      );
      const min = Math.min(
        DAY_END_HOUR * 60 - DEFAULT_QUICK_ADD_MIN,
        Math.max(0, snapMinutes(pxToMinutes(e.clientY - rect.top), SNAP_MIN))
      );
      quickCreate(col, min);
    },
    [view, quickCreate]
  );
  useCalendarKeys({
    rootRef,
    globalShortcuts,
    projected: projected.all,
    view,
    selectedId,
    registry: registry2,
    select: (id) => {
      setNewId(null);
      setSelectedId(id);
    },
    updateEvent: (id, patch) => {
      const placed = projected.all.find((e) => e.id === id);
      if (!placed) return;
      const next = {};
      if (patch.color !== void 0) next.color = patch.color;
      const movesInTime = patch.dayIndex !== void 0 || patch.endDayIndex !== void 0 || patch.startMin !== void 0 || patch.endMin !== void 0;
      if (movesInTime) {
        const col = patch.dayIndex ?? placed.dayIndex;
        if (placed.allDay) {
          const endCol = patch.endDayIndex ?? placed.endDayIndex;
          next.start = dateOnlyAt(view, col);
          next.end = dateOnlyAfter(view, endCol);
        } else {
          next.start = instantAt(view, col, patch.startMin ?? placed.startMin);
          next.end = instantAt(view, col, patch.endMin ?? placed.endMin);
        }
      }
      calendarStore.update(id, next);
    },
    quickCreate: () => quickCreate(),
    undo,
    redo,
    openCommand: () => setCommandOpen((v) => !v),
    openShortcuts: () => setShortcutsOpen(true),
    stepRange: step,
    goToday,
    switchView
  });
  useEffect12(() => watchSystemScheme(), []);
  useLayoutEffect4(() => {
    calendarStore.hydrate();
    const scroll = scrollRef.current;
    if (scroll) scroll.scrollTop = HOUR_HEIGHT * 7.5;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const blocks = canvasRef.current ? [
      ...laneRef.current?.querySelectorAll(
        "[data-cal-event]"
      ) ?? [],
      ...canvasRef.current.querySelectorAll("[data-cal-event]")
    ] : [
      ...rootRef.current?.querySelectorAll(
        "[data-cal-event]"
      ) ?? []
    ];
    blocks.forEach((el, i) => {
      el.animate(
        [
          { opacity: 0, transform: "translateY(6px)" },
          { opacity: 1, transform: "none" }
        ],
        {
          duration: 260,
          delay: i * 20,
          easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
          fill: "backwards"
        }
      );
    });
  }, []);
  useLayoutEffect4(() => {
    const scroll = scrollRef.current;
    if (scroll && scroll.scrollTop === 0) scroll.scrollTop = HOUR_HEIGHT * 7.5;
  }, [isTimeGrid]);
  const selectedEvent = selectedId ? projected.all.find((e) => e.id === selectedId) ?? null : null;
  const select = (id, opts) => {
    setNewId(opts?.isNew ? id : null);
    setSelectedId(id);
  };
  return /* @__PURE__ */ jsx31(DesignModeProvider, { scopeRef: rootRef, globalToggle: globalShortcuts, children: /* @__PURE__ */ jsx31(StoreProvider, { value: calendarStore, children: /* @__PURE__ */ jsxs24("div", { ref: rootRef, className: "flex h-dvh flex-col overflow-hidden", children: [
    /* @__PURE__ */ jsxs24("header", { className: "flex items-center justify-between gap-4 border-b px-4 py-2.5", children: [
      /* @__PURE__ */ jsx31("h1", { className: "font-heading shrink-0 text-sm font-semibold tracking-tight", children: "Kloq" }),
      /* @__PURE__ */ jsxs24("div", { className: "flex items-center gap-2", children: [
        /* @__PURE__ */ jsx31(
          CalendarNav,
          {
            view,
            viewSetting,
            onStep: step,
            onToday: goToday,
            onSwitchView: switchView,
            atToday: view.todayIndex >= 0,
            lastStep
          }
        ),
        /* @__PURE__ */ jsxs24(Tooltip, { children: [
          /* @__PURE__ */ jsx31(
            TooltipTrigger,
            {
              render: /* @__PURE__ */ jsxs24(
                Button,
                {
                  variant: "ghost",
                  size: "xs",
                  className: "text-muted-foreground",
                  onClick: () => {
                    setSelectedId(null);
                    calendarStore.reset();
                  },
                  children: [
                    /* @__PURE__ */ jsx31(RotateCcw2, {}),
                    "Reset"
                  ]
                }
              )
            }
          ),
          /* @__PURE__ */ jsx31(TooltipPopup, { children: "Restore sample events" })
        ] })
      ] })
    ] }),
    /* @__PURE__ */ jsx31("div", { ref: surfaceRef, className: "flex min-h-0 flex-1 flex-col", children: view.kind === "month" ? /* @__PURE__ */ jsx31(
      MonthView,
      {
        view,
        events: projected.all,
        selectedId,
        registerNode,
        onSelect: select,
        onOpenDay: jumpToDay,
        viewSetting,
        onSwitchView: switchView
      }
    ) : view.kind === "agenda" ? /* @__PURE__ */ jsx31(
      AgendaView,
      {
        view,
        events: projected.all,
        selectedId,
        registerNode,
        onSelect: select,
        onOpenDay: jumpToDay,
        viewSetting,
        onSwitchView: switchView
      }
    ) : /* @__PURE__ */ jsxs24(Fragment9, { children: [
      /* @__PURE__ */ jsx31(
        "div",
        {
          className: "grid shrink-0 border-b pl-14",
          style: { gridTemplateColumns: `repeat(${view.dayCount}, 1fr)` },
          children: view.days.map((d, i) => /* @__PURE__ */ jsx31(
            C.DayHeader,
            {
              date: d,
              index: i,
              isToday: i === view.todayIndex,
              nameShort: view.namesShort[i]
            },
            d.toDateString()
          ))
        }
      ),
      /* @__PURE__ */ jsx31(
        AllDayLane,
        {
          events: projected.allDay,
          dayCount: view.dayCount,
          dayNamesShort: view.namesShort,
          laneRef,
          laneDraftRef,
          selectedId,
          registerNode,
          onLanePointerDown,
          onEventPointerDown,
          days: view.days,
          onSelect: select
        }
      ),
      /* @__PURE__ */ jsxs24("div", { className: "relative flex min-h-0 flex-1 flex-col", children: [
        /* @__PURE__ */ jsx31(
          "div",
          {
            ref: scrollRef,
            "data-craft": "edge-scroll",
            className: "min-h-0 flex-1 overflow-y-auto overscroll-none",
            children: /* @__PURE__ */ jsx31(
              WeekGrid,
              {
                events: projected.timed,
                dayCount: view.dayCount,
                dayNamesShort: view.namesShort,
                todayIndex: view.todayIndex,
                canvasRef,
                draftRef,
                registerNode,
                onCanvasPointerDown,
                onCanvasDoubleClick,
                onEventPointerDown,
                selectedId,
                workingHours,
                days: view.days,
                viewSetting,
                onSwitchView: switchView,
                onSelect: select
              }
            )
          }
        ),
        /* @__PURE__ */ jsx31(JumpToNow, { scrollRef, todayIndex: view.todayIndex })
      ] })
    ] }) }),
    selectedEvent ? /* @__PURE__ */ jsx31(
      C.EventPanel,
      {
        event: selectedEvent,
        dayNamesLong: view.namesLong,
        dayNamesShort: view.namesShort,
        isNew: selectedEvent.id === newId,
        getAnchor: (id) => registry2.get(id) ?? null,
        onClose: () => {
          setNewId(null);
          setSelectedId(null);
        },
        onCancel: () => {
          if (selectedEvent.id === newId) calendarStore.remove(newId);
          setNewId(null);
          setSelectedId(null);
        }
      }
    ) : null,
    /* @__PURE__ */ jsx31(
      KloqCommandMenu,
      {
        open: commandOpen,
        onOpenChange: setCommandOpen,
        days: view.days,
        namesLong: view.namesLong,
        viewSetting,
        onSwitchView: switchView,
        onJumpToDay: jumpToDay,
        onToday: goToday,
        onQuickCreate: () => quickCreate(),
        onReset: () => {
          setSelectedId(null);
          calendarStore.reset();
        },
        onShortcuts: () => setShortcutsOpen(true),
        events,
        onStepRange: step,
        defaultDurationMin: DEFAULT_QUICK_ADD_MIN,
        onSelectEvent: (e) => {
          pendingMorph.current = captureSnapshot(rootRef.current);
          setNewId(null);
          applyDate(new Date(parseInstant(e.start)));
          setSelectedId(e.id);
          requestAnimationFrame(
            () => requestAnimationFrame(
              () => registry2.get(e.id)?.scrollIntoView({ block: "center", behavior: "smooth" })
            )
          );
        }
      }
    ),
    /* @__PURE__ */ jsx31(ShortcutsOverlay, { open: shortcutsOpen, onOpenChange: setShortcutsOpen }),
    dmEnabled ? /* @__PURE__ */ jsx31(DesignModeOverlay, {}) : null,
    dmHint ? /* @__PURE__ */ jsx31(DesignModeHint, {}) : null
  ] }) }) });
}

// src/calendar/multi-tz-gutter.tsx
import { jsx as jsx32, jsxs as jsxs25 } from "react/jsx-runtime";
function zoneTimeAt(instant, timeZone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "numeric",
    hour12: false
  }).formatToParts(instant);
  const get = (type) => Number(parts.find((p) => p.type === type)?.value ?? "0");
  return { hour: get("hour") % 24, minute: get("minute") };
}
function zoneAbbr(instant, timeZone) {
  const part = new Intl.DateTimeFormat("en-US", {
    timeZone,
    timeZoneName: "short"
  }).formatToParts(instant).find((p) => p.type === "timeZoneName");
  return part?.value ?? timeZone.split("/").pop()?.replace(/_/g, " ") ?? timeZone;
}
function hasFractionalOffset(instant, timeZone) {
  return zoneTimeAt(instant, timeZone).minute !== instant.getMinutes();
}
var pad3 = (n) => String(n).padStart(2, "0");
function formatZoneTime(hour, minute, hour12) {
  if (!hour12) return minute === 0 ? `${pad3(hour)}` : `${pad3(hour)}:${pad3(minute)}`;
  const period = hour < 12 ? "AM" : "PM";
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return minute === 0 ? `${h} ${period}` : `${h}:${pad3(minute)} ${period}`;
}
var norm = (z) => typeof z === "string" ? { timeZone: z } : z;
function MultiTimeZoneGutter({
  minutesToPx: minutesToPx2,
  startHour,
  endHour,
  height,
  zones = [],
  hour12 = true,
  date
}) {
  const columns = zones.map(norm);
  const midnight = new Date(date ?? /* @__PURE__ */ new Date());
  midnight.setHours(0, 0, 0, 0);
  const hours = [];
  for (let h = Math.max(1, startHour); h < endHour; h++) hours.push(h);
  const instantAtHour = (h) => new Date(midnight.getTime() + h * 60 * 60 * 1e3);
  const noonish = instantAtHour(12);
  const fractional = columns.map((c) => hasFractionalOffset(noonish, c.timeZone));
  const width = 56 + columns.reduce((w, _, i) => w + (fractional[i] ? 62 : 46), 0);
  return /* @__PURE__ */ jsxs25(
    "div",
    {
      "aria-hidden": true,
      className: "relative shrink-0 select-none",
      style: { height, width },
      children: [
        /* @__PURE__ */ jsxs25("div", { className: "absolute inset-x-0 top-1 flex items-baseline justify-between px-2", children: [
          columns.map((c) => /* @__PURE__ */ jsx32(
            "span",
            {
              className: "text-[9px] font-medium uppercase tracking-wide text-muted-foreground/50",
              children: c.label ?? zoneAbbr(noonish, c.timeZone)
            },
            c.timeZone
          )),
          /* @__PURE__ */ jsx32("span", { className: "text-[9px] font-medium uppercase tracking-wide text-muted-foreground/50", children: "local" })
        ] }),
        hours.map((hour) => {
          const instant = instantAtHour(hour);
          return /* @__PURE__ */ jsxs25(
            "span",
            {
              className: "absolute inset-x-0 flex -translate-y-1/2 items-baseline justify-between px-2 text-[11px] tabular-nums",
              style: { top: minutesToPx2(hour * 60) },
              children: [
                columns.map((c) => {
                  const { hour: zh, minute: zm } = zoneTimeAt(instant, c.timeZone);
                  return /* @__PURE__ */ jsx32(
                    "span",
                    {
                      className: cn(
                        "text-muted-foreground/45",
                        // a foreign midnight is a day boundary — worth seeing
                        zh === 0 && "font-medium text-muted-foreground/70"
                      ),
                      children: formatZoneTime(zh, zm, hour12)
                    },
                    c.timeZone
                  );
                }),
                /* @__PURE__ */ jsx32("span", { className: "pr-0.5 text-muted-foreground/70", children: formatZoneTime(hour, 0, hour12) })
              ]
            },
            hour
          );
        })
      ]
    }
  );
}
function createMultiTimeZoneGutter(zones, opts = {}) {
  return function BoundMultiTimeZoneGutter(props) {
    return /* @__PURE__ */ jsx32(MultiTimeZoneGutter, { ...props, zones, ...opts });
  };
}
export {
  AGENDA_DAYS,
  COMMAND_GROUPS,
  DEFAULT_COMMAND_GROUP,
  DEFAULT_COMPONENTS,
  DEFAULT_DESCRIBE_OPTIONS,
  DEFAULT_QUICK_ADD_MIN,
  EVENT_COLORS,
  HOUR_HEIGHT,
  CalendarApp as Kloq,
  LEGACY_STORAGE_KEY,
  MAX_N_DAY_VIEW,
  MIN_EVENT_MIN,
  MIN_N_DAY_VIEW,
  MONTH_DAYS,
  MONTH_WEEKS,
  MultiTimeZoneGutter,
  PAYLOAD_VERSION,
  PRESET_IDS,
  RRuleBuilder,
  SCHEME_STORAGE_KEY,
  SEED_EVENTS,
  SNAP_FINE_MIN,
  SNAP_MIN,
  STORAGE_KEY,
  THEMES,
  THEME_RESTORE_SCRIPT,
  THEME_STORAGE_KEY,
  UNTITLED,
  WEEKDAY_CODES,
  addAttendee,
  addAttendees,
  allDayDisplayEnd,
  attendeeLabel,
  attendeeStatus,
  buildSeedEvents,
  clearCommands,
  compareForDay,
  craftBus,
  createMultiTimeZoneGutter,
  dateOnlyAfter,
  dateOnlyAt,
  daysBetween,
  describeRRule,
  downloadICS,
  endOf,
  formatDayLabel,
  formatDurationShort,
  formatEventWhen,
  formatMinutes,
  formatRange,
  formatViewTitle,
  formatWhen,
  formatZoneTime,
  getCommands,
  getScheme,
  getTheme,
  groupAgenda,
  groupCommands,
  hiddenOn,
  highlightSegments,
  initialsFor,
  instantAt,
  instantPlus,
  isBusy,
  isDateOnly,
  isExpressible,
  isTimeGridView,
  isV2Event,
  isValidEmail,
  layoutMonth,
  localStorageAdapter,
  matchesQuery,
  migrateV1,
  minutesOfDate,
  minutesToPx,
  newEventId,
  normalizeQuery,
  nthWeekdayOfMonth,
  parseInstant,
  parseQuickAdd,
  parseRRule,
  presetIdFor,
  presetsFor,
  projectEvents,
  pxToMinutes,
  quickAddPreview,
  rangeOfView,
  readPayload,
  registerCommands,
  removeAttendee,
  resolveScheme,
  resolveView,
  searchEvents,
  serializeRRule,
  setScheme,
  setTheme,
  springLinear,
  startOfWeek,
  stepAnchor,
  stepLabel,
  subscribeCommands,
  summarize,
  summaryLabel,
  toDateOnlyString,
  toICS,
  todayAnchor,
  toggleScheme,
  untilFromDate,
  untilToDate,
  useChronoStore,
  useIsClient,
  viewKind,
  wallMinutesBetween,
  watchSystemScheme,
  weekdayCodeOf,
  withEnd,
  zoneAbbr,
  zoneTimeAt
};
//# sourceMappingURL=index.js.map