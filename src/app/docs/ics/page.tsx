import type { Metadata } from "next";

import { CodeBlock } from "@/components/docs/code-block";
import { Callout, DocPage, P, Pager, PropsTable, Section } from "@/components/docs/doc-kit";

export const metadata: Metadata = {
  title: "kloq — ICS import & export",
  description: "toICS and downloadICS out, parseICS in — RFC 5545 both directions, pure, and never throwing.",
};

export default function IcsPage() {
  return (
    <DocPage
      badge="Advanced"
      title="ICS import & export"
      lead={
        <>
          RFC 5545 in both directions: <code>toICS</code> /{" "}
          <code>downloadICS</code> serialize an event out,{" "}
          <code>parseICS</code> brings a calendar in. Both sides are pure,
          neither throws on user input, and import reports every line it had
          to drop instead of losing data silently.
        </>
      }
    >
      <Section id="export" title="Export">
        <CodeBlock
          code={`import { toICS, downloadICS } from "@/components/kloq";

// in a slot or event-panel override — placed is a PlacedEvent
const text = toICS(placed, { prodId: "acme-cal" }); // full VCALENDAR string
downloadICS(placed);                                 // browser download, "deep-work.ics"`}
        />
        <P>
          <code>toICS</code> takes a <code>PlacedEvent</code> — what every
          caller (the panel, the context menu) is actually holding — but
          reads the dates off <code>event.source</code>, the store event. A
          placement is clamped to the visible view; the export must not be,
          so a cross-midnight event exports its true end even though the
          grid drew it stopping at 24:00.
        </P>
        <P>
          The whole model goes out: <code>SUMMARY</code>,{" "}
          <code>DESCRIPTION</code>, <code>LOCATION</code>,{" "}
          <code>URL</code> for <code>meetingUrl</code>,{" "}
          <code>RRULE</code>, <code>TRANSP:TRANSPARENT</code> for{" "}
          <code>busy: false</code>, <code>ORGANIZER</code>, and one{" "}
          <code>ATTENDEE</code> line per invitee with <code>CN</code>,{" "}
          <code>ROLE</code> and <code>PARTSTAT</code> mapped from the
          attendee&apos;s status. All-day events use date-only values with
          the exclusive <code>DTEND</code> the spec requires — exactly how{" "}
          <code>CalEvent</code> already stores them. Output is CRLF-joined,
          text-escaped, and folded to 75 octets per line, multi-byte safe.
        </P>
        <Callout>
          Timed events are emitted as <em>floating</em> local time — no{" "}
          <code>Z</code>, no <code>TZID</code>. When per-event authored
          zones are honoured in export, <code>TZID</code> lands here.
        </Callout>
      </Section>

      <Section id="import" title="Import">
        <P>
          <code>parseICS</code> is the inverse: hand it the text of an{" "}
          <code>.ics</code> file and it returns events plus a full account
          of anything it could not keep.
        </P>
        <CodeBlock
          code={`import { parseICS, type ICSImportResult } from "@/components/kloq";

const result: ICSImportResult = parseICS(fileText);
result.events;   // CalEvent[] — ready for the store
result.skipped;  // ICSSkip[] — every dropped component, with a reason
result.warnings; // ICSSkip[] — kept, but approximated (today: TZID)`}
        />
        <P>
          The lower layers are exported for anyone building richer
          tooling: <code>unfoldICS</code> (line unfolding),{" "}
          <code>parseContentLine</code> (name/params/value),{" "}
          <code>unescapeText</code>, <code>parseICSDateValue</code> and{" "}
          <code>parseICSDuration</code>. Import reads every property export
          writes, so export → import is lossless in both directions.
        </P>
      </Section>

      <Section id="clipboard" title="Copy & paste speaks ICS too">
        <P>
          The clipboard layer reuses the same format:{" "}
          <code>eventsToICS</code> / <code>eventsToText</code> build the
          payload, <code>looksLikeICS</code> sniffs one,{" "}
          <code>parseClipboardEvents</code> reads it back, and{" "}
          <code>rebaseEvents</code> re-anchors pasted events onto the
          target day. Copying events in kloq and pasting into any calendar
          app that accepts ICS — or the reverse — falls out of that.
        </P>
      </Section>

      <Section id="exports" title="Exports">
        <PropsTable
          caption="Export"
          rows={[
            ["toICS(event, opts?)", "(PlacedEvent, ToICSOptions?) => string", <>Full <code>VCALENDAR</code> text. <code>opts.prodId</code> sets the <code>PRODID</code> owner.</>],
            ["downloadICS(event, opts?)", "(PlacedEvent, ToICSOptions?) => void", "Browser download of the same, named from the title."],
            ["parseICS(text, opts?)", "(string, ICSImportOptions?) => ICSImportResult", <>Events in, skips reported. Never throws.</>],
            ["unfoldICS / parseContentLine / unescapeText", "functions", "The structural layer under parseICS."],
            ["parseICSDateValue / parseICSDuration", "functions", <>RFC 5545 date/date-time and <code>DURATION</code> values.</>],
          ]}
        />
      </Section>

      <Pager slug="ics" />
    </DocPage>
  );
}
