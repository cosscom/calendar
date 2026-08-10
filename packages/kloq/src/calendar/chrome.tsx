"use client";

/**
 * Chrome — the app bar, as opt-in composable parts.
 *
 * `<Kloq>` used to render its own `<header>`: a wordmark, the nav, a Reset
 * button, at `h-dvh`. That made it an app, not a component — you could not
 * drop it into a page that already had a header, and the wordmark said
 * "Kloq" inside somebody else's product.
 *
 * Now `<Kloq>` renders NO chrome and fills its container, and these parts are
 * rendered as its children:
 *
 * ```tsx
 * <div className="h-dvh">
 *   <Kloq>
 *     <Kloq.Toolbar>
 *       <h1>My calendar</h1>
 *       <div className="flex items-center gap-2">
 *         <Kloq.Nav />
 *         <Kloq.Reset />
 *       </div>
 *     </Kloq.Toolbar>
 *   </Kloq>
 * </div>
 * ```
 *
 * ## Why children rather than siblings
 *
 * The parts read `useKloq()` — the same view, anchor date and store the grid
 * is using — so they have to be inside the provider. Rendering them as
 * children of `<Kloq>` (in a chrome slot above the surface) rather than
 * beside it buys three things that a sibling layout would have to re-solve:
 *
 *  - the keyboard layer's ownership test (`lib/keyboard-scope`) sees a click
 *    on Today as landing inside the calendar, so `t`/`←`/`→` keep working
 *  - design mode's scope, and its hover-inspect, cover the toolbar
 *  - a host never has to prop-drill `view`/`onViewChange` to reproduce the
 *    built-in bar
 *
 * A host that genuinely wants the bar somewhere else on the page can still
 * build one from the public `view`/`onViewChange`/`date`/`onDateChange`
 * props — that's what they're for.
 */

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

/** Everything the chrome parts — and a host's own bar — need. */
export interface KloqChrome {
  /**
   * The resolved EFFECTIVE view: columns, dates, today's index.
   *
   * "Effective" because a narrow box forces the day view
   * (`lib/responsive.ts`). Everything that reads the current view for
   * navigation — stepping, the range title, the switcher's active state —
   * reads this one, or `›` steps by a week while showing a day.
   */
  view: ViewDescriptor;
  /** the effective view SETTING (`"week"`, `3`, `"month"`…), not the shape */
  viewSetting: KloqView;
  /**
   * What the consumer asked for, when it differs from `viewSetting` because
   * the box is too narrow to honour it. `undefined` when the two agree.
   */
  intentView?: KloqView;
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
  /** restore the sample events */
  reset: () => void;
  /** open the ⌘K menu */
  openCommand: () => void;
  /** open the `?` shortcuts overlay */
  openShortcuts: () => void;
  /**
   * The host's keymap overrides, so chrome that ADVERTISES a key (the view
   * switcher's hints, the Today tooltip) shows the real binding rather than
   * a default the user may have moved.
   */
  keymap?: Keymap;
}

const ChromeContext = createContext<KloqChrome | null>(null);

export const ChromeProvider = ChromeContext.Provider;

/**
 * The calendar's live view state and navigation actions.
 *
 * Only valid inside `<Kloq>` — outside it there is no calendar to describe,
 * and returning a plausible-looking default would hide the mistake until a
 * button silently did nothing.
 */
export function useKloq(): KloqChrome {
  const chrome = useContext(ChromeContext);
  if (!chrome)
    throw new Error("useKloq must be used inside <Kloq> (as a child of it)");
  return chrome;
}

export interface KloqToolbarProps {
  /**
   * The bar's contents. Omit it and you get the built-in arrangement —
   * nav on the left, Reset on the right — with no wordmark: naming the
   * product is the host's business.
   */
  children?: ReactNode;
  className?: string;
}

/**
 * A bordered app-bar row above the calendar surface. Pure layout: it holds
 * no state and renders whatever you put in it.
 */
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

/** ‹ › Today, the range title, and the view switcher. */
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

/**
 * Zoom the hour scale — `−` / a percentage readout / `+`.
 *
 * The readout is a button, not a label: it is the reset, and `⇧⌘0` is the
 * shortcut it advertises. Putting reset behind the number rather than a
 * fourth icon keeps the control three-wide, and "click the current value to
 * go back to the default" is the same idiom a zoom control has everywhere
 * else. It renders `100%` in the default state rather than hiding, so the
 * target never moves and the group never reflows as you step.
 *
 * State lives in the module store (`lib/density.ts`), so this button, ⌘K and
 * the keyboard layer all drive one thing and it persists like the theme.
 */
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
              // never disabled at 100%: it is still the way back from a
              // half-remembered state, and a control that leaves the tab
              // order as you use it is worse than a no-op press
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

/**
 * Compact / Comfortable. A group of pressed toggles rather than a
 * `radiogroup`, for the same reason the view switcher is: `role="radiogroup"`
 * promises arrow-key roving focus, and half-implementing that is worse for a
 * screen-reader user than a labelled group of toggles that behave like
 * buttons.
 */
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

/**
 * Restore the sample events. Demo furniture, exported because it was part of
 * the old built-in bar and removing it silently would be a regression for
 * anyone who was using it.
 */
export function KloqReset({ className }: { className?: string }) {
  // `reset` goes through the store (and so through the onCommit seam and
  // persistence), exactly like the ⌘K entry — the button never touches
  // events itself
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
