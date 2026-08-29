"use client";

/** Chrome — the app bar as composable parts; must render inside `<Kloq>`. */

import { Minus, Plus, RotateCcw } from "lucide-react";
import { createContext, useContext, type ReactNode } from "react";
import type { KloqView, ViewDescriptor } from "../lib/calendar-types";
import { DENSITIES, type KloqDensity } from "../lib/density";
import type { StepDirection } from "../lib/navigation";
import type { Keymap } from "../lib/keymap";
import { cn } from "../lib/utils";
import { Button } from "../ui/button";
import { Kbd } from "../ui/kbd";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { useDensity } from "./use-density";
import { CalendarNav } from "./nav";

export interface KloqChrome {
  /** the resolved EFFECTIVE view (a narrow box may force day view) */
  view: ViewDescriptor;
  /** the effective view SETTING (`"week"`, `3`, `"month"`…), not the shape */
  viewSetting: KloqView;
  /** true when a narrow box is overriding the consumer's view */
  collapsed?: boolean;
  /** anchor date the view is resolved around */
  date: Date;
  /** true when today is inside the visible range */
  atToday: boolean;
  /** direction of the last range step, for directional animation */
  lastStep: StepDirection | null;
  /** step the range by one of the current view's units */
  step: (dir: StepDirection) => void;
  /** move the range back onto today */
  goToday: () => void;
  /** request a view change (reports through `onViewChange`) */
  switchView: (view: KloqView) => void;
  /** move the anchor date and switch to the day view */
  jumpToDay: (date: Date) => void;
  /** move the anchor date, leaving the view alone */
  goToDate: (date: Date) => void;
  reset: () => void;
  openCommand: () => void;
  openShortcuts: () => void;
  /** keymap overrides, so advertised keys show the live binding */
  keymap?: Keymap;
}

const ChromeContext = createContext<KloqChrome | null>(null);

export const ChromeProvider = ChromeContext.Provider;

/** The calendar's live view state and navigation actions. Throws outside `<Kloq>`. */
export function useKloq(): KloqChrome {
  const chrome = useContext(ChromeContext);
  if (!chrome)
    throw new Error("useKloq must be used inside <Kloq> (as a child of it)");
  return chrome;
}

export interface KloqToolbarProps {
  /** the bar's contents; omit for the default nav-left / Reset-right layout */
  children?: ReactNode;
  className?: string;
}

/** A bordered app-bar row above the calendar surface. Pure layout. */
export function KloqToolbar({ children, className }: KloqToolbarProps) {
  return (
    <header
      className={cn(
        /* `flex-wrap` is the whole of the toolbar's responsiveness: below
           ~640px the nav and the controls stack instead of the view switcher
           being squeezed to nothing. It costs nothing at any width, changes
           no state, and — unlike collapsing the view — cannot lie about a
           controlled prop, which is why it is unconditional and the collapse
           is opt-in (see `lib/responsive.ts`). */
        "flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b px-4 py-2.5",
        className,
      )}
    >
      {children ?? (
        <>
          <KloqNav />
          <KloqReset />
        </>
      )}
    </header>
  );
}

export function KloqNav({ className }: { className?: string }) {
  const k = useKloq();
  return (
    <CalendarNav
      className={className}
      view={k.view}
      viewSetting={k.viewSetting}
      onStep={k.step}
      onToday={k.goToday}
      onSwitchView={k.switchView}
      atToday={k.atToday}
      date={k.date}
      onGoToDate={k.goToDate}
      lastStep={k.lastStep}
      collapsed={k.collapsed}
      keymap={k.keymap}
    />
  );
}

/** Zoom the hour scale — `−` / percentage readout (click to reset) / `+`. */
export function KloqZoom({ className }: { className?: string }) {
  const d = useDensity();
  return (
    <div
      className={cn("flex items-center rounded-md border p-0.5", className)}
      role="group"
      aria-label="Hour size"
    >
      <ZoomButton
        dir={-1}
        label="Zoom hours out"
        hint="⇧⌘,"
        disabled={!d.canZoomOut}
        onClick={d.zoomOut}
      />
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              size="xs"
              className="h-6 min-w-11 rounded-[5px] px-1 text-xs tabular-nums text-muted-foreground"
              // never disabled at 100%: keeps a stable tab order
              onClick={d.resetZoom}
              aria-label={`Hour size ${d.zoomLabel}. Reset to default`}
            >
              {d.zoomLabel}
            </Button>
          }
        />
        <TooltipPopup>
          <span className="flex items-center gap-1.5">
            Default hour size <Kbd>⇧⌘0</Kbd>
          </span>
        </TooltipPopup>
      </Tooltip>
      <ZoomButton
        dir={1}
        label="Zoom hours in"
        hint="⇧⌘."
        disabled={!d.canZoomIn}
        onClick={d.zoomIn}
      />
    </div>
  );
}

function ZoomButton({
  dir,
  label,
  hint,
  disabled,
  onClick,
}: {
  dir: StepDirection;
  label: string;
  hint: string;
  disabled: boolean;
  onClick: () => void;
}) {
  const Icon = dir < 0 ? Minus : Plus;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={label}
            className="size-6 rounded-[5px] text-muted-foreground"
            disabled={disabled}
            onClick={onClick}
          >
            <Icon />
          </Button>
        }
      />
      <TooltipPopup>
        <span className="flex items-center gap-1.5">
          {label} <Kbd>{hint}</Kbd>
        </span>
      </TooltipPopup>
    </Tooltip>
  );
}

const DENSITY_LABELS: Record<KloqDensity, string> = {
  compact: "Compact",
  comfortable: "Comfortable",
};

/** Compact / Comfortable. Pressed toggles, not a `radiogroup` (no arrow-key roving). */
export function KloqDensityToggle({ className }: { className?: string }) {
  const d = useDensity();
  return (
    <div
      className={cn("flex items-center rounded-md border p-0.5", className)}
      role="group"
      aria-label="Density"
    >
      {DENSITIES.map((id) => {
        const active = d.density === id;
        return (
          <Button
            key={id}
            variant="ghost"
            size="xs"
            aria-pressed={active}
            data-active={active || undefined}
            className={cn(
              "h-6 rounded-[5px] px-2 text-xs text-muted-foreground",
              "data-active:bg-accent data-active:text-foreground",
            )}
            onClick={() => d.setDensity(id)}
          >
            {DENSITY_LABELS[id]}
          </Button>
        );
      })}
    </div>
  );
}

export function KloqReset({ className }: { className?: string }) {
  const k = useKloq();
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="xs"
            className={cn("text-muted-foreground", className)}
            onClick={k.reset}
          >
            <RotateCcw />
            Reset
          </Button>
        }
      />
      <TooltipPopup>Restore sample events</TooltipPopup>
    </Tooltip>
  );
}
