/** View + anchor date (controlled or not), responsive collapse, navigation, range and the "where am I" announcement. */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { addDays, startOfLocalDay } from "../lib/instant";
import { isTimeGridView, resolveView, type KloqView, type ViewDescriptor } from "../lib/view";
import {
  formatViewTitle,
  rangeOfView,
  stepAnchor,
  todayAnchor,
  type StepDirection,
} from "../lib/navigation";
import { announceView, describeRange } from "../lib/announce";
import { capabilitiesOf } from "./view-registry";
import { useLatest } from "../lib/use-latest";
import type { Projection } from "../lib/projection";
import type { ResponsiveSetting } from "../lib/responsive";
import { useKloqSettings } from "./settings-context";
import { useResponsiveView } from "./use-responsive";
import { captureSnapshot, playRangeSlide, playViewMorph, type Snapshot } from "./view-morph";

export function viewLabel(view: KloqView): string {
  if (typeof view === "number") return `${view} day view`;
  return `${view[0].toUpperCase()}${view.slice(1)} view`;
}

export interface ViewNavigationOptions {
  viewProp?: KloqView;
  defaultView?: KloqView;
  onViewChange?: (view: KloqView) => void;
  dateProp?: Date;
  defaultDate?: Date;
  onDateChange?: (date: Date) => void;
  responsive?: ResponsiveSetting;
  weekStartsOn: number;
  rangePadding: number | { before: number; after: number };
  onRangeChange?: (start: Date, end: Date) => void;
  rootRef: RefObject<HTMLDivElement | null>;
  /** clear selection state before the view or date moves */
  onNavigate: () => void;
  /** after a view switch — selection is gone, so give focus a home */
  onViewSwitched: () => void;
  announce: (message: string) => void;
}

export interface PendingTransitions {
  morph: RefObject<Snapshot | null>;
  slide: RefObject<StepDirection | null>;
}

