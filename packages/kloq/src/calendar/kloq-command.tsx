"use client";

/**
 * kloq-command — the ⌘K menu.
 *
 * The rule this file is built around, borrowed wholesale from the Notion
 * Calendar teardown: **if it's an action, it's in ⌘K**. So everything the
 * calendar can do is here, grouped, with its shortcut shown — and anything
 * outside the calendar (a demo shell, a host app) can push its own actions in
 * through `registerCommands()` and land in the same list.
 *
 * Three surfaces share the one dialog:
 *
 * - **commands** — the grouped action list, plus two things derived from what
 *   you typed: a quick-add row, and matching events from the *whole store*.
 *   Whole-store search is the point: with real instants an event finally has
 *   somewhere to be found, including weeks the grid isn't showing.
 * - **quick add** — the natural-language field, with the understood spans
 *   underlined live (see `quick-add-input.tsx`).
 * - **nested pickers** — Go to date… and Set theme…, because a flat list of
 *   14 themes stopped scaling the moment there were 14 of them.
 *
 * Everything mutating goes through `useKloqStore()`, so quick add is undoable
 * and hits the optimistic seam exactly like a drag does.
 */

import {
  ArrowLeft,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  CalendarSearch,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Keyboard,
  MonitorSmartphone,
  Moon,
  Palette,
  PenTool,
  RotateCcw,
  Search,
  Square,
  Sun,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useDesignMode } from "../design-mode";
import { resolveScheme, getTheme, setScheme, setTheme, THEMES } from "../lib/themes";
import {
  addDays,
  formatInstant,
  toDateOnlyString,
  type CalEvent,
  type KloqView,
} from "../lib/calendar-types";
import { newEventId } from "../lib/calendar-store";
import { newEventCalendarId } from "../lib/calendar-sources";
import {
  getCommands,
  subscribeCommands,
  type KloqCommand,
} from "../lib/command-registry";
import {
  DEFAULT_COMMAND_GROUP,
  groupCommands,
  matchesQuery,
  type CommandGroupModel,
} from "../lib/command-model";
import { formatDayLabel, formatEventWhen, searchEvents } from "../lib/event-search";
import { parseQuickAdd } from "../lib/quick-add";
import { quickAddPreview } from "../lib/quick-add-view";
import { cn } from "../lib/utils";
import {
  Command,
  CommandCollection,
  CommandDialog,
  CommandDialogPopup,
  CommandEmpty,
  CommandFooter,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandList,
} from "../ui/command";
import { Kbd } from "../ui/kbd";
import {
  displayKey,
  resolveKeymap,
  type KeyActionId,
  type Keymap,
} from "../lib/keymap";
import { QuickAddInput } from "./quick-add-input";
import { MoveToInput } from "./move-to-input";
import {
  applyPlan,
  editOccurrence,
  masterIdOf,
  occurrenceAt,
  type Occurrence,
} from "../lib/recurrence";
import { useKloqStore } from "./store-context";
import { useKloqSettings } from "./settings-context";
import { useRecurrenceScope } from "./use-recurrence-scope";
import { eventTitle } from "../lib/event-text";

/** Default length of an event created from ⌘K, matching quick-create. */
export const DEFAULT_QUICK_ADD_MIN = 30;

interface Action {
  id: string;
  /** What the filter matches against — label plus synonyms. */
  search: string;
  label: string;
  /** Muted secondary line: an event's date, a preset's resolved day. */
  meta?: string;
  hint?: string;
  icon?: ReactNode;
  group: string;
  order?: number;
  checked?: boolean;
  disabled?: boolean;
  /** Already derived from the query — never filter it out again. */
  always?: boolean;
  /** Opens a nested picker: renders a chevron and keeps the dialog open. */
  nested?: boolean;
  /** Acts immediately but leaves the dialog open — a live preview toggle. */
  keepOpen?: boolean;
  run: () => void;
}

type MenuMode = "commands" | "quick-add" | "move-to" | "date" | "theme";

