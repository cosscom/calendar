import {
  type ConnectionId,
  type Result,
  err,
  ok,
} from "@/server/shared";

import {
  type SyncError,
  connectionNotFound,
  isSyncable,
  markRevoked,
  providerUnauthorized,
  watchNeedsRenewal,
  withWatch,
  withoutWatch,
} from "../domain";
import { type SyncPorts } from "./ports";

/**
 * Register (or renew) watch channels for every mirrored calendar of a
 * connection. `address` is the public webhook URL; local dev has none and
 * simply never calls this — the fallback poll is the sync path there.
 */
export async function ensureWatches(
  sync: SyncPorts,
  connectionId: ConnectionId,
  address: string,
): Promise<Result<{ registered: number }, SyncError>> {
  const connection = await sync.connections.findById(connectionId);
  if (!connection) return err(connectionNotFound(connectionId));
  if (!isSyncable(connection)) return ok({ registered: 0 });

  const accessToken = await sync.accessTokens.getAccessToken({
    provider: connection.provider,
    accountId: connection.accountId,
  });
  if (accessToken === null) {
    await sync.connections.save(markRevoked(connection));
    return err(providerUnauthorized(connection.provider));
  }

  let registered = 0;
  for (const cc of await sync.connections.listCalendars(connectionId)) {
    const needsNew =
      cc.watchChannelId === null || watchNeedsRenewal(cc, sync.now());
    if (!needsNew) continue;

    // Stop the old channel first so pings never arrive on two channels.
    if (cc.watchChannelId && cc.watchResourceId) {
      await sync.provider.unwatch(accessToken, cc.watchChannelId, cc.watchResourceId);
    }

    const watch = await sync.provider.watch(accessToken, cc.externalCalendarId, {
      channelId: sync.newId(),
      token: sync.newId(),
      address,
    });
    if (!watch.ok) {
      await sync.connections.saveCalendar(withoutWatch(cc));
      continue;
    }

    await sync.connections.saveCalendar(withWatch(cc, watch.value));
    registered++;
  }

  return ok({ registered });
}
