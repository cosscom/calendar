import { NextResponse, type NextRequest } from "next/server";

import { sync } from "@/server/sync";
import { inngest, syncRequested } from "@/server/sync/inngest/client";

/**
 * Google push-notification receiver. Pings carry no event data — just
 * headers naming the channel. Respond 200 fast; the sync work happens in
 * Inngest. An unknown or token-mismatched channel still gets a 200 so Google
 * stops retrying, but nothing is emitted.
 */
export async function POST(request: NextRequest) {
  const channelId = request.headers.get("x-goog-channel-id");
  const channelToken = request.headers.get("x-goog-channel-token");
  const state = request.headers.get("x-goog-resource-state");

  // The initial handshake after watch(); nothing to sync yet.
  if (state === "sync") return new NextResponse(null, { status: 200 });

  if (channelId && channelToken) {
    const calendar = await sync.findCalendarByWatchChannel(channelId);
    if (calendar && calendar.watchToken === channelToken) {
      await inngest.send(
        syncRequested.create({ connectionId: calendar.connectionId }),
      );
    }
  }

  return new NextResponse(null, { status: 200 });
}
