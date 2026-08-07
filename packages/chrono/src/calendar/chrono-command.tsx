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
  MonitorSmartphone,
  Moon,
  Palette,
  PenTool,
  RotateCcw,
  Square,
  Sun,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useDesignMode } from "../design-mode";
import { resolveScheme, setScheme, setTheme, THEMES } from "../lib/themes";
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

  // Re-read on every open rather than at mount: the scheme can change from the
  // design-mode picker or the OS while the menu is closed. Defaulting to light
  // keeps the server render and the first client render identical.
  const [isDark, setIsDark] = useState(false);
  useEffect(() => {
    if (open) setIsDark(resolveScheme() === "dark");
  }, [open]);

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
    // scheme — the resolved value decides which way the toggle reads, so the
    // item says what it will *do*, never just "toggle"
    out.push(
      {
        value: `appearance ${isDark ? "light" : "dark"} mode theme`,
        label: `Switch to ${isDark ? "light" : "dark"} mode`,
        icon: isDark ? <Sun /> : <Moon />,
        run: () => setScheme(isDark ? "light" : "dark"),
      },
      {
        value: "appearance system mode follow os",
        label: "Match system appearance",
        icon: <MonitorSmartphone />,
        run: () => setScheme("system"),
      },
    );
    for (const t of THEMES) {
      out.push({
        // searchable by upstream name too — "mocha" should find Catppuccin
        value: `theme ${t.name} ${t.credit ?? ""} ${t.family}`,
        label: `Theme: ${t.name}`,
        hint: t.family === "editor" ? "editor" : undefined,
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
    isDark,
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
