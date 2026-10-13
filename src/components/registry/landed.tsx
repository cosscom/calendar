"use client";

import { useMemo } from "react";
import dynamic from "next/dynamic";
import { inviteEvent, useNow } from "@/components/pricing/invite-event";
import { InviteFrame } from "@/components/pricing/invite-frame";
import { useMediaQuery } from "@/hooks/use-media-query";

const InviteCalendar = dynamic(() => import("@/components/pricing/invite-calendar").then((m) => m.InviteCalendar), {
  ssr: false,
  loading: () => <InviteFrame toolbar={false} />,
});

/** The pricing invite, accepted: the same event, now on your calendar. */
export function Landed() {
  const now = useNow();
  // the column is hidden below lg: don't fetch or mount the calendar there
  const shown = useMediaQuery("lg");
  const invite = useMemo(
    () => (now ? inviteEvent(now, { rsvp: "accepted", description: "Accepted. The whole calendar as files in your repo, yours to edit." }) : null),
    [now],
  );
  return (
    <div data-slot="invite-calendar" className="relative h-full min-h-96 bg-card [&_[data-craft=edge-scroll]]:overscroll-auto">
      {shown && now && invite ? <InviteCalendar now={now} invite={invite} toolbar={false} /> : <InviteFrame toolbar={false} />}
    </div>
  );
}