export interface KloqCommandMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  days: Date[];
  namesLong: string[];
  viewSetting: KloqView;
  onSwitchView: (view: KloqView) => void;
  onJumpToDay: (date: Date) => void;
  onToday: () => void;
  /**
   * Step the visible range by its own unit, the way ← / → and PgUp / PgDn do.
   * Omit it and the two rows simply don't appear.
   */
  onStepRange?: (dir: -1 | 1) => void;
  onQuickCreate: () => void;
  onReset: () => void;
  onShortcuts: () => void;
  /**
   * The WHOLE store, not the visible projection — search spans every event
   * that exists, which is the entire reason it's worth having.
   */
  events?: CalEvent[];
  /**
   * Navigate to and select an event. Called for a search hit and for an event
   * quick add just created. Without it, results are inert.
   */
  onSelectEvent?: (event: CalEvent) => void;
  /**
   * Length of a quick-added event when the text doesn't say. Wire this to the
   * same constant quick-create uses so the two can never drift.
   */
  defaultDurationMin?: number;
  /**
   * The currently selected event. Enables "Move to…" — without it that row
   * simply doesn't appear, since there is nothing to move.
   */
  selectedEvent?: CalEvent | null;
  /**
   * Which occurrence of a recurring series is selected. Without it a scoped
   * "Move to…" falls back to the series' first occurrence.
   */
  selectedOccurrence?: Occurrence | null;
  /**
   * Keymap overrides, so the rows' key hints show the REAL bindings — the
   * same table the keyboard layer dispatches from. Omit for the defaults.
   */
  keymap?: Keymap;
}

