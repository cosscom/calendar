import type { Metadata } from "next";

import { CodeBlock } from "@/components/docs/code-block";
import { Callout, DocPage, P, Pager, PropsTable, Section } from "@/components/docs/doc-kit";

export const metadata: Metadata = {
  title: "kloq — events",
  description: "CalEvent: the discriminated union on allDay, real instants, colors, attendees, and every optional field.",
};

export default function EventsPage() {
  return (
    <DocPage
      badge="Core concepts"
      title="Events"
      lead={
        <>
          A <code>CalEvent</code> is a discriminated union on{" "}
          <code>allDay</code>. Timed events carry offset-qualified instants;
          all-day events carry date-only instants with an exclusive end — the
          RFC 5545 conventions, so events round-trip to real calendars
          without translation.
        </>
      }
    >
      <Section id="shape" title="The two shapes">
        <CodeBlock
          code={`import type { CalEvent } from "@/components/kloq";

const events: CalEvent[] = [
  {
    id: "1",
    title: "Deep work",
    start: "2026-08-05T10:00:00+01:00", // offset-qualified instant
    end: "2026-08-05T11:30:00+01:00",
    color: "blue",
  },
  {
    id: "2",
    title: "OOO — Croatia",
    allDay: true,
    start: "2026-08-06", // date-only instant
    end: "2026-08-08",   // EXCLUSIVE: covers the 6th and 7th
  },
];`}
        />
        <P>
          The union means the compiler enforces the difference: a timed event
          cannot carry date-only strings, and an all-day event cannot carry
          clock times. <code>end</code> on an all-day event is exclusive —
          the same convention RFC 5545 uses for a date-only{" "}
          <code>DTEND</code> — so a one-day event ends on the <em>next</em>{" "}
          date.
        </P>
        <Callout>
          Instants are strings, not <code>Date</code>s, because a{" "}
          <code>Date</code> cannot say which zone it was authored in. Helpers
          like <code>instantAt</code>, <code>parseInstant</code>,{" "}
          <code>instantPlus</code> and <code>toDateOnlyString</code> are
          exported for building them.
        </Callout>
      </Section>

      <Section id="color" title="Color is optional on purpose">
        <P>
          <code>color</code> is one of five palette keys —{" "}
          <code>&quot;blue&quot; | &quot;violet&quot; | &quot;emerald&quot; |
          &quot;amber&quot; | &quot;rose&quot;</code> — and an event with no
          color of its own takes its calendar&apos;s
          (<code>resolveEventColor</code>). An event that names a color keeps
          it wherever it moves. That absence-means-inherit rule is how a
          source calendar&apos;s color tints everything nobody colored by
          hand; <code>DEFAULT_EVENT_COLOR</code> is what an event with
          neither is drawn in.
        </P>
      </Section>

      <Section id="fields" title="Every optional field">
        <PropsTable
          caption="Field"
          rows={[
            ["description", "string", "Free text, shown in the event panel."],
            ["location", "string", <>A room, an address, &quot;Zoom&quot;.</>],
            ["meetingUrl", "string", "Video-call link; rendered as a Join affordance."],
            ["attendees", "Attendee[]", <>Invitees in insertion order; <code>email</code> is the dedupe key. Helpers: <code>addAttendee</code>, <code>removeAttendee</code>, <code>summarize</code>, <code>initialsFor</code>.</>],
            ["organizer", "string", <>RFC 5545 <code>ORGANIZER</code> as a bare address — its own field, never inferred from the attendee list.</>],
            ["reminders", "Reminder[]", <>Alerts as offsets from the start. kloq stores them; delivery is the host&apos;s job.</>],
            ["busy", "boolean", <>Free/busy. Absent means busy — <code>isBusy</code> encodes that default.</>],
            ["readOnly", "boolean", "The event can't be edited, moved, resized or deleted from the UI."],
            ["calendarId", "string", "The source calendar the event belongs to."],
            ["rrule", "string", <>RFC 5545 <code>RRULE</code> value without the prefix — see the recurrence page.</>],
            ["timeZone", "string", "The zone the event was authored in — see the time-zones page."],
          ]}
        />
      </Section>

      <Section id="attendees-rsvp" title="Attendees and RSVP">
        <P>
          Pass <code>currentUserEmail</code> on <code>&lt;Kloq&gt;</code> and
          the event panel grows an RSVP control whenever that address is
          actually on the invite; conflict detection starts answering
          &quot;does this clash <em>for me</em>&quot; instead of &quot;do
          these two overlap&quot;; and{" "}
          <code>showDeclinedEvents=&#123;false&#125;</code> filters events
          you have declined out of every surface — still in the store, still
          findable in ⌘K search, just not on your calendar.
        </P>
        <CodeBlock
          code={`<Kloq
  currentUserEmail="ada@example.com"
  showDeclinedEvents={false}
/>`}
        />
      </Section>

      <Section id="placed" title="CalEvent vs PlacedEvent">
        <P>
          Slots never receive a raw <code>CalEvent</code> — they receive a{" "}
          <code>PlacedEvent</code>: the event projected into the current
          view&apos;s column/minute space, carrying a branded{" "}
          <code>PlacementId</code>. For a recurring event the two differ (one
          stored master, many placed instances); <code>masterIdOf</code> is
          the bridge back to the store id. Segment predicates{" "}
          <code>continuesBefore</code> / <code>continuesAfter</code> tell a
          custom block to square off the cut edge of a cross-midnight event.
        </P>
      </Section>

      <Pager slug="events" />
    </DocPage>
  );
}
