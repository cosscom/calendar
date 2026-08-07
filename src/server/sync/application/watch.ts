import { type InstallId, type Result, err, ok } from "@/server/shared";
import { isSyncable, markRevoked } from "@/server/apps/domain";

import {
  type SyncError,
  connectionNotFound,
  providerUnauthorized,
  watchNeedsRenewal,
  withWatch,
  withoutWatch,
} from "../domain";
import { type SyncPorts, providerFor } from "./ports";

/**
 * Register (or renew) watch channels for every mirrored calendar of an
 * install. `address` is the public webhook URL; local dev has none and
 * simply never calls this — the fallback poll is the sync path there.
 */
export async function ensureWatches(
  sync: SyncPorts,
  installId: InstallId,
  address: string,
): Promise<Result<{ registered: number }, SyncError>> {
  const install = await sync.installs.findById(installId);
  if (!install) return err(connectionNotFound(installId));
  if (!isSyncable(install)) return ok({ registered: 0 });

  const provider = providerFor(sync, install.appId);
  if (!provider || !provider.supportsWatch) return ok({ registered: 0 });

  const access = await sync.access.access(install);
  if (access === null) {
    await sync.installs.save(markRevoked(install));
    return err(providerUnauthorized(install.appId));
  }

  let registered = 0;
  for (const cc of await sync.calendars.listByInstall(installId)) {
    const needsNew =
      cc.watchChannelId === null || watchNeedsRenewal(cc, sync.now());
    if (!needsNew) continue;

    // Stop the old channel first so pings never arrive on two channels.
    if (cc.watchChannelId && cc.watchResourceId) {
      await provider.unwatch(access, cc.watchChannelId, cc.watchResourceId);
    }

    const watch = await provider.watch(access, cc.externalCalendarId, {
      channelId: sync.newId(),
      token: sync.newId(),
      address,
    });
    if (!watch.ok) {
      await sync.calendars.save(withoutWatch(cc));
      continue;
    }

    await sync.calendars.save(withWatch(cc, watch.value));
    registered++;
  }

  return ok({ registered });
}