export function KloqCommandMenu({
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
  defaultDurationMin = DEFAULT_QUICK_ADD_MIN,
  selectedEvent,
  selectedOccurrence,
  keymap,
}: KloqCommandMenuProps) {
  const { toggle: toggleDesignMode } = useDesignMode();
  const store = useKloqStore();
  const g = useKloqSettings();
  const askScope = useRecurrenceScope();

  const [mode, setMode] = useState<MenuMode>("commands");
  const [query, setQuery] = useState("");
  const [quickValue, setQuickValue] = useState("");
  const [moveValue, setMoveValue] = useState("");

  // Re-read on every open rather than at mount: the scheme, the theme and the
  // clock can all change from elsewhere while the menu is closed. Defaulting
  // to light keeps the server render and the first client render identical.
  const [isDark, setIsDark] = useState(false);
  const [themeId, setThemeId] = useState("");
  const [now, setNow] = useState(() => new Date(0));
  useEffect(() => {
    if (!open) return;
    setIsDark(resolveScheme() === "dark");
    setThemeId(getTheme());
    setNow(new Date());
    setMode("commands");
    setQuery("");
    setQuickValue("");
  }, [open]);

  /* ── registered commands ───────────────────────────────────────────
     Subscribed rather than read once, so a host that registers from an
     effect (or toggles `checked`) shows up without reopening the menu.
     Held in state instead of `useSyncExternalStore` because `getCommands()`
     returns a fresh array each call, which that hook would spin on. */
  const [registered, setRegistered] = useState<KloqCommand[]>([]);
  useEffect(() => {
    const sync = () => setRegistered(getCommands());
    sync();
    return subscribeCommands(sync);
  }, []);

  const close = useCallback(() => onOpenChange(false), [onOpenChange]);

  /* ── quick add ─────────────────────────────────────────────────────── */

  const parsed = useMemo(
    () => parseQuickAdd(quickValue, now, { defaultDurationMin }),
    [quickValue, now, defaultDurationMin],
  );

  const commitQuickAdd = useCallback(() => {
    const r = parsed;
    if (!r.start || !r.end) return;
    const preview = quickAddPreview(r, now);
    // the default ACCOUNT's calendar, off the live registry — same rule the
    // drag-create and grid-menu paths follow
    const calendarId = newEventCalendarId();
    const base = {
      id: newEventId(),
      title: preview.title,
      ...(calendarId ? { calendarId } : {}),
      ...(r.location ? { location: r.location } : {}),
      ...(r.attendees.length
        ? { attendees: r.attendees.map((email) => ({ email })) }
        : {}),
    };
    // The parser's all-day `end` is the inclusive last day; the store's is
    // exclusive. This is the boundary, so the +1 happens exactly here.
    const event: CalEvent = r.allDay
      ? {
          ...base,
          allDay: true,
          start: toDateOnlyString(r.start),
          end: toDateOnlyString(addDays(r.end, 1)),
        }
      : {
          ...base,
          start: formatInstant(r.start),
          end: formatInstant(r.end),
        };
    store.add(event);
    close();
    onSelectEvent?.(event);
  }, [parsed, now, store, close, onSelectEvent]);

  const openQuickAdd = useCallback((seed: string) => {
    setQuickValue(seed);
    setMode("quick-add");
  }, []);

  /* ── actions ───────────────────────────────────────────────────────── */

  const run = useCallback(
    (a: Action) => {
      if (a.disabled) return;
      // A nested picker — and a row you're meant to try more than once, like
      // a theme — keeps the dialog open. Everything else dismisses it BEFORE
      // acting, so the action never animates behind a closing sheet.
      if (!a.nested && !a.keepOpen) close();
      a.run();
    },
    [close],
  );

  const commandActions = useMemo<Action[]>(() => {
    const out: Action[] = [];
    const trimmed = query.trim();
    /* live hints — the same table the keyboard dispatches from, so a
       remapped or unbound key never advertises the wrong thing here */
    const bound = resolveKeymap(keymap).byAction;
    const hintFor = (id: KeyActionId): string | undefined => {
      const key = bound[id];
      return key ? displayKey(key) : undefined;
    };

    /* quick add — derived from what's typed, so it leads */
    if (trimmed) {
      const r = parseQuickAdd(trimmed, now, { defaultDurationMin });
      const preview = quickAddPreview(r, now);
      out.push({
        id: "quick-add:query",
        search: trimmed,
        always: true,
        label: `Quick add “${preview.title}”`,
        meta: preview.when ?? undefined,
        icon: <CalendarClock />,
        group: "Quick add",
        run: () => openQuickAdd(trimmed),
        nested: true,
      });
    }

    /* events — the whole store, not the visible range */
    for (const hit of searchEvents(events ?? [], trimmed, { now, limit: 6 })) {
      const e = hit.event;
      out.push({
        id: `event:${e.id}`,
        search: `${e.title} ${e.location ?? ""}`,
        always: true,
        label: e.title || "Untitled event",
        meta: formatEventWhen(e, now),
        icon: <Search />,
        group: "Events",
        disabled: !onSelectEvent,
        run: () => onSelectEvent?.(e),
      });
    }

    /* calendar */
    out.push(
      {
        id: "new-event",
        search: "new event create",
        label: "New event",
        hint: hintFor("create"),
        icon: <CalendarPlus />,
        group: "Calendar",
        order: 0,
        run: onQuickCreate,
      },
      {
        id: "quick-add",
        search: "quick add natural language parse",
        label: "Quick add…",
        meta: "Type “lunch tomorrow 1pm”",
        icon: <CalendarClock />,
        group: "Calendar",
        order: 1,
        nested: true,
        run: () => openQuickAdd(""),
      },
      ...(selectedEvent
        ? [
            {
              id: "move-to",
              search: "move to reschedule shift event",
              label: `Move “${eventTitle(selectedEvent)}” to…`,
              meta: "“next tuesday”, “3pm”, “+2h”",
              icon: <CalendarClock />,
              group: "Calendar" as const,
              order: 2,
              nested: true,
              run: () => {
                setMoveValue("");
                setMode("move-to");
              },
            },
          ]
        : []),
      {
        id: "reset",
        search: "reset sample events restore",
        label: "Reset sample events",
        icon: <RotateCcw />,
        group: "Calendar",
        order: 2,
        run: onReset,
      },
    );

    /* navigation */
    out.push(
      {
        id: "today",
        search: "go to today now",
        label: "Go to today",
        hint: hintFor("today"),
        icon: <CalendarDays />,
        group: "Navigation",
        order: 0,
        run: onToday,
      },
      {
        id: "go-to-date",
        search: "go to date jump picker calendar",
        label: "Go to date…",
        icon: <CalendarSearch />,
        group: "Navigation",
        order: 1,
        nested: true,
        run: () => {
          setQuery("");
          setMode("date");
        },
      },
    );
    if (onStepRange) {
      out.push(
        {
          id: "range:prev",
          search: "previous range back week day month earlier",
          label: "Previous range",
          hint: "←",
          icon: <ChevronLeft />,
          group: "Navigation",
          order: 100,
          run: () => onStepRange(-1),
        },
        {
          id: "range:next",
          search: "next range forward week day month later",
          label: "Next range",
          hint: "→",
          icon: <ChevronRight />,
          group: "Navigation",
          order: 101,
          run: () => onStepRange(1),
        },
      );
    }
    days.forEach((d, i) => {
      out.push({
        id: `jump:${d.toDateString()}`,
        search: `jump ${namesLong[i] ?? ""} ${d.getDate()} ${formatDayLabel(d, now)}`,
        label: `Jump to ${namesLong[i] ?? ""} ${d.getDate()}`,
        icon: <CalendarDays />,
        group: "Navigation",
        order: 2 + i,
        run: () => onJumpToDay(d),
      });
    });

    /* view */
    (
      [
        ["day", "Day view", hintFor("view-day")],
        [3, "3-day view", hintFor("view-3days")],
        ["week", "Week view", hintFor("view-week")],
        ["month", "Month view", hintFor("view-month")],
        ["year", "Year view", hintFor("view-year")],
        ["agenda", "Schedule view", hintFor("view-agenda")],
      ] as [KloqView, string, string | undefined][]
    ).forEach(([key, label, hint], order) => {
      out.push({
        id: `view:${String(key)}`,
        search: `view ${label}`,
        label,
        hint,
        icon:
          key === "week" || key === "month" ? (
            <Columns3 />
          ) : key === "agenda" || key === "year" ? (
            <CalendarDays />
          ) : (
            <Square />
          ),
        group: "View",
        order,
        checked: key === viewSetting,
        run: () => onSwitchView(key),
      });
    });

    /* appearance — the resolved scheme decides which way the toggle reads,
       so the row says what it will DO, never just "toggle" */
    out.push(
      {
        id: "scheme:toggle",
        search: `appearance ${isDark ? "light" : "dark"} mode theme`,
        label: `Switch to ${isDark ? "light" : "dark"} mode`,
        icon: isDark ? <Sun /> : <Moon />,
        group: "Appearance",
        order: 0,
        run: () => setScheme(isDark ? "light" : "dark"),
      },
      {
        id: "scheme:system",
        search: "appearance system mode follow os",
        label: "Match system appearance",
        icon: <MonitorSmartphone />,
        group: "Appearance",
        order: 1,
        run: () => setScheme("system"),
      },
      {
        id: "theme:picker",
        // searchable by every theme name, so "nord" still finds the way in
        search: `set theme ${THEMES.map((t) => `${t.name} ${t.credit ?? ""}`).join(" ")}`,
        label: "Set theme…",
        meta: THEMES.find((t) => t.id === themeId)?.name,
        icon: <Palette />,
        group: "Appearance",
        order: 2,
        nested: true,
        run: () => {
          setQuery("");
          setMode("theme");
        },
      },
    );

    /* app */
    out.push(
      {
        id: "design-mode",
        search: "design mode inspect annotate",
        label: "Toggle design mode",
        hint: "⌥D",
        icon: <PenTool />,
        group: "App",
        order: 0,
        run: toggleDesignMode,
      },
      {
        id: "shortcuts",
        search: "keyboard shortcuts help",
        label: "Keyboard shortcuts",
        hint: hintFor("shortcuts"),
        icon: <Keyboard />,
        group: "App",
        order: 1,
        run: onShortcuts,
      },
    );

    /* registered — grouped alongside, registration order preserved */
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
        run: c.run,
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
    registered,
    selectedEvent,
    keymap,
  ]);

  /* Go to date… — the same parser the quick-add field uses, which is why
     "next friday" and "12 aug" work here without a second date grammar. */
  const dateActions = useMemo<Action[]>(() => {
    const out: Action[] = [];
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
          icon: <CalendarSearch />,
          group: "Go to",
          run: () => onJumpToDay(target),
        });
      }
    }
    const presets: [string, string][] = [
      ["today", "Today"],
      ["tomorrow", "Tomorrow"],
      ["yesterday", "Yesterday"],
      ["next monday", "Next Monday"],
      ["next week", "Next week"],
    ];
    presets.forEach(([phrase, label], i) => {
      const d = parseQuickAdd(phrase, now).start;
      if (!d) return;
      out.push({
        id: `date:${phrase}`,
        search: `${label} ${phrase} ${formatDayLabel(d, now)}`,
        label,
        meta: formatDayLabel(d, now),
        icon: <CalendarDays />,
        group: "Quick jumps",
        order: i,
        run: () => onJumpToDay(d),
      });
    });
    days.forEach((d, i) => {
      out.push({
        id: `date:col:${d.toDateString()}`,
        search: `${namesLong[i] ?? ""} ${formatDayLabel(d, now)}`,
        label: formatDayLabel(d, now),
        icon: <CalendarDays />,
        group: "In view",
        order: i,
        run: () => onJumpToDay(d),
      });
    });
    return out;
  }, [query, now, onJumpToDay, days, namesLong]);

  /* Set theme… — a nested picker, plus the light/dark controls right there,
     so any theme × scheme pair is two keystrokes rather than 28 rows. */
  const themeActions = useMemo<Action[]>(() => {
    const out: Action[] = THEMES.map((t, i) => ({
      id: `theme:${t.id}`,
      search: `${t.name} ${t.credit ?? ""} ${t.family} theme`,
      label: t.name,
      meta: t.credit,
      hint: t.family === "editor" ? "editor" : undefined,
      icon: <Palette />,
      group: "Theme",
      order: i,
      checked: t.id === themeId,
      run: () => {
        setTheme(t.id);
        setThemeId(t.id);
      },
      keepOpen: true,
    }));
    out.push(
      {
        id: "theme:light",
        search: "light mode appearance",
        label: "Light",
        icon: <Sun />,
        group: "Appearance",
        order: 0,
        checked: !isDark,
        keepOpen: true,
        run: () => {
          setScheme("light");
          setIsDark(false);
        },
      },
      {
        id: "theme:dark",
        search: "dark mode appearance",
        label: "Dark",
        icon: <Moon />,
        group: "Appearance",
        order: 1,
        checked: isDark,
        keepOpen: true,
        run: () => {
          setScheme("dark");
          setIsDark(true);
        },
      },
      {
        id: "theme:system",
        search: "system appearance follow os",
        label: "Match system",
        icon: <MonitorSmartphone />,
        group: "Appearance",
        order: 2,
        keepOpen: true,
        run: () => {
          setScheme("system");
          setIsDark(resolveScheme() === "dark");
        },
      },
    );
    return out;
  }, [themeId, isDark]);

  const surface = useMemo(() => {
    switch (mode) {
      case "date":
        return {
          title: "Go to date",
          placeholder: "Try “next friday”, “12 aug”, “tomorrow”…",
          groups: groupCommands(dateActions, ["Go to", "Quick jumps", "In view"]),
        };
      case "theme":
        return {
          title: "Set theme",
          placeholder: "Search themes…",
          groups: groupCommands(themeActions, ["Theme", "Appearance"]),
        };
      default:
        return {
          title: null,
          placeholder: "Type a command, search events, or write an event…",
          groups: groupCommands(commandActions),
        };
    }
  }, [mode, dateActions, themeActions, commandActions]);

  const back = () => {
    setMode("commands");
    setQuery("");
  };

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandDialogPopup aria-label="Command menu">
        {mode === "move-to" && selectedEvent ? (
          <>
            <SurfaceHeader
              title={`Move "${eventTitle(selectedEvent)}"`}
              onBack={back}
            />
            <MoveToInput
              value={moveValue}
              onValueChange={setMoveValue}
              event={selectedEvent}
              now={now}
              onCommit={(target) => {
                // MoveToInput built the target from display-zone wall time
                // (`g.toDisplay`), so the inverse is formatInstant WITH the
                // display zone — without it a zoned calendar shifts every
                // move by the zone offset.
                const patch = {
                  start: formatInstant(target.start, g.displayZone),
                  end: formatInstant(target.end, g.displayZone),
                };
                setMoveValue("");
                onOpenChange(false);
                // A recurring event asks the scope question first — writing
                // the patch straight onto the master would rewrite the whole
                // series with no prompt. The dialog lives at the calendar
                // root (`use-recurrence-scope`), so it survives this menu
                // closing.
                // the SELECTED occurrence, so "this event" moves the instance
                // the user acted on; the first-occurrence fallback covers a
                // host that never passes it
                const occurrence = selectedEvent.rrule
                  ? (selectedOccurrence ??
                    occurrenceAt(selectedEvent, selectedEvent.start))
                  : null;
                if (occurrence && askScope) {
                  void askScope({
                    action: "edit",
                    event: selectedEvent,
                    occurrence,
                  }).then((scope) => {
                    if (!scope) return;
                    applyPlan(
                      store,
                      editOccurrence(selectedEvent, occurrence, patch, scope, {
                        makeId: newEventId,
                      }),
                    );
                  });
                  return;
                }
                store.update(masterIdOf(selectedEvent.id), patch);
              }}
              onBack={back}
            />
          </>
        ) : mode === "quick-add" ? (
          <>
            <SurfaceHeader title="Quick add" onBack={back} />
            <QuickAddInput
              value={quickValue}
              onValueChange={setQuickValue}
              result={parsed}
              now={now}
              onCommit={commitQuickAdd}
              onBack={back}
            />
          </>
        ) : (
          <Command
            items={surface.groups}
            value={query}
            onValueChange={setQuery}
            filter={(item, q) => {
              const a = item as unknown as Action;
              return a.always === true || matchesQuery(a.search, q);
            }}
          >
            {surface.title ? (
              <SurfaceHeader title={surface.title} onBack={back} />
            ) : null}
            <CommandInput
              placeholder={surface.placeholder}
              onKeyDown={(e) => {
                // Escape steps out of a nested picker before it closes the
                // whole menu — one level at a time, like a real submenu.
                if (e.key === "Escape" && mode !== "commands") {
                  e.preventDefault();
                  e.stopPropagation();
                  back();
                }
              }}
            />
            <CommandList className="max-h-80">
              <CommandEmpty>Nothing matches.</CommandEmpty>
              <CommandCollection>
                {(group: CommandGroupModel<Action>) => (
                  <CommandGroup key={group.value} items={group.items}>
                    <CommandGroupLabel>{group.value}</CommandGroupLabel>
                    <CommandCollection>
                      {(a: Action) => (
                        <CommandItem
                          key={a.id}
                          value={a.search}
                          disabled={a.disabled}
                          onClick={() => run(a)}
                        >
                          <span className="mr-2 flex size-4 shrink-0 items-center justify-center text-muted-foreground [&_svg]:size-4">
                            {a.icon}
                          </span>
                          <span className="flex-1 truncate">
                            {a.label}
                            {a.meta ? (
                              <span className="ml-2 text-muted-foreground text-xs">
                                {a.meta}
                              </span>
                            ) : null}
                          </span>
                          {a.checked ? (
                            <Check
                              aria-hidden
                              className="ml-2 size-4 shrink-0 text-muted-foreground"
                            />
                          ) : null}
                          {a.nested && !a.checked ? (
                            <ChevronRight
                              aria-hidden
                              className="ml-2 size-4 shrink-0 text-muted-foreground/60"
                            />
                          ) : null}
                          {a.hint ? (
                            <Kbd className="ml-2 text-muted-foreground">
                              {a.hint}
                            </Kbd>
                          ) : null}
                        </CommandItem>
                      )}
                    </CommandCollection>
                  </CommandGroup>
                )}
              </CommandCollection>
            </CommandList>
            <CommandFooter>
              <span className="flex items-center gap-1.5">
                <Kbd>↑</Kbd>
                <Kbd>↓</Kbd>
                navigate
              </span>
              <span className="flex items-center gap-1.5">
                <Kbd>↵</Kbd>
                run
              </span>
            </CommandFooter>
          </Command>
        )}
      </CommandDialogPopup>
    </CommandDialog>
  );
}

/** Nested-surface header: says where you are, and offers the way back to
    anyone who isn't holding Escape. */
function SurfaceHeader({
  title,
  onBack,
}: {
  title: string;
  onBack: () => void;
}) {
  return (
    <div className="flex items-center gap-2 border-b px-3 py-2">
      <button
        type="button"
        onClick={onBack}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-muted-foreground text-xs",
          "outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
          "motion-safe:transition-colors",
        )}
      >
        <ArrowLeft className="size-3.5" />
        Back
      </button>
      <span className="font-medium text-sm">{title}</span>
    </div>
  );
}
