/**
 * `CalendarProviderPort` over the Google Calendar REST API (v3), on `fetch` —
 * no `googleapis` dependency.
 *
 * Sync strategy: `singleEvents=true` (Google expands recurring events into
 * instances, so no RRULE machinery inbound) over a bounded window on the
 * initial full sync. The sync token carries those constraints forward, so
 * deltas stay consistent. Events outside the window arrive on the next full
 * re-sync (Google invalidates tokens periodically, which refreshes it).
 */

import { type Result, err, ok } from "@/server/shared";

import {
  type ExternalCalendar,
  type ExternalChange,
  type SyncError,
  type WatchChannel,
  providerUnauthorized,
  providerUnavailable,
  syncTokenInvalid,
} from "../../domain";
import type { Access, CalendarProviderPort, SyncPage } from "../../application";
import type { PushPayload } from "../../domain";
import {
  type GoogleCalendarListEntry,
  type GoogleEvent,
  toExternalCalendar,
  toExternalChange,
  toGoogleEventBody,
} from "./mapping";

const API = "https://www.googleapis.com/calendar/v3";

const PAST_WINDOW_MS = 365 * 24 * 60 * 60 * 1000;
const FUTURE_WINDOW_MS = 2 * 365 * 24 * 60 * 60 * 1000;

/** Google caps channel TTL at ~7 days for Calendar; ask for the max. */
const WATCH_TTL_SECONDS = 7 * 24 * 60 * 60;

type FetchLike = typeof fetch;

export class GoogleCalendarAdapter implements CalendarProviderPort {
  readonly provider = "google";
  readonly supportsPush = true;
  readonly supportsWatch = true;

