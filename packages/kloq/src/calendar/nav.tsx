"use client";

/**
 * nav — the range control: ‹ › Today, the range title, and the view switcher.
 *
 * All of the date arithmetic lives in `lib/navigation`; this file is the
 * surface. It holds no state — the anchor date belongs to `calendar-app`,
 * which may itself be handing it straight through from a controlled prop.
 *
 * Craft notes
 *  - **The chevrons lean.** A press nudges the chevron a couple of px in the
 *    direction of travel and springs back, so the control confirms *which
 *    way* you went before the grid has finished re-rendering. Reduced motion
 *    gets the state change with no nudge.
 *  - **The title slides the way you moved.** Direction is carried in a ref
 *    rather than state: it's an animation input, not a render input, and
 *    storing it in state would re-render the whole toolbar to say nothing.
 *  - **Every control has a real name.** `Previous week` / `Next month` rather
 *    than a bare chevron — how far a step goes is the whole question, and it
 *    changes with the view.
 */

import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import type { KloqView, ViewDescriptor } from "../lib/calendar-types";
import {
  displayKey,
  resolveKeymap,
  type KeyActionId,
  type Keymap,
} from "../lib/keymap";
import { formatViewTitle, stepLabel, type StepDirection } from "../lib/navigation";
import { isNarrowSafe } from "../lib/responsive";
import { MonthYearPicker } from "./month-year-picker";
import { cn } from "../lib/utils";
import { Button } from "../ui/button";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "../ui/menu";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { Kbd } from "../ui/kbd";

/**
 * The switcher's presets. Any `number` 2–14 is still a valid `view` prop.
 *
 * `action` names the keymap entry the hint resolves from — the hints used to
 * be hard-coded strings, which made the menu LIE the moment a user remapped
 * a view key (and made "3" a hint for a binding that never existed).
 */
export const VIEW_OPTIONS: {
  key: KloqView;
  label: string;
  action: KeyActionId;
}[] = [
  { key: "day", label: "Day", action: "view-day" },
  { key: 3, label: "3 days", action: "view-3days" },
  { key: "week", label: "Week", action: "view-week" },
  { key: "month", label: "Month", action: "view-month" },
  { key: "year", label: "Year", action: "view-year" },
  { key: "agenda", label: "Schedule", action: "view-agenda" },
];

const reducedMotion = () =>
  typeof matchMedia === "function" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;

export interface CalendarNavProps {
  /** the EFFECTIVE view descriptor — what is on screen, not what was asked for */
  view: ViewDescriptor;
  /**
   * The EFFECTIVE view setting.
   *
   * When a narrow box has forced the calendar into a day view
   * (`lib/responsive.ts`), this is `"day"` — not the consumer's `"week"`. The
   * switcher highlights what you are looking at, and `stepLabel` says
   * "Previous day", because a `›` that steps by a week while showing a day is
   * the exact bug the effective/intent split exists to prevent.
   */
  viewSetting: KloqView;
  /**
   * The view is being forced narrow. Multi-column presets are shown disabled
   * rather than hidden: a control that vanishes as you resize is disorienting,
   * and a disabled one with a reason attached explains *why* Week is not
   * available — which "clicking Week does nothing visible" never would.
   */
  collapsed?: boolean;
  /** step the range by one of the current view's units */
  onStep: (dir: StepDirection) => void;
  /** jump the range back onto today */
  onToday: () => void;
  onSwitchView: (view: KloqView) => void;
  /** true when today is already inside the visible range */
  atToday: boolean;
  /** the anchor date, for the title's month/year picker */
  date: Date;
  /** move the anchor without changing the view */
  onGoToDate: (date: Date) => void;
  /** the direction of the last step, for the title's slide */
  lastStep?: StepDirection | null;
  /** keymap overrides — the switcher hints and Today tooltip resolve here */
  keymap?: Keymap;
  className?: string;
}

