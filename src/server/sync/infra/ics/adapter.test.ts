import { describe, expect, it } from "vitest";

import { makeFakePorts } from "../../../scheduling/application/testing/fakes";
import { asUserId, unwrap } from "../../../shared";
import { subscribeIcsFeed } from "../../application/connect";
import { runConnectionSync } from "../../application/sync";
import { makeFakeSyncPorts } from "../../application/testing/fakes";
import { IcsFeedAdapter } from "./adapter";

const OWNER = asUserId("user_1");

const feedText = (events: string[]) =>
  ["BEGIN:VCALENDAR", ...events, "END:VCALENDAR"].join("\r\n");

const vevent = (uid: string, title: string, start = "20260815T140000Z") => {
  const hour = Number(start.slice(9, 11));
  const end = `${start.slice(0, 9)}${String(hour + 1).padStart(2, "0")}${start.slice(11)}`;
  return [
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `SUMMARY:${title}`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    "END:VEVENT",
  ].join("\r\n");
};

function fetchServing(bodies: { current: string }) {
  return (async () =>
    new Response(bodies.current, { status: 200 })) as unknown as typeof fetch;
}

describe("ICS feed end to end (fake fetch)", () => {
  it("subscribes, syncs, no-ops while unchanged, reconciles removals", async () => {
    const body = { current: feedText([vevent("a", "Match A"), vevent("b", "Match B")]) };
    const adapter = new IcsFeedAdapter(fetchServing(body));
    const sync = { ...makeFakeSyncPorts(), providers: [adapter] };
    const scheduling = makeFakePorts();

    const subscribed = unwrap(
      await subscribeIcsFeed(sync, scheduling, {
        userId: OWNER,
        url: "webcal://example.com/team.ics",
        name: "Team",
      }),
    );
    expect(subscribed.provider).toBe("ics");
    expect(subscribed.accountId).toBeNull();

    // first sync: full, two events mirrored, read-only source untouched by auth
    const first = unwrap(await runConnectionSync(sync, scheduling, subscribed.id));
    expect(first.calendars[0].upserted).toBe(2);
    expect(await scheduling.events.findByOrigin("ics", "a")).not.toBeNull();

    // unchanged feed: delta hash matches, nothing applied
    const second = unwrap(await runConnectionSync(sync, scheduling, subscribed.id));
    expect(second.calendars[0]).toMatchObject({ upserted: 0, deleted: 0 });

    // event removed upstream: hash changes -> full resync + ghost reconcile
    body.current = feedText([vevent("a", "Match A (moved)", "20260815T160000Z")]);
    const third = unwrap(await runConnectionSync(sync, scheduling, subscribed.id));
    expect(third.calendars[0].deleted).toBe(1);
    expect(await scheduling.events.findByOrigin("ics", "b")).toBeNull();
    expect(
      (await scheduling.events.findByOrigin("ics", "a"))?.title,
    ).toBe("Match A (moved)");
  });

  it("re-subscribing the same URL returns the existing connection", async () => {
    const body = { current: feedText([vevent("a", "Match A")]) };
    const adapter = new IcsFeedAdapter(fetchServing(body));
    const sync = { ...makeFakeSyncPorts(), providers: [adapter] };
    const scheduling = makeFakePorts();

    const first = unwrap(
      await subscribeIcsFeed(sync, scheduling, {
        userId: OWNER,
        url: "https://example.com/team.ics",
      }),
    );
    const again = unwrap(
      await subscribeIcsFeed(sync, scheduling, {
        userId: OWNER,
        url: "https://example.com/team.ics",
      }),
    );
    expect(again.id).toBe(first.id);
  });

  it("refuses a non-calendar response", async () => {
    const body = { current: "<html>nope</html>" };
    const adapter = new IcsFeedAdapter(fetchServing(body));
    const result = await adapter.fullSync("", "https://example.com/team.ics");
    expect(!result.ok && result.error.type).toBe("ProviderUnavailable");
  });
});
