import type { Metadata } from "next";

import { CodeBlock } from "@/components/docs/code-block";
import { Callout, DocPage, P, Pager, PropsTable, Section } from "@/components/docs/doc-kit";

export const metadata: Metadata = {
  title: "kloq — controlled state",
  description: "view, date and events as controlled or uncontrolled props, plus onRangeChange and controlled undo/redo.",
};

export default function ControlledStatePage() {
  return (
    <DocPage
      badge="Core concepts"
      title="Controlled state"
      lead={
        <>
          Three pieces of state follow the standard React convention:{" "}
          <code>view</code>, <code>date</code> and <code>events</code>.
          Provide the prop and it is authoritative; omit it and the component
          owns it, starting from its <code>default*</code> twin. The change
          callbacks fire either way.
        </>
      }
    >
      <Section id="view-date" title="view and date">
        <P>
          When <code>view</code> is set, the in-app switcher and ⌘K only{" "}
          <em>request</em> a change through <code>onViewChange</code> —
          nothing moves until you pass a new value. <code>date</code> works
          identically: prev/next, Today, ⌘K jump-to-day and the arrow keys
          all report through <code>onDateChange</code> and change nothing on
          their own.
        </P>
        <CodeBlock
          title="app/calendar.tsx"
          code={`const [view, setView] = useState<KloqView>("week");
const [date, setDate] = useState(() => new Date());

<Kloq
  view={view}
  onViewChange={setView}
  date={date}
  onDateChange={setDate}
/>`}
        />
        <P>
          <code>KloqView</code> is{" "}
          <code>&quot;day&quot; | &quot;week&quot; | &quot;month&quot; |
          &quot;agenda&quot; | &quot;year&quot;</code> or an n-day span
          (2–14). One nuance: the responsive collapse never rewrites your
          controlled <code>view</code> — your prop is the <em>intent</em>,
          the collapse is derived, reported through{" "}
          <code>onViewChange</code>, and undone when the box widens.
        </P>
      </Section>

      <Section id="events" title="events">
        <P>
          Providing <code>events</code> switches the internal store off
          entirely — no seeds, no persistence, no built-in history. Every
          committed interaction arrives as a full next array through{" "}
          <code>onEventsChange</code>; you store it wherever your state
          lives.
        </P>
        <CodeBlock
          code={`const [events, setEvents] = useState<CalEvent[]>(initial);

<Kloq events={events} onEventsChange={setEvents} />`}
        />
        <Callout>
          Controlled <code>events</code> and the <code>persistence</code>{" "}
          prop are mutually exclusive by construction — persistence belongs
          to the internal store, and a controlled component has none. For a
          backend, pair controlled events with <code>onCommit</code> (next
          page) or keep the store uncontrolled and hand it an adapter.
        </Callout>
      </Section>

      <Section id="range" title="onRangeChange — what to fetch">
        <P>
          <code>onRangeChange(start, end)</code> reports the visible range as{" "}
          <code>[start, end)</code>, <code>end</code> being midnight after
          the last visible day. It fires once on mount and then on every view
          or date change — exactly the signal a host with a real backend
          needs to know what to fetch. <code>rangePadding</code> widens what
          it reports by N days (or <code>{"{ before, after }"}</code>), so
          each fetch already covers the next page and stepping into it never
          shows a stale one.
        </P>
        <CodeBlock
          code={`<Kloq
  events={events}
  onEventsChange={setEvents}
  onRangeChange={(start, end) => {
    fetchEvents(start, end).then(setEvents);
  }}
/>`}
        />
      </Section>

      <Section id="undo" title="Controlled undo/redo">
        <P>
          Uncontrolled, history is built in: <code>⌘Z</code> /{" "}
          <code>⇧⌘Z</code> just work, animated. Controlled, the component
          cannot know what &quot;undo&quot; means in your store — provide{" "}
          <code>onUndo</code> / <code>onRedo</code> and the same keys call
          them instead.
        </P>
      </Section>

      <Section id="summary" title="The full table">
        <PropsTable
          rows={[
            ["view / defaultView / onViewChange", "KloqView", "The current view. Controlled when view is set."],
            ["date / defaultDate / onDateChange", "Date", "The anchor date. Controlled when date is set."],
            ["events / defaultEvents / onEventsChange", "CalEvent[]", "The store. Controlled when events is set — persistence off."],
            ["onRangeChange", "(start: Date, end: Date) => void", "Visible [start, end); fires on mount and every view/date change."],
            ["rangePadding", "number | { before, after }", "Days to widen the reported range by, so a fetch prefetches the neighbouring page. Default 0."],
            ["onUndo / onRedo", "() => void", "⌘Z/⇧⌘Z targets in controlled mode; ignored when uncontrolled."],
          ]}
        />
      </Section>

      <Pager slug="controlled-state" />
    </DocPage>
  );
}