export function CalendarNav({
  view,
  viewSetting,
  onStep,
  onToday,
  onSwitchView,
  atToday,
  date,
  onGoToDate,
  lastStep,
  collapsed = false,
  keymap,
  className,
}: CalendarNavProps) {
  const resolvedKeys = resolveKeymap(keymap);
  const todayKey = resolvedKeys.byAction["today"];
  const title = formatViewTitle(view);
  const titleRef = useRef<HTMLSpanElement>(null);
  const lastTitle = useRef(title);

  // Slide the title the way the range moved. Keyed on the title's own text so
  // a re-render that doesn't change what it says doesn't re-animate.
  useLayoutEffect(() => {
    const node = titleRef.current;
    if (!node) return;
    if (lastTitle.current === title) return;
    lastTitle.current = title;
    if (reducedMotion() || !lastStep) return;
    const dx = lastStep * 8;
    node.animate(
      [
        { transform: `translateX(${dx}px)`, opacity: 0 },
        { transform: "none", opacity: 1 },
      ],
      { duration: 200, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
    );
  }, [title, lastStep]);

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div className="flex items-center">
        <StepButton dir={-1} view={viewSetting} onStep={onStep} />
        <StepButton dir={1} view={viewSetting} onStep={onStep} />
      </div>

      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              size="xs"
              className="text-muted-foreground"
              onClick={onToday}
              // Not disabled when already on today: it's still the way back
              // from a scrolled-off grid, and a control that vanishes from the
              // tab order as you navigate is worse than a no-op press.
              data-active={atToday || undefined}
            >
              Today
            </Button>
          }
        />
        <TooltipPopup>
          <span className="flex items-center gap-1.5">
            Jump to today{" "}
            {todayKey ? <Kbd>{displayKey(todayKey)}</Kbd> : null}
          </span>
        </TooltipPopup>
      </Tooltip>

      {/* the title is a control: it announces the range AND jumps to one */}
      <span
        ref={titleRef}
        className="min-w-40"
        suppressHydrationWarning
        aria-live="polite"
      >
        <MonthYearPicker date={date} label={title} onPick={onGoToDate} />
      </span>

      {/* One dropdown, not six buttons. `aria-label` stays "Calendar view" so
          the accessible name is stable while the visible label tracks the
          effective view. Radio items give the checked state real semantics. */}
      <Menu>
        <MenuTrigger
          aria-label="Calendar view"
          render={
            <Button
              variant="ghost"
              size="xs"
              className="h-6 gap-1 rounded-md border px-2 text-xs text-muted-foreground"
            />
          }
        >
          {typeof viewSetting === "number"
            ? `${viewSetting} days`
            : VIEW_OPTIONS.find((o) => o.key === viewSetting)?.label ?? "Week"}
          <ChevronDown aria-hidden className="size-3.5!" />
        </MenuTrigger>
        <MenuPopup align="end">
          <MenuRadioGroup
            value={typeof viewSetting === "number" ? 3 : viewSetting}
            onValueChange={(value) => onSwitchView(value as KloqView)}
          >
            {VIEW_OPTIONS.map((opt) => {
              /* A forced-narrow calendar cannot show seven columns; saying so
                 beats accepting the press and silently rendering a day.

                 Asked as "is this view narrow-safe" rather than "is it
                 multi-column": `isNarrowSafe` is the predicate
                 `effectiveView` itself collapses on, so the disabled state
                 and the collapse can't disagree. */
              const unavailable = collapsed && !isNarrowSafe(opt.key);
              // the LIVE binding — an unbound view simply shows no key
              const hint = resolvedKeys.byAction[opt.action];
              return (
                <MenuRadioItem
                  key={String(opt.key)}
                  value={opt.key}
                  disabled={unavailable}
                >
                  <span className="flex-1 pe-3">
                    {typeof viewSetting === "number" && typeof opt.key === "number"
                      ? `${viewSetting} days`
                      : opt.label}
                  </span>
                  {unavailable ? (
                    <span className="text-xs text-muted-foreground">
                      too narrow
                    </span>
                  ) : hint ? (
                    <Kbd>{displayKey(hint)}</Kbd>
                  ) : null}
                </MenuRadioItem>
              );
            })}
          </MenuRadioGroup>
        </MenuPopup>
      </Menu>
    </div>
  );
}

function StepButton({
  dir,
  view,
  onStep,
}: {
  dir: StepDirection;
  view: KloqView;
  onStep: (dir: StepDirection) => void;
}) {
  const label = stepLabel(view, dir);
  const Icon = dir < 0 ? ChevronLeft : ChevronRight;

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={label}
            className="text-muted-foreground"
            onClick={(e) => {
              const icon = (e.currentTarget as HTMLElement).querySelector("svg");
              if (icon && !reducedMotion())
                icon.animate(
                  [
                    { transform: "none" },
                    { transform: `translateX(${dir * 3}px)` },
                    { transform: "none" },
                  ],
                  { duration: 220, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
                );
              onStep(dir);
            }}
          >
            <Icon />
          </Button>
        }
      />
      <TooltipPopup>
        <span className="flex items-center gap-1.5">
          {label} <Kbd>{dir < 0 ? "←" : "→"}</Kbd>
        </span>
      </TooltipPopup>
    </Tooltip>
  );
}
