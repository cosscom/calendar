import { describe, expect, it } from "vitest";

import { unwrap } from "../../../shared";
import { GoogleCalendarAdapter } from "./adapter";

const TOK = { kind: "bearer", token: "tok" } as const;

type Call = { url: URL; init: RequestInit };

function stubFetch(
  responses: Array<{ status: number; body?: unknown }>,
): { fetch: typeof fetch; calls: Call[] } {
  const calls: Call[] = [];
  const queue = [...responses];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: new URL(String(input)), init: init ?? {} });
    const next = queue.shift();
    if (!next) throw new Error("stubFetch: no response queued");
    return new Response(
      next.body === undefined ? null : JSON.stringify(next.body),
      { status: next.status },
    );
  }) as typeof fetch;
  return { fetch: fetchImpl, calls };
}

const NOW = () => new Date("2026-08-07T12:00:00Z");

describe("GoogleCalendarAdapter", () => {
  it("pages a full sync and returns the final page's sync token", async () => {
    const { fetch, calls } = stubFetch([
      {
        status: 200,
        body: {
          items: [
            {
              id: "g1",
              start: { dateTime: "2026-08-07T09:00:00Z" },
              end: { dateTime: "2026-08-07T10:00:00Z" },
            },
          ],
          nextPageToken: "p2",
        },
      },
      {
        status: 200,
        body: { items: [{ id: "g2", status: "cancelled" }], nextSyncToken: "st-1" },
      },
    ]);
    const adapter = new GoogleCalendarAdapter(fetch, NOW);

    const page = unwrap(await adapter.fullSync(TOK, "primary"));

    expect(page.nextSyncToken).toBe("st-1");
    expect(page.changes).toHaveLength(2);
    expect(page.changes[1]).toEqual({ kind: "delete", externalId: "g2" });

    expect(calls[0].url.pathname).toBe("/calendar/v3/calendars/primary/events");
    expect(calls[0].url.searchParams.get("singleEvents")).toBe("true");
    expect(calls[0].url.searchParams.get("timeMin")).toBeTruthy();
    expect(calls[0].url.searchParams.get("timeMax")).toBeTruthy();
    expect(calls[1].url.searchParams.get("pageToken")).toBe("p2");
    expect(
      (calls[0].init.headers as Record<string, string>).Authorization,
    ).toBe("Bearer tok");
  });

  it("delta-syncs on the cursor alone — no time window params", async () => {
    const { fetch, calls } = stubFetch([
      { status: 200, body: { items: [], nextSyncToken: "st-2" } },
    ]);
    const adapter = new GoogleCalendarAdapter(fetch, NOW);

    unwrap(await adapter.deltaSync(TOK, "primary", "st-1"));

    expect(calls[0].url.searchParams.get("syncToken")).toBe("st-1");
    expect(calls[0].url.searchParams.get("timeMin")).toBeNull();
    expect(calls[0].url.searchParams.get("timeMax")).toBeNull();
  });

  it("maps 410 to SyncTokenInvalid, 401 to ProviderUnauthorized", async () => {
    const adapter410 = new GoogleCalendarAdapter(
      stubFetch([{ status: 410, body: {} }]).fetch,
      NOW,
    );
    const gone = await adapter410.deltaSync(TOK, "primary", "st-1");
    expect(!gone.ok && gone.error.type).toBe("SyncTokenInvalid");

    const adapter401 = new GoogleCalendarAdapter(
      stubFetch([{ status: 401, body: {} }]).fetch,
      NOW,
    );
    const unauthorized = await adapter401.fullSync(TOK, "primary");
    expect(!unauthorized.ok && unauthorized.error.type).toBe(
      "ProviderUnauthorized",
    );
  });

  it("surfaces a disabled Calendar API as unavailable, with Google's message", async () => {
    const adapter = new GoogleCalendarAdapter(
      stubFetch([
        {
          status: 403,
          body: {
            error: {
              message:
                "Google Calendar API has not been used in project 123 before or it is disabled.",
              errors: [{ reason: "accessNotConfigured" }],
            },
          },
        },
      ]).fetch,
      NOW,
    );
    const result = await adapter.listCalendars(TOK);
    expect(!result.ok && result.error.type).toBe("ProviderUnavailable");
    expect(!result.ok && result.error.message).toContain("Calendar API");
  });

  it("splits 403 by reason: rate limits retry, scope problems revoke", async () => {
    const rateLimited = new GoogleCalendarAdapter(
      stubFetch([
        {
          status: 403,
          body: { error: { errors: [{ reason: "rateLimitExceeded" }] } },
        },
      ]).fetch,
      NOW,
    );
    const limited = await rateLimited.fullSync(TOK, "primary");
    expect(!limited.ok && limited.error.type).toBe("ProviderUnavailable");

    const forbidden = new GoogleCalendarAdapter(
      stubFetch([
        {
          status: 403,
          body: { error: { errors: [{ reason: "insufficientPermissions" }] } },
        },
      ]).fetch,
      NOW,
    );
    const scopes = await forbidden.fullSync(TOK, "primary");
    expect(!scopes.ok && scopes.error.type).toBe("ProviderUnauthorized");
  });

  it("lists calendars across pages, dropping deleted entries", async () => {
    const { fetch } = stubFetch([
      {
        status: 200,
        body: {
          items: [{ id: "primary", summary: "Personal", primary: true, accessRole: "owner" }],
          nextPageToken: "p2",
        },
      },
      {
        status: 200,
        body: { items: [{ id: "old", deleted: true }] },
      },
    ]);
    const adapter = new GoogleCalendarAdapter(fetch, NOW);

    const calendars = unwrap(await adapter.listCalendars(TOK));

    expect(calendars).toEqual([
      { externalId: "primary", name: "Personal", isPrimary: true, canWrite: true },
    ]);
  });

  it("registers a watch channel and parses the expiration", async () => {
    const { fetch, calls } = stubFetch([
      {
        status: 200,
        body: { resourceId: "res-1", expiration: "1786790400000" },
      },
    ]);
    const adapter = new GoogleCalendarAdapter(fetch, NOW);

    const watch = unwrap(
      await adapter.watch(TOK, "primary", {
        channelId: "chan-1",
        token: "secret",
        address: "https://kloq.dev/api/webhooks/google",
      }),
    );

    expect(watch).toEqual({
      channelId: "chan-1",
      resourceId: "res-1",
      expiresAt: new Date(1786790400000),
      token: "secret",
    });
    const sent = JSON.parse(String(calls[0].init.body));
    expect(sent).toMatchObject({
      id: "chan-1",
      type: "web_hook",
      address: "https://kloq.dev/api/webhooks/google",
      token: "secret",
    });
  });
});
