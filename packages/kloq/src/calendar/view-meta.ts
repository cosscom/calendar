import {
  Calendar,
  CalendarDays,
  CalendarRange,
  Columns3,
  List,
  Square,
  type LucideIcon,
} from "lucide-react";
import { EN_T, type KloqTranslate } from "../lib/i18n";
import type { KeyActionId } from "../lib/keymap";

type ListedView = "day" | 3 | "week" | "month" | "year" | "agenda";

/** A listed view's name in the calendar's language; `VIEW_META[n].label` is the English. */
export const viewLabel = (key: ListedView, t: KloqTranslate = EN_T): string =>
  t(`view_label_${key}`);

/** How ⌘K names a listed view, in the calendar's language. */
export const viewCommandLabel = (key: ListedView, t: KloqTranslate = EN_T): string =>
  t(`view_command_${key}`);

/** One label, key action and icon per view, for every place that lists views. */
export const VIEW_META: readonly {
  key: ListedView;
  /** English; print `viewLabel(key, t)` */
  label: string;
  /** how the ⌘K menu names it, in English; print `viewCommandLabel(key, t)` */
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
