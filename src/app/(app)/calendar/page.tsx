import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { getSession } from "@/server/identity";
import { scheduling } from "@/server/scheduling";
import { asUserId } from "@/server/shared";
import { sync } from "@/server/sync";

import { googleSignInEnabled } from "../../(auth)/google-enabled";

import { CalendarClient } from "./calendar-client";
import { toCalEvent } from "./mapping";

export const metadata: Metadata = { title: "Calendar — kloq" };

/**
 * How much of the calendar the page ships with: six weeks either side of
 * today, which covers a month view and its neighbours in both directions
 * without a round-trip. The client widens this itself as the user navigates
 * (`onRangeChange`).
 */
const WINDOW_WEEKS = 6;
const WINDOW_MS = WINDOW_WEEKS * 7 * 24 * 60 * 60 * 1000;

/**
 * The window to read, centred on now. A plain function rather than two lines in
 * the render body: reading the clock during a render is impure, and this route
 * is dynamic precisely so it is allowed to — hoisting it says that on purpose
 * instead of by accident.
 */
function initialWindow(): { start: Date; end: Date } {
  const now = Date.now();
  return { start: new Date(now - WINDOW_MS), end: new Date(now + WINDOW_MS) };
}

/**
 * The product.
 *
 * The route's whole job is: prove who is asking, make sure they own a calendar
 * to write into, read the first window, and hand it to the client island. Every
 * decision inside those verbs belongs to `@/server/scheduling` — this file
 * touches no repository and no domain rule, which is the dependency rule
 * (`app/ → application only`) as code rather than as a comment.
 *
 * The session check is here rather than in a layout on purpose. Layouts do not
 * re-render on every navigation into their subtree, so a guard in one can serve
 * a stale answer; the docs' recommendation is to check where the data is read,
 * and the actions in `actions.ts` check again for themselves because a server
 * action is a public endpoint that no page render can protect.
 */
export default async function CalendarPage() {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const userId = asUserId(session.user.id);

  // Idempotent, and cheap on the second call: a user who signed up a minute
  // ago has no calendar and no preferences row, and "create an event" must not
  // be the thing that discovers it.
  const provisioned = await scheduling.ensureUserProvisioned(userId);
  if (!provisioned.ok) throw new Error(provisioned.error.message);

  const { start, end } = initialWindow();

  const [calendars, preferences, events, connections] = await Promise.all([
    scheduling.listCalendars(userId),
    scheduling.getPreferences(userId),
    scheduling.listEventsInRange(userId, { range: { start, end } }),
    sync.listConnections(userId),
  ]);

  const connectionGroups = await Promise.all(
    connections.map(async (c) => ({
      id: c.id as string,
      label: c.accountLabel,
      calendarIds: (await sync.listConnectionCalendars(c.id)).map(
        (cc) => cc.calendarId as string,
      ),
    })),
  );

  // `ensureUserProvisioned` just succeeded, so a failure in any of these is a
  // fault rather than a case to render — let the error boundary have it.
  if (!calendars.ok) throw new Error(calendars.error.message);
  if (!preferences.ok) throw new Error(preferences.error.message);
  if (!events.ok) throw new Error(events.error.message);

  // First run goes through onboarding once; completion is a preferences row,
  // so it follows the account rather than the browser.
  if (!preferences.value.onboardedAt) redirect("/welcome");

  return (
    <CalendarClient
      accountLabel={session.user.email}
      calendars={calendars.value.map((c) => ({
        id: c.id,
        name: c.name,
        color: c.color,
      }))}
      defaultCalendarId={
        preferences.value.defaultCalendarId ?? provisioned.value.calendar.id
      }
      initialEvents={events.value.map(toCalEvent)}
      initialWindow={{ start: start.toISOString(), end: end.toISOString() }}
      connections={connectionGroups}
      googleEnabled={googleSignInEnabled()}
    />
  );
}
