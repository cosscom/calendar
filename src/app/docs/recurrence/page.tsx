import type { Metadata } from "next";

import { CodeBlock } from "@/components/docs/code-block";
import { Callout, DocPage, P, Pager, PropsTable, Section } from "@/components/docs/doc-kit";

export const metadata: Metadata = {
  title: "kloq — recurrence",
  description: "RRULE on CalEvent, the expansion seam, occurrence placements, and this/following/all edit semantics.",
};

export default function RecurrencePage() {
  return (
    <DocPage
      badge="Advanced"
      title="Recurrence"
      lead={
        <>
          A repeating event is one stored master carrying an RFC 5545{" "}
          <code>RRULE</code>, expanded into occurrences at render time.
          Parsing, expansion and the &quot;this event / this and following /
          all events&quot; semantics are all pure, all exported, and the
          expansion engine is a seam you can replace.
        </>
      }
    >
      <Section id="fields" title="The fields on CalEvent">
        <CodeBlock
          code={`const standup: CalEvent = {
  id: "standup",
  title: "Standup",
  start: "2026-01-05T09:00:00+00:00",
  end: "2026-01-05T09:30:00+00:00",
  rrule: "FREQ=WEEKLY;BYDAY=MO;COUNT=4", // no "RRULE:" prefix
};`}
        />
        <PropsTable
          caption="Field"
          rows={[
            ["rrule", "string", <>The <code>RRULE</code> value without its prefix. Authored by the built-in builder, parsed by <code>parseRRule</code>.</>],
            ["exdates", "Instant[]", <>Excluded occurrence starts — RFC 5545 <code>EXDATE</code>. Written by &quot;delete this event&quot; on an instance.</>],
            ["recurrenceId", "Instant", <>Marks a <em>detached</em> event — the single event &quot;edit this occurrence&quot; left behind — holding the occurrence start it replaces (RFC 5545 <code>RECURRENCE-ID</code>).</>],
          ]}
        />
      </Section>

      <Section id="rrule-lib" title="The RRULE library">
        <P>
          <code>parseRRule</code> → <code>RRuleParts</code> →{" "}
          <code>serializeRRule</code> is byte-stable, and three rules hold it
          together. Nothing throws on input — <code>parseRRule</code> returns{" "}
          <code>null</code> for anything it cannot make sense of. Nothing
          misunderstood is silently dropped — unrecognised properties survive
          on <code>RRuleParts.extra</code> and are re-emitted, while{" "}
          <code>isExpressible</code> reports <code>false</code> so the UI
          shows the rule read-only instead of rewriting it. And no timezone
          conversion, anywhere — <code>UNTIL</code> is kept as the literal
          calendar fields the rule spelled, with{" "}
          <code>untilToDate</code> / <code>untilFromDate</code> at the edges.
        </P>
        <P>
          Frequencies are <code>DAILY | WEEKLY | MONTHLY | YEARLY</code> —
          RFC 5545&apos;s sub-hourly frequencies are rejected rather than
          mis-summarised. <code>describeRRule</code> renders the live
          human-readable summary, and <code>presetsFor</code> /{" "}
          <code>presetIdFor</code> drive the builder&apos;s preset menu
          (including &quot;the second Monday&quot; via{" "}
          <code>nthWeekdayOfMonth</code>). The builder itself ships as{" "}
          <code>RRuleBuilder</code>.
        </P>
      </Section>

      <Section id="expansion" title="Expansion is a seam">
        <P>
          The built-in <code>expandRecurrence</code> covers exactly what the
          builder emits. Anything richer — or a backend that already knows
          the answer — is registered through{" "}
          <code>registerRecurrenceEngine</code>, and every surface picks it
          up.
        </P>
        <CodeBlock
          code={`import { registerRecurrenceEngine, type ExpandRecurrenceFn } from "@/components/kloq";
import { expandWithRRuleLib } from "./my-engine"; // e.g. wrapping the rrule package

registerRecurrenceEngine(expandWithRRuleLib);
registerRecurrenceEngine(null); // back to the built-in`}
        />
        <P>
          Expansion is bounded, always: every loop is capped
          (<code>DEFAULT_OCCURRENCE_LIMIT</code>,{" "}
          <code>DEFAULT_MAX_ITERATIONS</code>) and reports{" "}
          <code>truncated: true</code> rather than hanging on{" "}
          <code>FREQ=DAILY</code> with no end. Occurrences keep the
          wall-clock time — a 9am standup is 9am on both sides of a DST
          boundary. A rule that doesn&apos;t parse, or carries a property the
          engine doesn&apos;t model (<code>BYWEEKNO</code>, …), degrades to a
          single occurrence at the master&apos;s own start rather than a
          plausible-looking wrong series.
        </P>
      </Section>

      <Section id="placements" title="Placements vs the master">
        <P>
          Each occurrence renders as its own placement, whose{" "}
          <code>PlacementId</code> encodes the master id and the occurrence
          start (<code>occurrenceKey</code>). A placement id is <em>not</em>{" "}
          a store id — <code>store.get</code> of one returns{" "}
          <code>undefined</code>; <code>masterIdOf</code> is the bridge back.{" "}
          <code>occurrenceStartOf</code>, <code>isOccurrenceKey</code>,{" "}
          <code>occurrenceAt</code>, <code>nextOccurrence</code> and{" "}
          <code>previousOccurrence</code> round out the reading side.
        </P>
      </Section>

      <Section id="scopes" title="Editing an instance: this / following / all">
        <P>
          A drag, resize, nudge or delete aimed at one occurrence must not
          rewrite the series — that exact bug is what the pure layer&apos;s
          regression tests pin. Every such gesture routes through{" "}
          <code>editOccurrence</code> / <code>deleteOccurrence</code>, which
          take a <code>RecurrenceScope</code> —{" "}
          <code>&quot;this&quot; | &quot;following&quot; | &quot;all&quot;</code>{" "}
          — and return a <code>RecurrencePlan</code>: a list of plain store
          operations, not effects.
        </P>
        <PropsTable
          caption="Scope"
          rows={[
            ["\"this\"", "edit", <>Detaches a single event (new id, no rule, a <code>recurrenceId</code> pointing at the slot it replaces) and adds an <code>exdates</code> entry to the master. For delete: just the <code>exdates</code> entry.</>],
            ["\"following\"", "edit / delete", <>Splits the series: the master&apos;s rule is trimmed to end before this occurrence, and edits continue as a new series. On the first occurrence it collapses to <code>&quot;all&quot;</code>.</>],
            ["\"all\"", "edit / delete", "One update (or remove) on the master; every occurrence follows."],
          ]}
        />
        <P>
          Because a plan is data, <code>applyPlan</code> pushes it through
          the ordinary commit path — persistence, the optimistic{" "}
          <code>onCommit</code> seam and undo/redo all see it as the changes
          it really is. The chooser UI ships too, as{" "}
          <code>RecurrenceScopeDialog</code>.
        </P>
        <Callout>
          A rule the builder cannot express is never rewritten by a gesture:
          it round-trips untouched and shows as a read-only chip in the
          panel.
        </Callout>
      </Section>

      <Pager slug="recurrence" />
    </DocPage>
  );
}