  constructor(
    private readonly fetchImpl: FetchLike = fetch,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async listCalendars(
    access: Access,
  ): Promise<Result<ExternalCalendar[], SyncError>> {
    const accessToken = bearer(access);
    if (accessToken === null) return err(providerUnauthorized(this.provider));
    const calendars: ExternalCalendar[] = [];
    let pageToken: string | undefined;

    do {
      const result = await this.get<{
        items?: GoogleCalendarListEntry[];
        nextPageToken?: string;
      }>(accessToken, "/users/me/calendarList", {
        maxResults: "250",
        ...(pageToken ? { pageToken } : {}),
      });
      if (!result.ok) return result;

      for (const entry of result.value.items ?? []) {
        const calendar = toExternalCalendar(entry);
        if (calendar) calendars.push(calendar);
      }
      pageToken = result.value.nextPageToken;
    } while (pageToken);

    return ok(calendars);
  }

  async fullSync(
    access: Access,
    externalCalendarId: string,
  ): Promise<Result<SyncPage, SyncError>> {
    const accessToken = bearer(access);
    if (accessToken === null) return err(providerUnauthorized(this.provider));
    const now = this.now().getTime();
    return this.syncEvents(accessToken, externalCalendarId, {
      timeMin: new Date(now - PAST_WINDOW_MS).toISOString(),
      timeMax: new Date(now + FUTURE_WINDOW_MS).toISOString(),
    });
  }

  async deltaSync(
    access: Access,
    externalCalendarId: string,
    syncToken: string,
  ): Promise<Result<SyncPage, SyncError>> {
    const accessToken = bearer(access);
    if (accessToken === null) return err(providerUnauthorized(this.provider));
    return this.syncEvents(accessToken, externalCalendarId, { syncToken });
  }

  async watch(
    access: Access,
    externalCalendarId: string,
    input: { channelId: string; token: string; address: string },
  ): Promise<Result<WatchChannel, SyncError>> {
    const accessToken = bearer(access);
    if (accessToken === null) return err(providerUnauthorized(this.provider));
    const result = await this.post<{
      resourceId?: string;
      expiration?: string;
    }>(accessToken, `/calendars/${encodeURIComponent(externalCalendarId)}/events/watch`, {
      id: input.channelId,
      type: "web_hook",
      address: input.address,
      token: input.token,
      params: { ttl: String(WATCH_TTL_SECONDS) },
    });
    if (!result.ok) return result;

    if (!result.value.resourceId || !result.value.expiration) {
      return err(
        providerUnavailable(this.provider, "watch response missing resourceId/expiration"),
      );
    }

    return ok({
      channelId: input.channelId,
      resourceId: result.value.resourceId,
      expiresAt: new Date(Number(result.value.expiration)),
      token: input.token,
    });
  }

  async unwatch(
    access: Access,
    channelId: string,
    resourceId: string,
  ): Promise<Result<null, SyncError>> {
    const accessToken = bearer(access);
    if (accessToken === null) return err(providerUnauthorized(this.provider));
    const response = await this.request(accessToken, "https://www.googleapis.com/calendar/v3/channels/stop", {
      method: "POST",
      body: { id: channelId, resourceId },
    });
    if (!response.ok) return response;
    return ok(null);
  }

  async createEvent(
    access: Access,
    externalCalendarId: string,
    payload: PushPayload,
  ): Promise<Result<{ externalId: string; etag: string | null }, SyncError>> {
    const accessToken = bearer(access);
    if (accessToken === null) return err(providerUnauthorized(this.provider));
    const result = await this.post<GoogleEvent>(
      accessToken,
      `/calendars/${encodeURIComponent(externalCalendarId)}/events`,
      toGoogleEventBody(payload),
    );
    if (!result.ok) return result;
    return ok({ externalId: result.value.id, etag: result.value.etag ?? null });
  }

  async patchEvent(
    access: Access,
    externalCalendarId: string,
    externalId: string,
    payload: PushPayload,
  ): Promise<Result<{ etag: string | null }, SyncError>> {
    const accessToken = bearer(access);
    if (accessToken === null) return err(providerUnauthorized(this.provider));
    const result = await this.request<GoogleEvent>(
      accessToken,
      `${API}/calendars/${encodeURIComponent(externalCalendarId)}/events/${encodeURIComponent(externalId)}`,
      { method: "PATCH", body: toGoogleEventBody(payload) },
    );
    if (!result.ok) return result;
    return ok({ etag: result.value.etag ?? null });
  }

  async deleteEvent(
    access: Access,
    externalCalendarId: string,
    externalId: string,
  ): Promise<Result<null, SyncError>> {
    const accessToken = bearer(access);
    if (accessToken === null) return err(providerUnauthorized(this.provider));
    const result = await this.request<null>(
      accessToken,
      `${API}/calendars/${encodeURIComponent(externalCalendarId)}/events/${encodeURIComponent(externalId)}`,
      { method: "DELETE" },
    );
    if (result.ok) return ok(null);
    // Already gone — 404, or 410 for previously-deleted — is the goal state.
    if (/^(404|410)\b/.test(errorStatusOf(result.error))) return ok(null);
    if (result.error.type === "SyncTokenInvalid") return ok(null);
    return result;
  }

  private async syncEvents(
    accessToken: string,
    externalCalendarId: string,
    params: Record<string, string>,
  ): Promise<Result<SyncPage, SyncError>> {
    const changes: ExternalChange[] = [];
    let pageToken: string | undefined;
    let nextSyncToken: string | undefined;

    do {
      const result = await this.get<{
        items?: GoogleEvent[];
        nextPageToken?: string;
        nextSyncToken?: string;
      }>(accessToken, `/calendars/${encodeURIComponent(externalCalendarId)}/events`, {
        singleEvents: "true",
        maxResults: "2500",
        ...params,
        ...(pageToken ? { pageToken } : {}),
      });
      if (!result.ok) return result;

      for (const item of result.value.items ?? []) {
        const change = toExternalChange(item);
        if (change) changes.push(change);
      }
      pageToken = result.value.nextPageToken;
      nextSyncToken = result.value.nextSyncToken ?? nextSyncToken;
    } while (pageToken);

    if (!nextSyncToken) {
      return err(providerUnavailable(this.provider, "no nextSyncToken in final page"));
    }

    return ok({ changes, nextSyncToken });
  }

  private async get<T>(
    accessToken: string,
    path: string,
    params: Record<string, string>,
  ): Promise<Result<T, SyncError>> {
    const url = new URL(`${API}${path}`);
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, value);
    }
    return this.request<T>(accessToken, url.toString(), { method: "GET" });
  }

  private async post<T>(
    accessToken: string,
    path: string,
    body: unknown,
  ): Promise<Result<T, SyncError>> {
    return this.request<T>(accessToken, `${API}${path}`, { method: "POST", body });
  }

  private async request<T>(
    accessToken: string,
    url: string,
    init: { method: string; body?: unknown },
  ): Promise<Result<T, SyncError>> {
    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: init.method,
        headers: {
          Authorization: `Bearer ${accessToken}`,
          ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      });
    } catch (cause) {
      return err(providerUnavailable(this.provider, String(cause)));
    }

    if (response.ok) {
      // channels/stop returns 204 with no body.
      if (response.status === 204) return ok(undefined as T);
      return ok((await response.json()) as T);
    }

    const detail = await response.text().catch(() => "");

    if (response.status === 410) return err(syncTokenInvalid(this.provider));
    if (response.status === 401) return err(providerUnauthorized(this.provider));
    if (response.status === 403) {
      // 403 covers grant problems (missing scopes), rate limits, AND project
      // configuration (Calendar API not enabled). Only the first means
      // "reconnect" — everything else must surface its real message, or a
      // disabled API reads as a revoked grant.
      return /insufficientPermissions|ACCESS_TOKEN_SCOPE_INSUFFICIENT|"forbidden"/i.test(
        detail,
      )
        ? err(providerUnauthorized(this.provider))
        : err(providerUnavailable(this.provider, `403: ${truncate(detail)}`));
    }

    return err(
      providerUnavailable(this.provider, `${response.status}: ${truncate(detail)}`),
    );
  }
}

const truncate = (s: string, max = 200): string =>
  s.length > max ? `${s.slice(0, max)}…` : s;

/** The `"<status>: …"` detail a failed request carries, or `""`. */
const errorStatusOf = (e: SyncError): string =>
  e.type === "ProviderUnavailable" ? e.detail : "";

const bearer = (access: Access): string | null =>
  access.kind === "bearer" ? access.token : null;
