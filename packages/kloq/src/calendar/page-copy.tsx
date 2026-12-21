import { useRef } from "react";
import type { ViewDescriptor } from "../lib/view";
import type { Projection } from "../lib/projection";
import { isoWeek } from "../lib/navigation";
import { cn } from "../lib/utils";
import { AllDayLane, AllDayLaneFrame } from "./all-day-lane";
import { GutterZoneLabels } from "./gutter-zone-labels";
import { useKloqSettings } from "./settings-context";
import { ZONE_CAPTION } from "./multi-tz-gutter";
import { useSlots } from "./slots";
import { GutterDateProvider, gutterDateFor } from "./time-gutter";
import type { WorkingHours } from "./time-shade";
import { WeekGrid, WeekGridFrame } from "./week-grid";

/** The row of day names over a time grid, with the gutter corner (week number, zone labels). */
export function DayHeaderRow({
  view,
  showWeekNumbers,
  gutterDate,
  onTimeZonesClick,
}: {
  view: Pick<ViewDescriptor, "days" | "dayCount" | "todayIndex" | "namesShort">;
  showWeekNumbers: boolean;
  gutterDate: Date | undefined;
  onTimeZonesClick?: () => void;
}) {
  const C = useSlots();
  const g = useKloqSettings();
  return (
    <div
      data-pager-strip
      className="relative grid shrink-0 border-b pe-(--kloq-scrollbar-width) ps-(--kloq-gutter-width)"
      style={{ gridTemplateColumns: `repeat(${view.dayCount}, minmax(0, 1fr))` }}
    >
      {/* gutter corner: the ISO week of the first visible day, and the sticky zone labels */}
      <div data-pager-gutter className="absolute inset-y-0 start-0 flex w-(--kloq-gutter-width) flex-col items-stretch justify-center gap-0.5">
        {showWeekNumbers && view.days.length > 0 ? (
          <abbr
            title={g.t("app_week_title", { week: isoWeek(view.days[0]) })}
            className={cn(ZONE_CAPTION, "self-center no-underline")}
          >
            {g.t("app_week_short", { week: isoWeek(view.days[0]) })}
          </abbr>
        ) : null}
        <GutterZoneLabels day={gutterDate} onPress={onTimeZonesClick} />
      </div>
      {view.days.map((d, i) => (
        <C.DayHeader
          key={d.toDateString()}
          date={d}
          index={i}
          isToday={i === view.todayIndex}
          nameShort={view.namesShort[i]}
        />
      ))}
    </div>
  );
}

const NO_NODES = () => {};
const NOTHING = () => {};

/**
 * A still copy of a day or week page for the pager (see TimeGridPager): the same
 * header, all-day lane and grid as the live page, laid out from the same projection,
 * but nothing on it responds. Its grid scrolls only when the pager copies the live
 * page's scroll into it (`data-pager-scroll`).
 */
export function PageCopy({
  view,
  projection,
  showWeekNumbers,
  allDayLane = true,
  workingHours,
  cramped,
}: {
  view: ViewDescriptor;
  projection: Projection;
  showWeekNumbers: boolean;
  /** the live page's `allDayLane`: a copy without the lane is as tall as a page without one */
  allDayLane?: boolean;
  workingHours: WorkingHours | false;
  cramped: boolean;
}) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const draftRef = useRef<HTMLDivElement>(null);
  const laneRef = useRef<HTMLDivElement>(null);
  const laneDraftRef = useRef<HTMLDivElement>(null);
  const gutterDate = gutterDateFor(view.days, view.todayIndex);
  return (
    <GutterDateProvider value={gutterDate}>
      <DayHeaderRow view={view} showWeekNumbers={showWeekNumbers} gutterDate={gutterDate} />
      {allDayLane ? (
      <AllDayLane
        events={projection.allDay}
        dayCount={view.dayCount}
        dayNamesShort={view.namesShort}
        laneRef={laneRef}
        laneDraftRef={laneDraftRef}
        selectedId={null}
        registerNode={NO_NODES}
        onLanePointerDown={NOTHING}
        onEventPointerDown={NOTHING}
        days={view.days}
        cramped={cramped}
      />
      ) : null}
      <div data-pager-scroll className="min-h-0 flex-1 overflow-hidden pe-(--kloq-scrollbar-width)">
        <WeekGrid
          events={projection.timed}
          dayCount={view.dayCount}
          dayNamesShort={view.namesShort}
          todayIndex={view.todayIndex}
          canvasRef={canvasRef}
          draftRef={draftRef}
          registerNode={NO_NODES}
          onCanvasPointerDown={NOTHING}
          onEventPointerDown={NOTHING}
          selectedId={null}
          workingHours={workingHours}
          days={view.days}
          cramped={cramped}
        />
      </div>
    </GutterDateProvider>
  );
}

/** A page further out than the copies: its day headers over an empty grid, cheap enough to draw several. */
export function PagePlaceholder({
  view,
  showWeekNumbers,
  allDayLane = true,
}: {
  view: ViewDescriptor;
  showWeekNumbers: boolean;
  allDayLane?: boolean;
}) {
  const gutterDate = gutterDateFor(view.days, view.todayIndex);
  return (
    <GutterDateProvider value={gutterDate}>
      <DayHeaderRow view={view} showWeekNumbers={showWeekNumbers} gutterDate={gutterDate} />
      {allDayLane ? <AllDayLaneFrame /> : null}
      <div data-pager-scroll className="min-h-0 flex-1 overflow-hidden pe-(--kloq-scrollbar-width)">
        <WeekGridFrame dayCount={view.dayCount} />
      </div>
    </GutterDateProvider>
  );
}
