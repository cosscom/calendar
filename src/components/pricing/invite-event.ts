import { useSyncExternalStore } from "react";
import type { CalEvent } from "kloq";
import { localInstant } from "@/lib/local-instant";

export const ME = "you@yourteam.dev";
export const INVITE_ID = "kloq-source";
export const INVITE_TITLE = "kloq Source — your copy lands";
export const INVITE_PLACE = "components/kloq/";
export const INVITE_TIME = "4:04 PM – 4:34 PM";

export type Rsvp = "pending" | "accepted" | "tentative" | "declined";

let clientNow: Date | null = null;
const noop = () => () => {};
/** The visitor's clock, read once on the client; null while rendering on the server. */
export const useNow = () =>
  useSyncExternalStore(
    noop,
    () => (clientNow ??= new Date()),
    () => null,
  );

/** Around here it's always 4:04. Read-only: the calendar shows the invite, the page answers it. */
export function inviteEvent(now: Date, { rsvp, description }: { rsvp?: Exclude<Rsvp, "pending">; description: string }): CalEvent {
  const start = new Date(now);
  start.setHours(16, 4, 0, 0);
  const end = new Date(start);
  end.setMinutes(34);
  return {
    id: INVITE_ID,
    title: INVITE_TITLE,
    color: "emerald",
    start: localInstant(start),
    end: localInstant(end),
    location: INVITE_PLACE,
    description,
    readOnly: true,
    attendees: [
      { email: "hello@kloq.dev", name: "kloq", status: "accepted" },
      rsvp ? { email: ME, name: "You", status: rsvp } : { email: ME, name: "You" },
    ],
  };
}
