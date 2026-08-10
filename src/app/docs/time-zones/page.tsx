import type { Metadata } from "next";

import { CodeBlock } from "@/components/docs/code-block";
import { Callout, DocPage, P, Pager, PropsTable, Section } from "@/components/docs/doc-kit";

export const metadata: Metadata = {
  title: "kloq — time zones",
  description: "displayTimeZone, extra gutter columns, per-event authored zones, and the pure Intl-backed zone layer.",
};

export default function TimeZonesPage() {
  return (
    <DocPage
      badge="Advanced"
      title="Time zones"
      lead={
        <>
          No tz database ships with the component and none ever will —
          everything goes through <code>Intl</code>, which is DST-correct,
          half- and quarter-hour correct, and updated by the platform. Three
          props cover the product surface; the pure layer underneath is
          exported whole.
        </>
      }
    >
      <Section id="display-zone" title="displayTimeZone — travel to time zone">
        <P>
          <code>displayTimeZone</code> redraws the whole grid in another
          zone: a 9am London call viewed with{" "}
          <code>&quot;Asia/Tokyo&quot;</code> renders at 5pm, in Tokyo&apos;s
          column, with Tokyo&apos;s day headers, Tokyo&apos;s now-line and
          Tokyo&apos;s gutter — and a new event dragged out is stored with a{" "}
          <code>+09:00</code> offset.
        </P>
        <CodeBlock code={`<Kloq displayTimeZone="Asia/Tokyo" />`} />
        <P>
          The events do not change. Their instants are absolute; only the
          wall clock you are reading them against does. An invalid or
          unknown zone falls back to the browser&apos;s, so the resolved
          zone is always a real IANA id.
        </P>
      </Section>

      <Section id="gutter" title="timeZones — extra gutter columns">
        <P>
          <code>timeZones</code> adds zone columns to the gutter, left of
          the main one and in the order given. Unknown zones and duplicates
          are dropped. Setting it swaps the built-in <code>TimeGutter</code>{" "}
          for the multi-zone one — a <code>components.TimeGutter</code>{" "}
          override still wins.
        </P>
        <CodeBlock
          code={`<Kloq
  timeZones={[
    "America/Los_Angeles",
    { timeZone: "Asia/Tokyo", label: "TOK" }, // object form overrides the heading
  ]}
/>`}
        />
        <P>
          The column component itself is exported —{" "}
          <code>MultiTimeZoneGutter</code>, plus{" "}
          <code>createMultiTimeZoneGutter</code>,{" "}
          <code>multiZoneGutterWidth</code>, <code>zoneTimeAt</code> and{" "}
          <code>formatZoneTime</code> — for anyone wiring it as a slot by
          hand.
        </P>
      </Section>

      <Section id="picker" title="onTimeZonesClick — the host owns the picker">
        <P>
          Press the zone labels in the gutter corner and{" "}
          <code>onTimeZonesClick</code> fires. Provide it and the labels
          render as a real button — including a lone local-zone label when no
          zones are configured yet, so the feature stays discoverable. The
          component owns no zone-picking UI: the host opens whatever surface
          edits <code>displayTimeZone</code> / <code>timeZones</code> and
          passes the result back as props. Picker helpers are exported:{" "}
          <code>COMMON_ZONES</code>, <code>listCommonZones</code>,{" "}
          <code>listAllZones</code> and <code>searchZones</code>.
        </P>
      </Section>

      <Section id="authored" title="Per-event authored zones">
        <P>
          A timed event may carry <code>timeZone</code> — the zone it was
          authored in. When that disagrees with the zone the grid is drawn
          in, the event panel and the block&apos;s accessible name annotate
          it with the event&apos;s own clock:{" "}
          <code>&quot;9:00 AM – 10:00 AM GMT+1 · London&quot;</code>. The
          predicates and formatters behind that are exported —{" "}
          <code>isForeignZone</code>, <code>hasForeignZone</code>,{" "}
          <code>formatAuthoredTime</code>, <code>describeAuthoredZone</code>,{" "}
          <code>eventZoneNote</code> — and{" "}
          <code>describeAuthoredZone</code> returns <code>&quot;&quot;</code>{" "}
          when there is nothing to say.
        </P>
        <Callout>
          Duplicating an event (⌥-drag) keeps the original&apos;s authored{" "}
          <code>timeZone</code> — a copy of a Tokyo meeting is still a Tokyo
          meeting.
        </Callout>
      </Section>

      <Section id="pure-layer" title="The pure layer">
        <P>
          Every zone computation is exported from the package root. The
          interesting one is <code>instantFromWallClock</code>: the inverse
          of reading a clock is not a function, because a wall time can
          happen zero times (the spring-forward gap) or twice (the fall-back
          overlap). <code>resolveWallClock</code> reports which, and the{" "}
          <code>Disambiguation</code> policy says what to do — gap shifts
          forward past it, overlap takes the earlier.
        </P>
        <PropsTable
          caption="Export"
          rows={[
            ["wallClockIn / instantFromWallClock", "function", "Instant ↔ wall clock, both directions, DST-aware."],
            ["resolveWallClock", "function", <>Names a wall time&apos;s kind — unique, gap, or overlap — with the resolution policy on <code>Disambiguation</code>.</>],
            ["zonedDate / unzonedInstant", "function", <>The proxy <code>Date</code> whose local getters read another zone&apos;s clock, and the only correct way back.</>],
            ["zoneOffsetMinutes / zoneOffsetLabel / zoneAbbr / zoneLongName / zoneCityLabel", "function", "Offsets and labels for a zone at a given instant."],
            ["formatInstantInZone / formatInZone / hourLabel", "function", "Formatting in an explicit zone."],
            ["localZone / isValidTimeZone / coerceTimeZone / canonicalZone / sameZone", "function", "Zone identity and validation."],
            ["COMMON_ZONES / listCommonZones / listAllZones / searchZones", "data + functions", "Everything a zone picker needs."],
            ["displayDate / displayNow", "function", <>The display-zone bridge: a <code>Date</code> in display space, or now on the display zone&apos;s clock.</>],
          ]}
        />
        <Callout tone="warning">
          A proxy from <code>zonedDate</code> is not a moment —{" "}
          <code>proxy.getTime()</code> is meaningless. Feed proxies to
          wall-clock helpers; call <code>unzonedInstant(proxy, zone)</code>{" "}
          to get a real instant back.
        </Callout>
      </Section>

      <Pager slug="time-zones" />
    </DocPage>
  );
}
