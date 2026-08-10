import type { Metadata } from "next";

import { Kbd } from "@/components/ui/kbd";
import { CodeBlock } from "@/components/docs/code-block";
import { Callout, DocPage, P, Pager, PropsTable, Section } from "@/components/docs/doc-kit";

export const metadata: Metadata = {
  title: "kloq — quick add",
  description: "Natural-language event entry: parseQuickAdd, the grammar it understands, and the offsets that power the live underline.",
};

export default function QuickAddPage() {
  return (
    <DocPage
      badge="Interaction"
      title="Quick add"
      lead={
        <>
          One line of typing becomes a draft event.{" "}
          <code>parseQuickAdd(&quot;lunch with sam@acme.com tomorrow 1pm for
          90 minutes&quot;, now)</code> resolves the when, collects the
          attendees, and — the part that makes it feel magic rather than
          guessy — reports the exact source offsets of every phrase it
          consumed, so the input underlines what it understood as you type.
        </>
      }
    >
      <Section id="using" title="Using it">
        <P>
          Double-click empty grid (or press <Kbd>C</Kbd> for a new event at
          the next hour) and type. The parser also powers the{" "}
          <Kbd>⌘K</Kbd> palette&apos;s Quick add group. It&apos;s pure — no
          React, no DOM, not even an import — and exported for your own
          surfaces:
        </P>
        <CodeBlock
          code={`import { parseQuickAdd } from "@/components/kloq";

const r = parseQuickAdd("dinner @ Padella friday 7pm", new Date());
// r.title       → "dinner"
// r.start/r.end → Friday 19:00–19:30 (local time)
// r.location    → "Padella"
// r.confidence  → "full"
// r.tokens      → the claimed spans, sorted by source offset`}
        />
        <P>
          <code>now</code> is a parameter on purpose — nothing inside calls{" "}
          <code>new Date()</code>, so every relative phrase resolves against
          the caller&apos;s clock and the whole thing is deterministic and
          testable. All arithmetic is local-time through the{" "}
          <code>Date</code> constructor&apos;s overflow, which is what keeps
          it correct across DST in every zone.
        </P>
      </Section>

      <Section id="grammar" title="What it understands">
        <PropsTable
          caption="Input"
          rows={[
            ["standup tomorrow 2pm", "date + time", "Tomorrow 14:00–14:30 — a lone start defaults to 30 minutes."],
            ["review 1-2pm", "range", "13:00–14:00 — the meridiem is borrowed leftwards across the dash."],
            ["call from 2 to 4", "range", "14:00–16:00 — bare hours read via the afternoon heuristic; from/to, until, till, dashes all work."],
            ["party tomorrow 9pm to midnight", "cross-midnight", "The end carries onto the next day rather than inverting."],
            ["deep work for 90 minutes at 2pm", "duration", <>14:00–15:30. <code>for 30min</code>, <code>for 1h</code>, <code>for half an hour</code>, fractional hours, and bare adjectival durations (<code>45min gym</code>) all parse.</>],
            ["gym tomorrow morning for 45 mins", "part of day", "morning / afternoon / evening / tonight supply the hour."],
            ["coffee next friday", "weekday", <>A bare weekday resolves forwards (today counts); <code>next friday</code> is always exactly a week past the bare reading, so the two can never collide.</>],
            ["offsite all day on 12 Aug", "all-day", <>Explicit <code>all day</code>, or any date with no time. Ordinals, month names, numeric dates (<code>12/08</code>, month-first by default) and years all parse.</>],
            ["dinner @ Padella", "location", <><code>at</code> / <code>@</code> + a venue. <code>at 3pm</code> is never stolen — the time pass claims ranges first.</>],
            ["lunch with sam@acme.com", "attendees", <>Bare emails anywhere, deduped case-insensitively; a leading <code>with</code> / <code>w/</code> is swallowed.</>],
          ]}
        />
        <P>
          Passes run in one fixed left-to-right claim table, and each may
          only claim source ranges no earlier pass took — how{" "}
          <code>at 3pm</code> beats the location rule, and how an email that
          happens to contain <code>3pm</code> is never read as a time. A
          time that already passed today rolls to tomorrow — unless a day
          was named, in which case you said what you meant. What isn&apos;t
          recognised stays in the title, casing and punctuation intact.
        </P>
      </Section>

      <Section id="result" title="The result">
        <PropsTable
          caption="Field"
          rows={[
            ["title", "string", "The input with every consumed phrase stripped and the seams tidied."],
            ["start / end", "Date | null", "null only for blank input — otherwise there is always a usable draft."],
            ["allDay / durationMin", "boolean / number | null", "durationMin is null for all-day."],
            ["attendees / location", "string[] / string | null", "Bare emails in order; the first venue."],
            ["confidence", "\"none\" | \"partial\" | \"full\"", "none: treat the whole string as a title. full: a day and a time (or an explicit all-day) both landed."],
            ["tokens", "QuickAddToken[]", "Every claimed span — text, [start, end) offsets, kind: date | time | duration | location | attendee."],
          ]}
        />
        <P>
          Options: <code>dateOrder</code> (&quot;month-first&quot; default;
          either way an unambiguous half wins) and{" "}
          <code>defaultDurationMin</code> (default 30, matching
          quick-create).
        </P>
      </Section>

      <Section id="preview" title="Building the preview UI">
        <P>
          The view half is exported too. <code>highlightSegments</code>{" "}
          interleaves the input with its tokens — concatenating every
          segment&apos;s text reproduces the input exactly, the property the
          caret-aligned underline overlay depends on.{" "}
          <code>quickAddPreview</code> folds a result into one renderable
          line: the title (never blank — <code>UNTITLED</code> covers an
          all-metadata input), the resolved when, and chips for location and
          attendees.
        </P>
        <Callout>
          The parser guarantees tokens are sorted, disjoint, in bounds, and
          that <code>input.slice(t.start, t.end) === t.text</code> — so the
          underline can never highlight the wrong <code>at</code>.
        </Callout>
      </Section>

      <Pager slug="quick-add" />
    </DocPage>
  );
}
