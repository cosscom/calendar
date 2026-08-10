import type { Metadata } from "next";

import { CodeBlock } from "@/components/docs/code-block";
import { Callout, DocPage, P, Pager, PropsTable, Section } from "@/components/docs/doc-kit";

export const metadata: Metadata = {
  title: "kloq — persistence",
  description: "The PersistenceAdapter contract, the localStorage default, and the versioned payload migration.",
};

export default function PersistencePage() {
  return (
    <DocPage
      badge="Core concepts"
      title="Persistence"
      lead={
        <>
          Uncontrolled persistence is one prop: omit it for localStorage,
          pass <code>false</code> for ephemeral, or bring an adapter. Either
          way, <code>save</code> fires only on committed changes — the drag
          engine never touches the store mid-gesture, so persistence hangs
          off exactly the commit boundary.
        </>
      }
    >
      <Section id="adapter" title="The adapter contract">
        <CodeBlock
          code={`import type { PersistenceAdapter } from "@/components/kloq";

const adapter: PersistenceAdapter = {
  // may be async; null means "no stored copy" — the seeds stay
  load: () => fetchEvents(),
  // called only on committed changes — never mid-drag
  save: (events) => putEvents(events),
  // optional: wipe the stored copy (reset falls back to save(seeds))
  clear: () => deleteAll(),
};

<Kloq persistence={adapter} />
<Kloq persistence={false} />  // nothing leaves the component`}
        />
        <P>
          The semantics are precise. <code>load</code> runs once, from a
          layout effect after mount — never on the server — and may return a
          promise; the seeds render until it resolves, then the stored copy
          swaps in. Returning <code>null</code> means &quot;no stored
          copy&quot;, which keeps the seeds rather than blanking the
          calendar. <code>save</code> receives the full next array on every
          committed change — one write per commit, and a batch (a paste, a
          bulk delete) is <em>one</em> commit. <code>clear</code> is
          optional: reset calls it when present and falls back to{" "}
          <code>save(seeds)</code> when not.
        </P>
        <Callout>
          Hydration safety is why <code>load</code> is deferred: the server
          snapshot is always the seeds, so server and first client render
          agree byte-for-byte, and the persisted copy arrives in the first
          effect — sync or async, same path.
        </Callout>
      </Section>

      <Section id="localstorage" title="The localStorage default">
        <P>
          Omit <code>persistence</code> and you get{" "}
          <code>localStorageAdapter()</code> — exported, so you can also
          call it yourself with a custom key. It writes a versioned payload{" "}
          (<code>&#123; v: 2, events &#125;</code>) under{" "}
          <code>STORAGE_KEY</code> (<code>&quot;kloq:events:v2&quot;</code>),
          and reads newest-first through <code>LEGACY_STORAGE_KEYS</code> —
          including the pre-rename <code>chrono:*</code> keys — migrating
          anything it rescues forward and never deleting the old copy, so a
          downgrade or a bug doesn&apos;t cost anyone their calendar.
        </P>
        <CodeBlock
          code={`import { localStorageAdapter } from "@/components/kloq";

// a custom key opts out of the legacy-key rescue by default
<Kloq persistence={localStorageAdapter("myapp:calendar")} />`}
        />
        <P>
          Every failure path degrades to the seeds: corrupted JSON, private
          mode, quota. Writes that fail are non-fatal — the change still
          applies in memory.
        </P>
      </Section>

      <Section id="migration" title="Versioned payloads">
        <P>
          The payload version lives in the data, not the key.{" "}
          <code>readPayload</code> accepts the current{" "}
          <code>&#123; v: 2, events &#125;</code> shape and a bare array
          (the v1 format), and returns <code>null</code> for anything else —
          corrupt JSON, a future version written by a newer build — so the
          caller keeps its seeds rather than rendering nonsense. A v1
          payload had no dates, only week-relative offsets, so{" "}
          <code>migrateV1</code> maps it onto the Monday-start week
          containing the migration date and the result is written back as v2
          immediately — the reinterpret happens once, not sliding forward a
          week at a time.
        </P>
        <P>
          One guard worth knowing about: when a <em>non-empty</em> payload
          survives validation with nothing left, <code>readPayload</code>{" "}
          returns <code>null</code> instead of <code>[]</code>. &quot;We
          couldn&apos;t read any of your data&quot; is not the same as
          &quot;you have no data&quot; — returning an empty array would
          render a blank calendar that then saves itself over the original
          on the next commit. A genuinely emptied calendar round-trips fine.
        </P>
        <PropsTable
          caption="Export"
          rows={[
            ["localStorageAdapter(key?, legacyKeys?)", "() => PersistenceAdapter", "The default adapter; custom keys skip the legacy rescue unless you pass your own list."],
            ["STORAGE_KEY", "\"kloq:events:v2\"", "Where the default adapter writes."],
            ["LEGACY_STORAGE_KEYS", "readonly string[]", "Keys still read from, newest first — including pre-rename chrono:* keys."],
            ["PAYLOAD_VERSION / PayloadV2", "2", <>The versioned envelope: <code>&#123; v: 2, events &#125;</code>.</>],
            ["readPayload(raw)", "ReadResult | null", <>Reads any known version; <code>migrated: true</code> asks the caller to write v2 back.</>],
            ["migrateV1(raw, now?)", "CalEvent[]", "The lossy-but-deliberate v1 mapping onto the current week."],
            ["isV2Event(x)", "x is CalEvent", "Per-event validation — id present, both instants parseable, all-day instants date-only."],
            ["buildSeedEvents(now?) / SEED_EVENTS", "CalEvent[]", "The sample week, anchored on the week containing today."],
            ["newEventId()", "() => string", "The id generator the built-in create paths use."],
          ]}
        />
      </Section>

      <Section id="backend" title="An adapter is not a sync engine">
        <P>
          An adapter is deliberately dumb — full-array in, full-array out.
          That is exactly right for localStorage, an ephemeral demo, or a
          single-user document. For a real backend you usually want the
          change-level seam instead: <code>onCommit</code> hands you each
          committed change with enough context to make an API call and
          reverts the UI if you reject it. The two compose — the next page
          is about that seam.
        </P>
      </Section>

      <Pager slug="persistence" />
    </DocPage>
  );
}
