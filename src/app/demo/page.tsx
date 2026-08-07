import type { Metadata } from "next";
import { getSession } from "@/server/identity";
import { DemoCalendar } from "@/demo/demo-calendar";

export const metadata: Metadata = {
  title: "kloq — live demo",
  description:
    "The full kloq calendar, unauthenticated and backed by localStorage. Drag things around; nothing leaves your browser.",
};

/**
 * The full-screen demo — an unauthenticated, localStorage-backed <Kloq>
 * anyone can drag events around in without an account. Reading the session
 * makes the route dynamic; that is the price of the toolbar offering
 * "Open my calendar" instead of "Sign in" to someone who already has one.
 */
export default async function DemoPage() {
  const session = await getSession();
  return <DemoCalendar signedIn={session !== null} />;
}
