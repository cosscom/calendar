import type { Metadata } from "next";

import { CodeBlock } from "@/components/docs/code-block";
import { Callout, DocPage, P, Pager, PropsTable, Section } from "@/components/docs/doc-kit";

export const metadata: Metadata = {
  title: "kloq — optimistic sync",
  description: "The onCommit seam: changes land instantly, rejections spring back. KloqChange, batching, and wiring a real API.",
};

export default function OptimisticSyncPage() {
  return (
    <DocPage
      badge="Core concepts"
      title="Optimistic sync"
      lead={
        <>
          <code>onCommit</code> is called on every committed change. The
          change lands immediately — the calendar never waits on your server
          — and if the promise you return rejects, the store reverts and the
          affected blocks spring back to where they were, with a shake that
          owns the mistake.
        </>
      }
    >
      <Section id="seam" title="The seam">
        <CodeBlock
          code={`<Kloq
  onCommit={async (change) => {
    const res = await fetch("/api/events", {
      method: "POST",
      body: JSON.stringify(change),
    });
    if (!res.ok) throw new Error("declined"); // -> revert spring
  }}
/>`}
        />
        <P>
          Return nothing (or a promise that resolves) and the change stands.
          Reject and the revert is not a teleport: the component captures the
          affected blocks&apos; geometry <em>before</em> the revert applies,
          then FLIPs them back with the cancel spring. Failure is designed,
          not just handled.
        </P>
        <Callout>
          Try it live on the <a href="/demo" className="underline">demo</a>:
          open design mode (<code>⌥D</code>), find the Network panel, switch
          the simulated server on and raise the failure rate — then drag
          something. That panel drives exactly this seam.
        </Callout>
      </Section>

      <Section id="change" title="What a change looks like">
        <P>
          <code>KloqChange</code> is a discriminated union, and each variant
          carries enough to make the corresponding API call without diffing
          arrays:
        </P>
        <CodeBlock
          code={`type KloqChange =
  | { type: "add"; event: CalEvent }
  | { type: "update"; id: string; patch: CalEventPatch; prev: CalEvent }
  | { type: "remove"; event: CalEvent }
  | { type: "reset" }
  | { type: "batch"; changes: KloqChange[] };`}
        />
        <P>
          <code>update</code> carries both the <code>patch</code> and the
          full <code>prev</code> event — the patch for a PATCH request, the
          prev for conflict headers or your own undo bookkeeping.{" "}
          <code>remove</code> carries the whole removed event, not just an
          id, for the same reason. A <code>batch</code> is several mutations
          that happened together — a multi-event paste, a bulk delete, a
          recolour of a selection — delivered as <em>one</em> change so it is
          one API call, one persistence write, and one undo step.{" "}
          <code>changes</code> is in application order and never itself
          contains a batch.
        </P>
      </Section>

      <Section id="composition" title="How it composes">
        <PropsTable
          caption="Setup"
          rows={[
            ["uncontrolled + onCommit", "localStorage + API", "The store persists locally and mirrors every commit to your server. Rejection reverts both."],
            ["uncontrolled + adapter + onCommit", "async backend", <>An async <code>load</code> pulls the server copy in after mount; <code>onCommit</code> pushes changes out. The demo&apos;s FakeServer is exactly this pair.</>],
            ["controlled events + onCommit", "your state + API", <>You own the array via <code>onEventsChange</code>; the seam still applies, and a rejection pushes the previous array back through <code>onEventsChange</code>.</>],
          ]}
        />
        <P>
          The controlled case is worth restating: reverts are not a special
          channel. A rejected commit simply calls{" "}
          <code>onEventsChange</code> with the pre-change array — your state
          setter is the revert mechanism, so there is nothing extra to wire.
        </P>
      </Section>

      <Section id="fetching" title="Fetching the visible range">
        <P>
          <code>onCommit</code> is the write path; <code>onRangeChange</code>{" "}
          is the read path. It reports the visible range as{" "}
          <code>[start, end)</code> on mount and on every view or date
          change — fetch that window, hand the result to{" "}
          <code>events</code>, and the two seams together are a complete
          backend integration:
        </P>
        <CodeBlock
          code={`const [events, setEvents] = useState<CalEvent[]>([]);

<Kloq
  events={events}
  onEventsChange={setEvents}
  onRangeChange={(start, end) =>
    fetchEvents(start, end).then(setEvents)
  }
  onCommit={(change) => api.apply(change)} // reject -> revert
/>`}
        />
      </Section>

      <Section id="latency" title="Testing failure without a backend">
        <P>
          The demo app ships a <code>FakeServer</code> (
          <code>src/demo/fake-server.ts</code> in the repo) — an in-memory{" "}
          <code>PersistenceAdapter</code> plus an <code>onCommit</code> that
          waits a configurable latency and fails at a configurable rate. It
          implements the design-mode Network panel&apos;s handle, so the
          knobs are drivable live. If you are building a backend consumer,
          copying that class is the fastest way to exercise every async path
          — including the ones you hope never run — before the backend
          exists.
        </P>
      </Section>

      <Pager slug="optimistic-sync" />
    </DocPage>
  );
}
