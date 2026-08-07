/**
 * `CalendarProviderPort` for public ICS feeds. The "calendar id" is the feed
 * URL; the sync cursor is a content hash, so a delta whose hash matches is a
 * no-op and a changed feed reports the cursor invalid — which the engine
 * already answers with a full sync plus ghost reconcile. Read-only: no push,
 * no watch, no auth.
 */

import { createHash } from "node:crypto";

import { type Result, err, ok } from "@/server/shared";

import {
  type ExternalCalendar,
  type SyncError,
  type WatchChannel,
  providerUnavailable,
  syncTokenInvalid,
} from "../../domain";
import { normalizeFeedUrl } from "../../domain";
import type { CalendarProviderPort, SyncPage } from "../../application";
import { parseIcsFeed } from "./parse";

const MAX_BYTES = 5 * 1024 * 1024;

type FetchLike = typeof fetch;

export class IcsFeedAdapter implements CalendarProviderPort {
  readonly provider = "ics";
  readonly requiresAuth = false;
  readonly supportsPush = false;
  readonly supportsWatch = false;

  constructor(private readonly fetchImpl: FetchLike = fetch) {}

  async listCalendars(): Promise<Result<ExternalCalendar[], SyncError>> {
    // Feeds are subscribed by URL, never listed from an account.
    return ok([]);
  }

  /** Fetch + parse the whole feed. Used by the subscribe flow too. */
  async readFeed(
    feedUrl: string,
  ): Promise<Result<ReturnType<typeof parseIcsFeed> & { hash: string }, SyncError>> {
    const url = normalizeFeedUrl(feedUrl);
    if (!url) {
      return err(providerUnavailable(this.provider, "not an https calendar URL"));
    }

    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        headers: { Accept: "text/calendar, text/plain, */*" },
        redirect: "follow",
      });
    } catch (cause) {
      return err(providerUnavailable(this.provider, String(cause)));
    }
    if (!response.ok) {
      return err(providerUnavailable(this.provider, `HTTP ${response.status}`));
    }

    const text = await response.text();
    if (text.length > MAX_BYTES) {
      return err(providerUnavailable(this.provider, "feed larger than 5MB"));
    }
    if (!/BEGIN:VCALENDAR/i.test(text)) {
      return err(providerUnavailable(this.provider, "not an iCalendar file"));
    }

    const parsed = parseIcsFeed(text);
    const hash = createHash("sha256").update(text).digest("hex").slice(0, 32);
    return ok({ ...parsed, hash });
  }

  async fullSync(
    _accessToken: string,
    feedUrl: string,
  ): Promise<Result<SyncPage, SyncError>> {
    const feed = await this.readFeed(feedUrl);
    if (!feed.ok) return feed;
    return ok({
      changes: feed.value.events.map((event) => ({ kind: "upsert" as const, event })),
      nextSyncToken: feed.value.hash,
    });
  }

  async deltaSync(
    _accessToken: string,
    feedUrl: string,
    syncToken: string,
  ): Promise<Result<SyncPage, SyncError>> {
    const feed = await this.readFeed(feedUrl);
    if (!feed.ok) return feed;
    if (feed.value.hash === syncToken) {
      return ok({ changes: [], nextSyncToken: syncToken });
    }
    // Changed feed → let the engine full-sync and reconcile deletions.
    return err(syncTokenInvalid(this.provider));
  }

  async watch(): Promise<Result<WatchChannel, SyncError>> {
    return err(providerUnavailable(this.provider, "feeds have no push channel"));
  }

  async unwatch(): Promise<Result<null, SyncError>> {
    return ok(null);
  }

  async createEvent(): Promise<
    Result<{ externalId: string; etag: string | null }, SyncError>
  > {
    return err(providerUnavailable(this.provider, "feeds are read-only"));
  }

  async patchEvent(): Promise<Result<{ etag: string | null }, SyncError>> {
    return err(providerUnavailable(this.provider, "feeds are read-only"));
  }

  async deleteEvent(): Promise<Result<null, SyncError>> {
    return err(providerUnavailable(this.provider, "feeds are read-only"));
  }
}
