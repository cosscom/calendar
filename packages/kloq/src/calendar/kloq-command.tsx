"use client";

/**
 * kloq-command — the ⌘K menu: grouped actions, quick add, whole-store event
 * search, and nested Go to date… / Set theme… pickers.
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
  Keyboard,
  MonitorSmartphone,
  Moon,
  Palette,
  PenTool,
  RotateCcw,
  Search,
  Sun,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useDesignModeToggle } from "./app-context";
import { resolveScheme, getTheme, setScheme, setTheme, THEMES } from "../lib/themes";
import {
  addDays,
  formatInstant,
  toDateOnlyString,
  type CalEvent,
  type KloqView,
} from "../lib/calendar-types";
import { useLatest } from "../lib/use-latest";
import { newEventCalendarId } from "../lib/calendar-sources";
import {
  getCommands,
  subscribeCommands,
  type KloqCommand,
} from "../lib/command-registry";
import {
  canEditEvent,
  commandAllowed,
  commandGroupLabel,
  dayJumps,
  DEFAULT_COMMAND_GROUP,
  groupCommands,
  matchesQuery,
  movePatch,
  type CommandGroupModel,
} from "../lib/command-model";
import { formatDayLabel, formatEventWhen, searchEvents } from "../lib/event-search";
import type { KloqMessageKey } from "../lib/i18n";
import { parseQuickAdd } from "../lib/quick-add";
import { quickAddPreview } from "../lib/quick-add-view";
import { Button } from "../ui/button";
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
import { VIEW_META, viewCommandLabel } from "./view-meta";
import { KbdKeys } from "./kbd-keys";
import {
  displayKey,
  keyActionLabel,
  resolveKeymap,
  type KeyActionId,
  type Keymap,
} from "../lib/keymap";
import { isRtl } from "../lib/inline-direction";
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
import { useRecurrenceScope } from "./recurrence-scope-context";
import { eventTitle } from "../lib/event-text";
import { DEFAULT_QUICK_ADD_MIN } from "../lib/grid-defaults";

interface Action {
  id: string;
  /** What the filter matches against — label plus synonyms. */
  search: string;
  label: string;
  /** Muted secondary line: an event's date, a preset's resolved day. */
  meta?: string;
  hint?: string | readonly string[];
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

/** A built-in: the filter matches what it prints, then `keywords` — English synonyms in every language. */
function action({ keywords, ...a }: Omit<Action, "search"> & { keywords: string }): Action {
  return { ...a, search: `${a.label} ${keywords}` };
}

type MenuMode = "commands" | "quick-add" | "move-to" | "date" | "theme";

/** The built-ins that make an event; left out when the calendar is not `creatable`. */
const CREATES: ReadonlySet<string> = new Set(["new-event", "quick-add", "quick-add:query"]);

interface KloqCommandMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  days: Date[];
  namesLong: string[];
  viewSetting: KloqView;
  /** Which views can be drawn; omit and every view is offered. */
  hasView?: (view: KloqView) => boolean;
  onSwitchView: (view: KloqView) => void;
  onJumpToDay: (date: Date) => void;
  onToday: () => void;
  /** Step the visible range by its own unit; omit and the two rows don't appear. */
  onStepRange?: (dir: -1 | 1) => void;
  onQuickCreate: () => void;
  onReset: () => void;
  onShortcuts: () => void;
  /** The whole store, not the visible projection — search spans every event. */
  events?: CalEvent[];
  /** Navigate to and select an event; without it, results are inert. */
  onSelectEvent?: (event: CalEvent) => void;
  /** Length of a quick-added event when the text doesn't say. */
  defaultDurationMin?: number;
  /** The currently selected event; enables "Move to…". */
  selectedEvent?: CalEvent | null;
  /** Selected occurrence of a recurring series; scoped "Move to…" falls back to the first. */
  selectedOccurrence?: Occurrence | null;
  /** Keymap overrides so key hints show the real bindings. */
  keymap?: Keymap;
  /** Built-in allowlist (see `BUILT_IN_COMMANDS`); omit for all. Registered commands always show. */
  commands?: readonly string[];
}

// the phrase the parser reads, and the key its row is printed from
const DATE_PRESETS = [
  ["today", "palette_date_today"],
  ["tomorrow", "palette_date_tomorrow"],
  ["yesterday", "palette_date_yesterday"],
  ["next monday", "palette_date_next_monday"],
  ["next week", "palette_date_next_week"],
] as const;

