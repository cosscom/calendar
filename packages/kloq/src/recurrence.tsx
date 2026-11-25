"use client";

/**
 * `@kloq/kloq/recurrence` — the "this event / this and following / all events"
 * chooser, as a plugin for `<Kloq plugins>`. Without it, editing or deleting
 * one occurrence of a series never asks.
 */

import type { KloqPlugin } from "./calendar/plugin";
import { RecurrenceScopeProvider } from "./calendar/use-recurrence-scope";

export {
  RecurrenceScopeDialog,
  type RecurrenceScopeDialogProps,
} from "./calendar/recurrence-scope-dialog";

export const recurrenceScope: KloqPlugin = {
  name: "recurrence",
  Provider: ({ children }) => <RecurrenceScopeProvider>{children}</RecurrenceScopeProvider>,
};
