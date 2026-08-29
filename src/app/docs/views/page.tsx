import type { Metadata } from "next";

import { CodeBlock } from "@/components/docs/code-block";
import { Callout, DocPage, P, Pager, PropsTable, Section } from "@/components/docs/doc-kit";
import { KloqPlayground, type Knob } from "@/components/docs/playground";

export const metadata: Metadata = {
  title: "kloq — views & navigation",
  description: "Day, week, n-day, month, agenda, year — what each shows, what prev/next step by, and the responsive collapse.",
};

const KNOBS: Knob[] = [
  {
    kind: "select",
    prop: "defaultView",
    options: [
      { label: "day", value: "day" },
      { label: "week", value: "week" },
      { label: "3-day", value: 3 },
      { label: "5-day", value: 5 },
      { label: "month", value: "month" },
      { label: "agenda", value: "agenda" },
      { label: "year", value: "year" },
    ],
    defaultValue: "week",
  },
  {
    kind: "select",
    prop: "weekStartsOn",
    options: [
      { label: "Monday", value: 1 },
      { label: "Sunday", value: 0 },
      { label: "Saturday", value: 6 },
    ],
    defaultValue: 1,
  },
  { kind: "boolean", prop: "showWeekNumbers", defaultValue: false, hint: "ISO weeks; time-grid views only" },
];

export default function ViewsPage() {
  return (
    <DocPage
      badge="Core concepts"
      title="Views & navigation"
      lead={
        <>
          Six view shapes — day, n-day, week, month, agenda, year — behind
          one prop. <code>KloqView</code> is a string name or a number: pass{" "}
          <code>3</code> and you have a 3-day view, up to 14. Switching
          animates: events shared across views FLIP to their new columns
          rather than teleporting.
        </>
      }
    >
      <Section id="try" title="Try them">
        <KloqPlayground knobs={KNOBS} toolbar height="30rem" />
      </Section>

      <Section id="shapes" title="The six shapes">
        <PropsTable
          caption="View"
          rows={[
            ["\"day\"", "time grid", "One column, full drag engine."],
            ["2–14", "time grid", <>The n-day view. <code>2</code> is the floor because a 1-day n-view is just <code>&quot;day&quot;</code>; 14 the ceiling.</>],
            ["\"week\"", "time grid", <>Seven columns, first one set by <code>weekStartsOn</code> (0 = Sunday … 6 = Saturday; default Monday).</>],
            ["\"month\"", "month cells", "Always 6 rows of 7 — a stable height beats a jumping one. Neighbouring-month days render dimmed."],
            ["\"agenda\"", "list", "A 30-day rolling list from the anchor date."],
            ["\"year\"", "heat map", "Twelve mini-month grids for the anchor's calendar year."],
          ]}
        />
        <P>
          Only the time-grid shapes — day, n-day, week — draw the scrollable
          hour grid, and with it the all-day lane, the now-line and the drag
          engine. Month and agenda are selection-and-navigation surfaces;
          drags there are deliberately not a thing.
        </P>
      </Section>

      <Section id="stepping" title="What ‹ › step by">
        <P>
          A step moves by the view&apos;s own unit: a day in day view, n
          days in an n-day view (pages tile rather than overlap), a week in
          week view, a <em>calendar</em> month in month view, 30 days in
          agenda, a year in year view. Adding 30 days to a month view would
          drift off the 1st within a year — so a month anchor is normalised
          to the 1st, and a year anchor to 1 January, where stepping cannot
          overflow. All of this is pure and exported, so a custom toolbar
          can reuse it instead of reimplementing it:
        </P>
        <CodeBlock
          code={`import { stepAnchor, todayAnchor, formatViewTitle, resolveView } from "@/components/kloq";

const next = stepAnchor("month", date, 1);   // the 1st of next month
const today = todayAnchor("month");          // "this month", not "today"
const view = resolveView("week", 1, date);   // ViewDescriptor: days, todayIndex…
const title = formatViewTitle(view);         // "Feb – Mar 2026"`}
        />
        <P>
          <code>formatViewTitle</code> collapses the parts the two ends of a
          span share: same month → <code>February 2026</code>, same year →{" "}
          <code>Feb – Mar 2026</code>, spanning years →{" "}
          <code>Dec 2025 – Jan 2026</code>. And what the <em>arrow keys</em>{" "}
          move by is its own prop: <code>navigationKeys=&quot;range&quot;</code>{" "}
          (default) pages like the chevrons; <code>&quot;day&quot;</code>{" "}
          makes ←/→ a cursor that always moves one day.{" "}
          <code>PageUp</code>/<code>PageDown</code> always page — they mean
          &quot;page&quot; everywhere else on the web.
        </P>
      </Section>

      <Section id="responsive" title="The responsive collapse">
        <P>
          A seven-column week squeezed into 360px is unusable — a column is
          ~43px, narrower than a fingertip. So below 640px of the{" "}
          <em>component&apos;s own box</em> (a ResizeObserver, not a media
          query — a 400px calendar in a desktop sidebar is narrow no matter
          the viewport) the time-grid views collapse to a single day, the
          month draws a dot per event instead of titled chips, and the year
          becomes a month. Between 640px and 900px a week squeezes to three
          days instead. On by default; <code>responsive=&#123;false&#125;</code>{" "}
          opts out, and <code>responsive=&#123;&#123; breakpoint, mediumBreakpoint, mediumDays, collapseTo &#125;&#125;</code>{" "}
          tunes the tiers.
        </P>
        <Callout>
          The collapse never rewrites a controlled <code>view</code>. Your
          prop is the <em>intent</em>; what renders is the{" "}
          <em>effective</em> view, derived from intent + width, reported
          through <code>onViewChange</code> so your switcher can follow —
          and the pre-collapse intent is requested back when the box widens.
          A host that ignores the callbacks still renders correctly.
        </Callout>
      </Section>

      <Section id="week-numbers" title="ISO week numbers">
        <P>
          <code>showWeekNumbers</code> puts ISO 8601 week numbers in the
          time grid&apos;s gutter corner. ISO, deliberately: weeks start on
          Monday, week 1 is the week containing the year&apos;s first
          Thursday, and late December can be week 1 of the <em>next</em>{" "}
          year. That is what every European calendar, payroll system and
          sprint board means by &quot;week 32&quot;, and a home-grown{" "}
          <code>ceil(dayOfYear / 7)</code> disagrees with all of them for a
          few days each year, silently. It is independent of{" "}
          <code>weekStartsOn</code> on purpose, and <code>isoWeek</code> /{" "}
          <code>isoWeekYear</code> are exported for your own chrome.
        </P>
      </Section>

      <Pager slug="views" />
    </DocPage>
  );
}
