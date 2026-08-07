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

import { RotateCcw } from "lucide-react";
import { createContext, useContext, type ReactNode } from "react";
import type { KloqView, ViewDescriptor } from "../lib/calendar-types";
import type { StepDirection } from "../lib/navigation";
import { cn } from "../lib/utils";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { CalendarNav } from "./nav";

/** Everything the chrome parts — and a host's own bar — need. */
export interface KloqChrome {
  /** the resolved view: columns, dates, today's index */
  view: ViewDescriptor;
  /** the view SETTING (`"week"`, `3`, `"month"`…), not the resolved shape */
  viewSetting: KloqView;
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
        "flex shrink-0 items-center justify-between gap-4 border-b px-4 py-2.5",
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
    />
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
