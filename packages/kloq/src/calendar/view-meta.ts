import {
  Calendar,
  CalendarDays,
  CalendarRange,
  Columns3,
  List,
  Square,
  type LucideIcon,
} from "lucide-react";
import type { KloqView } from "../lib/calendar-types";
import type { KeyActionId } from "../lib/keymap";

/** One label, key action and icon per view, for every place that lists views. */
export const VIEW_META: readonly {
  key: KloqView;
  label: string;
  /** how the ⌘K menu names it */
  command: string;
  action: KeyActionId;
  icon: LucideIcon;
}[] = [
  { key: "day", label: "Day", command: "Day view", action: "view-day", icon: Square },
  { key: 3, label: "3 days", command: "3-day view", action: "view-3days", icon: Columns3 },
  { key: "week", label: "Week", command: "Week view", action: "view-week", icon: CalendarRange },
  { key: "month", label: "Month", command: "Month view", action: "view-month", icon: CalendarDays },
  { key: "year", label: "Year", command: "Year view", action: "view-year", icon: Calendar },
  { key: "agenda", label: "Schedule", command: "Schedule view", action: "view-agenda", icon: List },
];