// the pickers' own groups; like the built-in ones, the English name is the id
const PICKER_GROUPS: Partial<
  Record<string, Extract<KloqMessageKey, `palette_group_${string}`>>
> = {
  "Go to": "palette_group_go_to",
  "Quick jumps": "palette_group_quick_jumps",
  "In view": "palette_group_in_view",
  Theme: "palette_group_theme",
};

export function KloqCommandMenu(props: KloqCommandMenuProps) {
  const g = useKloqSettings();
  return (
    <CommandDialog open={props.open} onOpenChange={props.onOpenChange}>
      <CommandDialogPopup aria-label={g.t("palette_label")}>
        <CommandMenuBody {...props} />
      </CommandDialogPopup>
    </CommandDialog>
  );
}

/** Mounted only while the popup is: a closed menu builds nothing. */
function CommandMenuBody({
  onOpenChange,
  days,
  namesLong,
  viewSetting,
  hasView,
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
  commands,
}: KloqCommandMenuProps) {
  // null when design mode is not mounted: the command is then left out
  const toggleDesignMode = useDesignModeToggle();
  const store = useKloqStore();
  const g = useKloqSettings();
  const askScope = useRecurrenceScope();

  const [mode, setMode] = useState<MenuMode>("commands");
  const [query, setQuery] = useState("");
  const [quickValue, setQuickValue] = useState("");
  const [moveValue, setMoveValue] = useState("");
  const [isDark, setIsDark] = useState(() => resolveScheme() === "dark");
  const [themeId, setThemeId] = useState(getTheme);
  const [now] = useState(() => new Date());

  const dayLabel = (date: Date, at: Date): string => formatDayLabel(date, at, g.locale);
  const whenFormat = { t: g.t, hour12: g.hour12 };

  const [registered, setRegistered] = useState<KloqCommand[]>(getCommands);
  useEffect(() => subscribeCommands(() => setRegistered(getCommands())), []);


  // read through a ref so a host passing inline callbacks never rebuilds the action list
  const cb = useLatest({
    onOpenChange,
    onSwitchView,
    onJumpToDay,
    onToday,
    onStepRange,
    onQuickCreate,
    onReset,
    onShortcuts,
    onSelectEvent,
    toggleDesignMode,
  });
  const close = () => cb.current.onOpenChange(false);
  // first render, before the input autofocuses: the calendar this menu was opened from
  const [root] = useState<ParentNode>(
    () => document.activeElement?.closest("[data-kloq-root]") ?? document,
  );
  // right to left, → steps back: the range rows point the way their arrow key does
  const [rtl] = useState(() => isRtl(root instanceof Element ? root : document.documentElement));
  // the palette restores focus to where it came from unless focus has moved on; a command that
  // selects an event moves it to that event's block
  const selectEvent = (e: CalEvent) => {
    cb.current.onSelectEvent?.(e);
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        root
          .querySelector<HTMLElement>('[data-cal-event][data-selected="true"]')
          ?.focus({ preventScroll: true }),
      ),
    );
  };

  const movable = selectedEvent && canEditEvent(selectedEvent) ? selectedEvent : null;
  const canStep = Boolean(onStepRange);
  const canSelect = Boolean(onSelectEvent);

  const parsed = useMemo(
    () => parseQuickAdd(quickValue, now, { defaultDurationMin }),
    [quickValue, now, defaultDurationMin],
  );

  const commitQuickAdd = () => {
    const r = parsed;
    if (!r.start || !r.end) return;
    const preview = quickAddPreview(r, now, whenFormat);
    const calendarId = newEventCalendarId();
    const base = {
      id: g.makeId(),
      title: preview.title,
      ...(calendarId ? { calendarId } : {}),
      ...(r.location ? { location: r.location } : {}),
      ...(r.attendees.length
        ? { attendees: r.attendees.map((email) => ({ email })) }
        : {}),
    };
    // the parser's all-day `end` is inclusive; the store's is exclusive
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
    selectEvent(event);
  };

  const openQuickAdd = (seed: string) => {
    setQuickValue(seed);
    setMode("quick-add");
  };

  const run = (a: Action) => {
    if (a.disabled) return;
    // close first so the action never animates behind a closing sheet
    if (!a.nested && !a.keepOpen) close();
    a.run();
  };

  const movableTitle = movable ? eventTitle(movable, g.t) : null;

  const staticActions = useMemo<Action[]>(() => {
    const bound = resolveKeymap(keymap).byAction;
    const hintFor = (id: KeyActionId): string | undefined => {
      const key = bound[id];
      return key ? displayKey(key, g.t) : undefined;
    };
    const out: Action[] = [
      action({
        id: "new-event",
        keywords: "new event create",
        label: g.t("palette_command_new_event"),
        hint: hintFor("create"),
        icon: <CalendarPlus />,
        group: "Calendar",
        order: 0,
        run: () => cb.current.onQuickCreate(),
      }),
      action({
        id: "quick-add",
        keywords: "quick add natural language parse",
        label: g.t("palette_command_quick_add"),
        meta: g.t("palette_command_quick_add_hint"),
        icon: <CalendarClock />,
        group: "Calendar",
        order: 1,
        nested: true,
        run: () => openQuickAdd(""),
      }),
      action({
        id: "reset",
        keywords: "reset sample events restore",
        label: g.t("palette_command_reset"),
        icon: <RotateCcw />,
        group: "Calendar",
        order: 3,
        run: () => cb.current.onReset(),
      }),
      action({
        id: "today",
        keywords: "go to today now",
        label: g.t("palette_command_today"),
        hint: hintFor("today"),
        icon: <CalendarDays />,
        group: "Navigation",
        order: 0,
        run: () => cb.current.onToday(),
      }),
      action({
        id: "go-to-date",
        keywords: "go to date jump picker calendar",
        label: g.t("palette_command_go_to_date"),
        icon: <CalendarSearch />,
        group: "Navigation",
        order: 1,
        nested: true,
        run: () => {
          setQuery("");
          setMode("date");
        },
      }),
    ];
    if (movableTitle !== null)
      out.push(
        action({
          id: "move-to",
          keywords: "move to reschedule shift event",
          label: g.t("palette_command_move_to", { event: movableTitle }),
          meta: g.t("palette_command_move_to_hint"),
          icon: <CalendarClock />,
          group: "Calendar",
          order: 2,
          nested: true,
          run: () => {
            setMoveValue("");
            setMode("move-to");
          },
        }),
      );
    if (canStep)
      out.push(
        action({
          id: "range:prev",
          keywords: "previous range back week day month earlier",
          label: keyActionLabel("prev-period", g.t),
          hint: rtl ? "→" : "←",
          icon: rtl ? <ChevronRight /> : <ChevronLeft />,
          group: "Navigation",
          order: 100,
          run: () => cb.current.onStepRange?.(-1),
        }),
        action({
          id: "range:next",
          keywords: "next range forward week day month later",
          label: keyActionLabel("next-period", g.t),
          hint: rtl ? "←" : "→",
          icon: rtl ? <ChevronLeft /> : <ChevronRight />,
          group: "Navigation",
          order: 101,
          run: () => cb.current.onStepRange?.(1),
        }),
      );
    dayJumps(days).forEach((d, i) => {
      const weekday = namesLong[i] ?? "";
      out.push(
        action({
          id: `jump:${d.toDateString()}`,
          keywords: `jump ${weekday} ${d.getDate()} ${dayLabel(d, now)}`,
          label: g.t("palette_command_jump_to_day", { weekday, day: d.getDate() }),
          icon: <CalendarDays />,
          group: "Navigation",
          order: 2 + i,
          run: () => cb.current.onJumpToDay(d),
        }),
      );
    });
    VIEW_META.forEach(({ key, command, action: keyAction, icon: Icon }, order) => {
      if (hasView && !hasView(key)) return;
      out.push(
        action({
          id: `view:${String(key)}`,
          keywords: `view ${command}`,
          label: viewCommandLabel(key, g.t),
          hint: hintFor(keyAction),
          icon: <Icon />,
          group: "View",
          order,
          checked: key === viewSetting,
          run: () => cb.current.onSwitchView(key),
        }),
      );
    });
    out.push(
      action({
        id: "scheme:toggle",
        keywords: `appearance ${isDark ? "light" : "dark"} mode theme`,
        label: isDark ? g.t("palette_command_light_mode") : g.t("palette_command_dark_mode"),
        icon: isDark ? <Sun /> : <Moon />,
        group: "Appearance",
        order: 0,
        run: () => setScheme(isDark ? "light" : "dark"),
      }),
      action({
        id: "scheme:system",
        keywords: "appearance system mode follow os",
        label: g.t("palette_command_system_appearance"),
        icon: <MonitorSmartphone />,
        group: "Appearance",
        order: 1,
        run: () => setScheme("system"),
      }),
      action({
        id: "theme:picker",
        keywords: `set theme ${THEMES.map((t) => `${t.name} ${t.credit ?? ""}`).join(" ")}`,
        label: g.t("palette_command_set_theme"),
        meta: THEMES.find((t) => t.id === themeId)?.name,
        icon: <Palette />,
        group: "Appearance",
        order: 2,
        nested: true,
        run: () => {
          setQuery("");
          setMode("theme");
        },
      }),
      action({
        id: "shortcuts",
        keywords: "keyboard shortcuts help",
        label: g.t("palette_command_shortcuts"),
        hint: hintFor("shortcuts"),
        icon: <Keyboard />,
        group: "App",
        order: 1,
        run: () => cb.current.onShortcuts(),
      }),
    );
    if (toggleDesignMode)
      out.push(
        action({
          id: "design-mode",
          keywords: "design mode inspect annotate",
          label: g.t("palette_command_design_mode"),
          hint: ["⌥", "D"],
          icon: <PenTool />,
          group: "App",
          order: 0,
          run: () => cb.current.toggleDesignMode?.(),
        }),
      );

    // a registered command sharing a built-in's id replaces it; the rest pass the allowlist
    const shadowed = new Set(registered.map((c) => c.id));
    const merged = out.filter(
      (a) =>
        !shadowed.has(a.id) &&
        commandAllowed(a.id, commands) &&
        (g.creatable || !CREATES.has(a.id)),
    );
    for (const c of registered)
      merged.push({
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
    return merged;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    keymap,
    commands,
    registered,
    days,
    namesLong,
    now,
    viewSetting,
    isDark,
    themeId,
    movableTitle,
    canStep,
    rtl,
    hasView,
    toggleDesignMode,
    g.t,
    g.locale,
    g.creatable,
  ]);

  const queryActions = useMemo<Action[]>(() => {
    const trimmed = query.trim();
    const out: Action[] = [];
    if (trimmed) {
      const r = parseQuickAdd(trimmed, now, { defaultDurationMin });
      const preview = quickAddPreview(r, now, whenFormat);
      out.push({
        id: "quick-add:query",
        search: trimmed,
        always: true,
        label: g.t("palette_command_quick_add_query", { title: preview.title }),
        meta: preview.when ?? undefined,
        icon: <CalendarClock />,
        group: "Quick add",
        run: () => openQuickAdd(trimmed),
        nested: true,
      });
      const target = r.start;
      if (target && !r.title.trim() && r.tokens.some((t) => t.kind === "date"))
        out.push({
          id: "jump:typed",
          search: trimmed,
          always: true,
          label: g.t("palette_command_go_to_day", { day: dayLabel(target, now) }),
          icon: <CalendarSearch />,
          group: "Navigation",
          order: -1,
          run: () => cb.current.onJumpToDay(target),
        });
    }
    for (const hit of searchEvents(events ?? [], trimmed, { now, limit: 6 })) {
      const e = hit.event;
      out.push({
        id: `event:${e.id}`,
        search: `${e.title} ${e.location ?? ""}`,
        always: true,
        label: e.title || g.t("event_untitled_name"),
        meta: formatEventWhen(e, now, whenFormat),
        icon: <Search />,
        group: "Events",
        disabled: !canSelect,
        run: () => selectEvent(e),
      });
    }
    return out.filter(
      (a) => commandAllowed(a.id, commands) && (g.creatable || !CREATES.has(a.id)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, now, defaultDurationMin, events, canSelect, commands, g.t, g.locale, g.hour12, g.creatable]);

  const datePresets = useMemo<Action[]>(() => {
    const out: Action[] = [];
    DATE_PRESETS.forEach(([phrase, key], i) => {
      const d = parseQuickAdd(phrase, now).start;
      if (!d) return;
      const label = g.t(key);
      out.push({
        id: `date:${phrase}`,
        search: `${label} ${phrase} ${dayLabel(d, now)}`,
        label,
        meta: dayLabel(d, now),
        icon: <CalendarDays />,
        group: "Quick jumps",
        order: i,
        run: () => cb.current.onJumpToDay(d),
      });
    });
    dayJumps(days).forEach((d, i) => {
      out.push({
        id: `date:col:${d.toDateString()}`,
        search: `${namesLong[i] ?? ""} ${dayLabel(d, now)}`,
        label: dayLabel(d, now),
        icon: <CalendarDays />,
        group: "In view",
        order: i,
        run: () => cb.current.onJumpToDay(d),
      });
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, days, namesLong, g.t, g.locale]);

  const typedDate = useMemo<Action[]>(() => {
    const trimmed = query.trim();
    if (mode !== "date" || !trimmed) return [];
    const r = parseQuickAdd(trimmed, now);
    if (!r.start || r.confidence === "none") return [];
    const target = r.start;
    return [
      {
        id: "date:parsed",
        search: trimmed,
        always: true,
        label: g.t("palette_command_go_to_day", { day: dayLabel(target, now) }),
        icon: <CalendarSearch />,
        group: "Go to",
        run: () => cb.current.onJumpToDay(target),
      },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, query, now, g.t, g.locale]);

  const themeActions = useMemo<Action[]>(
    () => [
      ...THEMES.map(
        (t, i): Action => ({
          id: `theme:${t.id}`,
          search: `${t.name} ${t.credit ?? ""} ${t.family} theme`,
          label: t.name,
          meta: t.credit,
          hint: t.family === "coss" ? undefined : t.family,
          icon: <Palette />,
          group: "Theme",
          order: i,
          checked: t.id === themeId,
          run: () => {
            setTheme(t.id);
            setThemeId(t.id);
          },
          keepOpen: true,
        }),
      ),
      action({
        id: "theme:light",
        keywords: "light mode appearance",
        label: g.t("palette_theme_light"),
        icon: <Sun />,
        group: "Appearance",
        order: 0,
        checked: !isDark,
        keepOpen: true,
        run: () => {
          setScheme("light");
          setIsDark(false);
        },
      }),
      action({
        id: "theme:dark",
        keywords: "dark mode appearance",
        label: g.t("palette_theme_dark"),
        icon: <Moon />,
        group: "Appearance",
        order: 1,
        checked: isDark,
        keepOpen: true,
        run: () => {
          setScheme("dark");
          setIsDark(true);
        },
      }),
      action({
        id: "theme:system",
        keywords: "system appearance follow os",
        label: g.t("palette_theme_system"),
        icon: <MonitorSmartphone />,
        group: "Appearance",
        order: 2,
        keepOpen: true,
        run: () => {
          setScheme("system");
          setIsDark(resolveScheme() === "dark");
        },
      }),
    ],
    [themeId, isDark, g],
  );

  const surface = useMemo(() => {
    switch (mode) {
      case "date":
        return {
          title: g.t("palette_date_title"),
          placeholder: g.t("palette_date_placeholder"),
          groups: groupCommands(
            [...typedDate, ...datePresets],
            ["Go to", "Quick jumps", "In view"],
          ),
        };
      case "theme":
        return {
          title: g.t("palette_theme_title"),
          placeholder: g.t("palette_theme_placeholder"),
          groups: groupCommands(themeActions, ["Theme", "Appearance"]),
        };
      default:
        return {
          title: null,
          placeholder: g.t("palette_placeholder"),
          groups: groupCommands([...queryActions, ...staticActions]),
        };
    }
  }, [mode, typedDate, datePresets, themeActions, queryActions, staticActions, g]);

  const groupHeading = (group: string): string => {
    const own = mode === "commands" ? undefined : PICKER_GROUPS[group];
    return own ? g.t(own) : commandGroupLabel(group, g.t);
  };

  const back = () => {
    setMode("commands");
    setQuery("");
  };

  if (mode === "move-to" && movable)
    return (
      <>
        <SurfaceHeader
          title={g.t("move_to_title", { event: eventTitle(movable, g.t) })}
          onBack={back}
        />
        <MoveToInput
          value={moveValue}
          onValueChange={setMoveValue}
          event={movable}
          now={now}
          onCommit={(target) => {
            // the target is display-zone wall time
            const patch = movePatch(movable, target, g.displayZone);
            setMoveValue("");
            close();
            // a recurring event asks the scope question first; that dialog outlives this menu
            const occurrence = movable.rrule
              ? (selectedOccurrence ?? occurrenceAt(movable, movable.start))
              : null;
            if (occurrence && askScope) {
              void askScope({ action: "edit", event: movable, occurrence }).then(
                (scope) => {
                  if (!scope) return;
                  applyPlan(
                    store,
                    editOccurrence(movable, occurrence, patch, scope, {
                      makeId: g.makeId,
                    }),
                  );
                },
              );
              return;
            }
            store.update(masterIdOf(movable.id), patch);
          }}
          onBack={back}
        />
      </>
    );

  if (mode === "quick-add")
    return (
      <>
        <SurfaceHeader title={g.t("quick_add_title")} onBack={back} />
        <QuickAddInput
          value={quickValue}
          onValueChange={setQuickValue}
          result={parsed}
          now={now}
          onCommit={commitQuickAdd}
          onBack={back}
        />
      </>
    );

  return (
    <Command
      items={surface.groups}
      value={query}
      onValueChange={setQuery}
      filter={(item, q) => {
        const a = item as unknown as Action;
        return a.always === true || matchesQuery(a.search, q);
      }}
    >
      {surface.title ? <SurfaceHeader title={surface.title} onBack={back} /> : null}
      <CommandInput
        placeholder={surface.placeholder}
        onKeyDown={(e) => {
          // Escape steps out of a nested picker before closing the whole menu
          if (e.key === "Escape" && mode !== "commands") {
            e.preventDefault();
            e.stopPropagation();
            back();
          }
        }}
      />
      <CommandList className="max-h-80">
        <CommandEmpty>{g.t("palette_empty")}</CommandEmpty>
        <CommandCollection>
          {(group: CommandGroupModel<Action>) => (
            <CommandGroup key={group.value} items={group.items}>
              <CommandGroupLabel>{groupHeading(group.value)}</CommandGroupLabel>
              <CommandCollection>
                {(a: Action) => (
                  <CommandItem
                    key={a.id}
                    value={a.search}
                    disabled={a.disabled}
                    onClick={() => run(a)}
                  >
                    <span className="me-2 flex size-4 shrink-0 items-center justify-center text-muted-foreground [&_svg]:size-4">
                      {a.icon}
                    </span>
                    <span className="flex-1 truncate">
                      {a.label}
                      {a.meta ? (
                        <span className="ms-2 text-muted-foreground text-xs">
                          {a.meta}
                        </span>
                      ) : null}
                    </span>
                    {a.checked ? (
                      <Check
                        aria-hidden
                        className="ms-2 size-4 shrink-0 text-muted-foreground"
                      />
                    ) : null}
                    {a.nested && !a.checked ? (
                      <ChevronRight
                        aria-hidden
                        className="ms-2 size-4 shrink-0 text-muted-foreground rtl:rotate-180"
                      />
                    ) : null}
                    {a.hint ? (
                      <KbdKeys
                        className="ms-2 in-data-highlighted:*:bg-background"
                        keys={typeof a.hint === "string" ? [a.hint] : a.hint}
                      />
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
          <KbdKeys keys={["↑", "↓"]} />
          {g.t("palette_footer_navigate")}
        </span>
        <span className="flex items-center gap-3">
          <span className="flex items-center gap-1.5">
            <KbdKeys keys={["↵"]} />
            {g.t("palette_footer_run")}
          </span>
          <span className="flex items-center gap-1.5">
            <KbdKeys keys={["esc"]} />
            {mode === "commands" ? g.t("palette_footer_close") : g.t("palette_footer_back")}
          </span>
        </span>
      </CommandFooter>
    </Command>
  );
}

export function SurfaceHeader({
  title,
  onBack,
}: {
  title: string;
  onBack: () => void;
}) {
  const g = useKloqSettings();
  return (
    <div className="flex items-center gap-2 border-b px-3 py-2">
      <Button
        variant="ghost"
        size="xs"
        className="font-normal text-muted-foreground"
        onClick={onBack}
      >
        <ArrowLeft className="rtl:rotate-180" />
        {g.t("palette_back")}
      </Button>
      <span className="min-w-0 truncate font-medium text-sm">{title}</span>
    </div>
  );
}