export function useViewNavigation({
  viewProp,
  defaultView,
  onViewChange,
  dateProp,
  defaultDate,
  onDateChange,
  responsive,
  weekStartsOn,
  rangePadding,
  onRangeChange,
  rootRef,
  onNavigate,
  onViewSwitched,
  announce,
}: ViewNavigationOptions) {
  const g = useKloqSettings();
  const latest = useLatest({ onNavigate, onViewSwitched, announce });

  // view + anchor date: controlled when the prop is present
  const viewControlled = viewProp !== undefined;
  const [viewState, setViewState] = useState<KloqView>(defaultView ?? "week");
  const viewSetting = viewControlled ? viewProp : viewState;

  // responsive collapse: `viewSetting` is the intent, `effectiveView` is what renders
  const switchViewRef = useRef<(v: KloqView) => void>(() => {});
  const responsiveView = useResponsiveView({
    hostRef: rootRef,
    view: viewSetting,
    responsive,
    onRequestView: (v) => switchViewRef.current(v),
  });
  const effectiveView = responsiveView.effective;

  const dateControlled = dateProp !== undefined;
  // the uncontrolled anchor starts on the display zone's today, not the browser's
  const [dateState, setDateState] = useState<Date>(
    () => defaultDate ?? g.displayNow(),
  );
  const anchorDate = dateControlled ? dateProp : dateState;

  const applyView = useCallback(
    (next: KloqView) => {
      if (!viewControlled) setViewState(next);
      onViewChange?.(next);
    },
    [viewControlled, onViewChange],
  );
  const applyDate = useCallback(
    (next: Date) => {
      if (!dateControlled) setDateState(next);
      onDateChange?.(next);
    },
    [dateControlled, onDateChange],
  );

  const dateKey = anchorDate.toDateString();
  const view = useMemo(
    () =>
      resolveView(effectiveView, weekStartsOn, anchorDate, {
        locale: g.locale,
        // decides which column is "today"
        timeZone: g.displayZone,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [effectiveView, weekStartsOn, dateKey, g.locale, g.displayZone],
  );

  const switchView = useCallback(
    (next: KloqView) => {
      if (next === viewSetting) return;
      pendingMorph.current = captureSnapshot(rootRef.current);
      latest.current.onNavigate();
      applyView(next);
      latest.current.onViewSwitched();
    },
    [viewSetting, applyView],
  );
  switchViewRef.current = switchView;

  /** ⌘K "Jump to day" / a month or agenda date — day view on that date. */
  const jumpToDay = useCallback(
    (d: Date) => {
      pendingMorph.current = captureSnapshot(rootRef.current);
      latest.current.onNavigate();
      applyDate(d);
      applyView("day");
    },
    [applyDate, applyView],
  );

  /** A year view's month heading — the other half of drilling in. */
  const openMonth = useCallback(
    (month: Date) => {
      pendingMorph.current = captureSnapshot(rootRef.current);
      latest.current.onNavigate();
      applyDate(new Date(month.getFullYear(), month.getMonth(), 1));
      applyView("month");
    },
    [applyDate, applyView],
  );

  // `lastStep` is state because the nav reads it during render to pick its title's slide direction
  const [lastStep, setLastStep] = useState<StepDirection | null>(null);
  const pendingSlide = useRef<StepDirection | null>(null);
  const pendingMorph = useRef<Snapshot | null>(null);

  const step = useCallback(
    (dir: StepDirection) => {
      setLastStep(dir);
      pendingSlide.current = dir;
      latest.current.onNavigate();
      applyDate(stepAnchor(effectiveView, anchorDate, dir));
    },
    [effectiveView, anchorDate, applyDate],
  );

  // one day, whatever the view — `navigationKeys: "day"`
  const stepDay = useCallback(
    (dir: StepDirection) => {
      setLastStep(dir);
      pendingSlide.current = dir;
      latest.current.onNavigate();
      applyDate(addDays(startOfLocalDay(anchorDate), dir));
    },
    [anchorDate, applyDate],
  );

  const goToday = useCallback(() => {
    const next = todayAnchor(effectiveView);
    const dir: StepDirection =
      next.getTime() < startOfLocalDay(anchorDate).getTime() ? -1 : 1;
    setLastStep(dir);
    pendingSlide.current = dir;
    applyDate(next);
  }, [effectiveView, anchorDate, applyDate]);

  const range = useMemo(() => rangeOfView(view), [view]);

  // the surface's accessible name and the live-region sentence, built once so they can't drift
  const rangeLabel = useMemo(
    () =>
      capabilitiesOf(view.kind).projects === "range"
        ? formatViewTitle(view, g.locale)
        : describeRange(view.days, (d: Date) =>
            d.toLocaleDateString(g.locale, { month: "long", day: "numeric" }),
          ),
    [view, g.locale],
  );
  const rangeCb = useRef(onRangeChange);
  // declared BEFORE the effect that reads it, so the mount fire sees the real callback
  useEffect(() => {
    rangeCb.current = onRangeChange;
  });
  const rangeKey = `${range.start.getTime()}:${range.end.getTime()}`;
  const padBefore =
    typeof rangePadding === "number" ? rangePadding : rangePadding.before;
  const padAfter =
    typeof rangePadding === "number" ? rangePadding : rangePadding.after;
  useEffect(() => {
    rangeCb.current?.(
      addDays(range.start, -padBefore),
      addDays(range.end, padAfter),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rangeKey, padBefore, padAfter]);

  // one "where am I" announcement watching the result, not the six call sites; silent on mount
  const lastWhere = useRef<string | null>(null);
  useEffect(() => {
    const key = `${effectiveView}:${rangeKey}`;
    if (lastWhere.current === null) {
      lastWhere.current = key;
      return;
    }
    if (lastWhere.current === key) return;
    lastWhere.current = key;
    latest.current.announce(announceView(viewLabel(effectiveView), rangeLabel));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveView, rangeKey]);

  return {
    viewSetting,
    effectiveView,
    responsiveView,
    anchorDate,
    view,
    isTimeGrid: isTimeGridView(view.kind),
    lastStep,
    switchView,
    jumpToDay,
    openMonth,
    step,
    stepDay,
    goToday,
    applyView,
    applyDate,
    range,
    rangeLabel,
    pending: { morph: pendingMorph, slide: pendingSlide } as PendingTransitions,
  };
}

/** Play a queued view morph or range slide once the render that lands it has committed. */
export function useViewTransitions({
  rootRef,
  surfaceRef,
  pending,
  view,
  projected,
}: {
  rootRef: RefObject<HTMLElement | null>;
  surfaceRef: RefObject<HTMLElement | null>;
  pending: PendingTransitions;
  view: ViewDescriptor;
  projected: Projection;
}) {
  useLayoutEffect(() => {
    if (pending.morph.current) {
      const snap = pending.morph.current;
      pending.morph.current = null;
      pending.slide.current = null;
      playViewMorph(rootRef.current, snap);
      return;
    }
    const dir = pending.slide.current;
    pending.slide.current = null;
    if (dir) playRangeSlide(surfaceRef.current, dir);
    // `projected` so a commit morph plays on the render that lands it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, projected]);

}
