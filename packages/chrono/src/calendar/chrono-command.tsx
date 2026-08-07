"use client";

/**
 * chrono-command — the ⌘K menu. Every calendar action, searchable:
 * create, jump to a visible day, today, views, themes, design mode,
 * reset, shortcuts help.
 */

import {
  CalendarDays,
  CalendarPlus,
  Columns3,
  Keyboard,
  Palette,
  PenTool,
  RotateCcw,
  Square,
} from "lucide-react";
import { useMemo } from "react";
import type { ReactNode } from "react";
import { useDesignMode } from "../design-mode";
import { setTheme, THEMES } from "../lib/themes";
import type { ChronoView } from "../lib/calendar-types";
import {
  Command,
  CommandCollection,
  CommandDialog,
  CommandDialogPopup,
  CommandEmpty,
  CommandFooter,
  CommandInput,
  CommandItem,
  CommandList,
} from "../ui/command";
import { Kbd } from "../ui/kbd";

interface Action {
  value: string;
  label: string;
  hint?: string;
  icon: ReactNode;
  run: () => void;
}

export interface ChronoCommandMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  days: Date[];
  namesLong: string[];
  viewSetting: ChronoView;
  onSwitchView: (view: ChronoView) => void;
  onJumpToDay: (date: Date) => void;
  onToday: () => void;
  onQuickCreate: () => void;
  onReset: () => void;
  onShortcuts: () => void;
}

export function ChronoCommandMenu({
  open,
  onOpenChange,
  days,
  namesLong,
  viewSetting,
  onSwitchView,
  onJumpToDay,
  onToday,
  onQuickCreate,
  onReset,
  onShortcuts,
}: ChronoCommandMenuProps) {
  const { toggle: toggleDesignMode } = useDesignMode();

  const actions = useMemo<Action[]>(() => {
    const out: Action[] = [
      {
        value: "new event",
        label: "New event",
        hint: "c",
        icon: <CalendarPlus />,
        run: onQuickCreate,
      },
      {
        value: "today",
        label: "Go to today",
        icon: <CalendarDays />,
        run: onToday,
      },
    ];
    days.forEach((d, i) => {
      out.push({
        value: `jump ${namesLong[i]} ${d.getDate()}`,
        label: `Jump to ${namesLong[i] ?? ""} ${d.getDate()}`,
        icon: <CalendarDays />,
        run: () => onJumpToDay(d),
      });
    });
    (
      [
        ["day", "Day view"],
        [3, "3-day view"],
        ["week", "Week view"],
      ] as [ChronoView, string][]
    ).forEach(([key, label]) => {
      if (key !== viewSetting)
        out.push({
          value: `view ${label}`,
          label,
          icon: key === "week" ? <Columns3 /> : <Square />,
          run: () => onSwitchView(key),
        });
    });
    for (const t of THEMES) {
      out.push({
        value: `theme ${t.name}`,
        label: `Theme: ${t.name}`,
        icon: <Palette />,
        run: () => setTheme(t.id),
      });
    }
    out.push(
      {
        value: "design mode",
        label: "Toggle design mode",
        hint: "⌥D",
        icon: <PenTool />,
        run: toggleDesignMode,
      },
      {
        value: "reset sample events",
        label: "Reset sample events",
        icon: <RotateCcw />,
        run: onReset,
      },
      {
        value: "shortcuts help",
        label: "Keyboard shortcuts",
        hint: "?",
        icon: <Keyboard />,
        run: onShortcuts,
      },
    );
    return out;
  }, [
    days,
    namesLong,
    viewSetting,
    onQuickCreate,
    onToday,
    onJumpToDay,
    onSwitchView,
    toggleDesignMode,
    onReset,
    onShortcuts,
  ]);

  const pick = (a: Action) => {
    onOpenChange(false);
    a.run();
  };

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandDialogPopup>
        <Command items={actions}>
          <CommandInput placeholder="Type a command…" />
          <CommandList className="max-h-80">
            <CommandEmpty>Nothing matches.</CommandEmpty>
            <CommandCollection>
              {(a: Action) => (
                <CommandItem
                  key={a.value}
                  value={a.value}
                  onClick={() => pick(a)}
                >
                  <span className="mr-2 text-muted-foreground [&_svg]:size-4">
                    {a.icon}
                  </span>
                  <span className="flex-1 truncate">{a.label}</span>
                  {a.hint ? (
                    <Kbd className="ml-2 text-muted-foreground">{a.hint}</Kbd>
                  ) : null}
                </CommandItem>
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
      </CommandDialogPopup>
    </CommandDialog>
  );
}
