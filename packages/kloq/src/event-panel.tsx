"use client";

/** `@kloq/kloq/event-panel` — the event editor, as a plugin for `<Kloq plugins>`, and the fields it is built from. */

import { EventPanel } from "./calendar/event-panel";
import type { KloqPlugin } from "./calendar/plugin";

export { EventPanel };
/* recurrence builder UI */
export { RRuleBuilder, type RRuleBuilderProps } from "./calendar/rrule-builder";
export { ReminderField, type ReminderFieldProps } from "./calendar/reminder-field";
/* the panel's calendar picker, standalone */
export {
  CalendarField,
  type CalendarFieldProps,
} from "./calendar/calendar-field";

export const eventPanel: KloqPlugin = {
  name: "event-panel",
  slots: { EventPanel },
};
