"use client";

/**
 * The scheduling-link demo — the seam, proved end to end, in consumer-land.
 *
 * Three things happen here and all three are the host's job, not the
 * package's:
 *
 *  1. **Availability comes from the real calendar.** This component lives
 *     inside `<Kloq>` and reads the live store through `useKloqStore`, so the
 *     slots the panel offers are computed against whatever is on the grid
 *     right now. Drag a meeting over Tuesday morning and Tuesday's slots
 *     disappear while the dialog is open.
 *  2. **`onCreateSchedulingLink` is one line.** There is no server: the whole
 *     configuration round-trips through the query string, so
 *     `schedulingLinkUrl` *is* a working stateless booking URL. A host with a
 *     real backend swaps this for a POST and returns whatever URL it minted.
 *  3. **Booking a slot is a store write.** Clicking a time adds an event —
 *     which is exactly what a real booking flow would do on the other side of
 *     a webhook, and it makes the round trip visible: the slot you just took
 *     is gone from the list the moment you take it.
 */

import * as React from "react";
import { newEventId, useKloqStore, type CalEvent } from "kloq";
import {
  createSchedulingLink,
  describeSchedulingLink,
  schedulingLinkUrl,
  type SchedulingLink,
  type Slot,
} from "kloq/scheduling";
import { SchedulingLinkDialog } from "kloq/scheduling";
import { registerCommands } from "kloq";
import { toastManager } from "@/components/ui/toast";

/** The events currently in the store, live. */
function useLiveEvents(): CalEvent[] {
  const store = useKloqStore();
  return React.useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot,
  );
}

export function SchedulingDemo(): React.ReactElement {
  const store = useKloqStore();
  const events = useLiveEvents();
  const [open, setOpen] = React.useState(false);
  const [link, setLink] = React.useState<SchedulingLink>(() =>
    createSchedulingLink({
      id: "sean-30",
      title: "30 min with Sean",
      minimumNotice: 60,
      bufferAfter: 10,
    }),
  );

  /* "if it's an action, it's in ⌘K" — including this one. */
  React.useEffect(
    () =>
      registerCommands({
        id: "demo:scheduling",
        label: "Create scheduling link…",
        keywords: "book booking availability slots cal.com meeting",
        group: "Demo",
        run: () => setOpen(true),
      }),
    [],
  );

  /**
   * The seam. No backend, no database — the link *is* its query string, so a
   * booking page can render real availability from the URL alone.
   */
  const onCreateSchedulingLink = React.useCallback((l: SchedulingLink) => {
    const origin =
      typeof window === "undefined" ? "https://kloq.dev" : window.location.origin;
    const url = schedulingLinkUrl(`${origin}/book`, l);
    toastManager.add({
      title: "Link created",
      description: describeSchedulingLink(l),
    });
    return url;
  }, []);

  /** Booking a slot writes a real event, the way a webhook would. */
  const onSelectSlot = React.useCallback(
    (slot: Slot, l: SchedulingLink) => {
      store.add({
        id: newEventId(),
        title: l.title,
        color: "violet",
        start: new Date(slot.start).toISOString(),
        end: new Date(slot.end).toISOString(),
        calendarId: l.calendarId,
        location: l.location,
      });
      toastManager.add({
        title: "Booked",
        description: `${l.title} — ${new Date(slot.start).toLocaleString()}`,
      });
    },
    [store],
  );

  return (
    <SchedulingLinkDialog
      open={open}
      onOpenChange={setOpen}
      link={link}
      onLinkChange={setLink}
      events={events}
      onCreateSchedulingLink={onCreateSchedulingLink}
      onSelectSlot={onSelectSlot}
    />
  );
}
