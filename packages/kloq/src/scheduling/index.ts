/**
 * `kloq/scheduling` — scheduling links and the availability engine behind
 * them.
 *
 * Its own entry point rather than part of the root export for one reason: a
 * booking page needs `freeSlots` and `decodeSchedulingLink` and nothing else.
 * Making it a subpath means that page pulls in the pure layer without the
 * calendar, the drag engine, or React at all if it only imports the libs —
 * the same split `kloq/themes` and `kloq/design-mode` already use.
 *
 * The rule the whole module exists to enforce: **the component computes
 * availability, the host owns the URL and the booking.** See
 * `CreateSchedulingLink`.
 */

/* the pure availability engine — free/busy arithmetic, no React */
export {
  busyIntervals,
  dayKey,
  describeWeeklyHours,
  formatDuration,
  freeSlots,
  groupSlotsByDay,
  mergeIntervals,
  nextAvailableSlot,
  normalizeWeeklyHours,
  resolveRules,
  weeklyHoursFrom,
  weeklyMinutes,
  workingWindows,
  zonedDays,
  DAY_MINUTES,
  DEFAULT_SLOT_INTERVAL,
  DEFAULT_WEEKLY_HOURS,
  WEEKDAYS,
  type AvailabilityRules,
  type DescribeHoursOptions,
  type FreeSlotsOptions,
  type ResolvedRules,
  type Slot,
  type SlotDay,
  type TimeWindow,
  type Weekday,
  type WeeklyHours,
  type ZonedDay,
} from "../lib/availability";

/* the link model — config, serialisation, description, and the seam */
export {
  createSchedulingLink,
  dateOnlyToInstant,
  decodeSchedulingLink,
  decodeWeeklyHours,
  describeSchedulingLink,
  encodeSchedulingLink,
  encodeWeeklyHours,
  instantToDateOnly,
  isDateOnlyString,
  linkTimeZone,
  newSchedulingLinkId,
  nextDay,
  parseSchedulingLinkUrl,
  previousDay,
  schedulingLinkUrl,
  schedulingProblem,
  schedulingRange,
  schedulingRules,
  schedulingSlots,
  BUFFER_PRESETS,
  DEFAULT_SCHEDULING_LINK,
  DURATION_PRESETS,
  NOTICE_PRESETS,
  type CreateSchedulingLink,
  type DateOnly,
  type SchedulingDescribeOptions,
  type SchedulingKind,
  type SchedulingLink,
  type SchedulingLinkInput,
  type SchedulingRange,
  type SchedulingSlotsOptions,
  type SchedulingWindow,
} from "../lib/scheduling";

/* the UI: config on the left, real computed availability on the right */
export {
  SchedulingPanel,
  SchedulingLinkDialog,
  type SchedulingPanelProps,
  type SchedulingLinkDialogProps,
} from "./scheduling-panel";
