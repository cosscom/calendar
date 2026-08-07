import { getSession } from "@/server/identity";
import { DemoCalendar } from "@/demo/demo-calendar";

/**
 * The landing page is still the demo — an unauthenticated, localStorage-backed
 * `<Kloq>` anyone can drag events around in without an account. The only thing
 * this route adds is the way out of it: the toolbar offers "Sign in / Get
 * started", or "Open my calendar" to someone who already has a session.
 *
 * Reading the session makes this route dynamic. That is the cost of getting the
 * label right, and it is a fair one — the alternative is a cached page telling a
 * signed-in user to sign in.
 */
export default async function Home() {
  const session = await getSession();
  return <DemoCalendar signedIn={session !== null} />;
}
