import type { Metadata } from "next";

import { CodeBlock } from "@/components/docs/code-block";
import { Callout, DocPage, P, Pager, PropsTable, Section } from "@/components/docs/doc-kit";

export const metadata: Metadata = {
  title: "kloq — slots",
  description: "Six swappable visual pieces with typed contracts. The engine, grid math and craft-bus stay fixed; overrides plug into them.",
};

export default function SlotsPage() {
  return (
    <DocPage
      badge="Customization"
      title="Slots"
      lead={
        <>
          Every visual piece of the calendar can be swapped via{" "}
          <code>components</code>. The engine, grid math, and craft-bus stay
          fixed; overrides plug into them through typed contracts — honor a
          contract and a custom component inherits the full interaction
          model for free.
        </>
      }
    >
      <Section id="the-six" title="The six slots">
        <PropsTable
          caption="Slot"
          rows={[
            ["EventBlock", "EventBlockProps", "A timed event on the grid — the thing you drag, resize and select."],
            ["AllDayChip", "AllDayChipProps", "A multi-day chip in the all-day lane, with horizontal resize."],
            ["EventPanel", "EventPanelProps", "The editor anchored beside the selected block; follows it per-frame."],
            ["TimeGutter", "TimeGutterProps", "The hour axis. Receives the engine's px↔time mapping."],
            ["DayHeader", "DayHeaderProps", "One column header: date, short name, today marker."],
            ["NowIndicator", "NowIndicatorProps", "The now-line, drawn in the display zone's clock."],
          ]}
        />
        <CodeBlock
          code={`import { Kloq, DEFAULT_COMPONENTS, type TimeGutterProps } from "@/components/kloq";

function MyGutter(props: TimeGutterProps) {
  return <DEFAULT_COMPONENTS.TimeGutter {...props} />; // wrap, tweak, or replace
}

<Kloq components={{ TimeGutter: MyGutter }} />`}
        />
        <P>
          <code>DEFAULT_COMPONENTS</code> exports the originals, so an
          override can <em>wrap</em> instead of replace — render the default
          inside your component, add what you need around it, and forward
          the props untouched.
        </P>
      </Section>

      <Section id="engine-contract" title="The engine contract">
        <P>
          The drag engine writes transforms straight to DOM nodes and never
          re-derives geometry from React — which is why the interactive
          slots carry imperative obligations. A custom{" "}
          <code>EventBlock</code> must: spread{" "}
          <code>data-cal-event=&#123;event.id&#125;</code> on its root,
          register that root via <code>registerNode(id, node)</code>,
          forward pointerdown via <code>onPointerDown(e, event)</code>, keep
          a <code>[data-slot=&quot;event-time&quot;]</code> text node for
          live label updates mid-drag, and mark its resize zones with{" "}
          <code>data-resize-edge=&quot;start&quot; | &quot;end&quot;</code>.
          A custom <code>AllDayChip</code> is the horizontal twin:{" "}
          <code>data-lane-edge=&quot;left&quot; | &quot;right&quot;</code>{" "}
          for resize, plus the same registration and forwarding.
        </P>
        <Callout tone="warning">
          Skip the contract and the physics break — the weld, the snap
          magnetism, the settle springs all address the registered node.
          Honor it and they all just work on whatever you render.
        </Callout>
      </Section>

      <Section id="worked-example" title="A worked example: custom EventBlock">
        <CodeBlock
          title="my-event-block.tsx"
          code={`import {
  continuesAfter,
  continuesBefore,
  type EventBlockProps,
} from "@/components/kloq";

export function MyEventBlock({
  event,
  layout,
  selected,
  registerNode,
  onPointerDown,
}: EventBlockProps) {
  // a cross-midnight event renders one block per day; square off cut edges
  const cutTop = continuesBefore(event);
  const cutBottom = continuesAfter(event);

  return (
    <div
      data-cal-event={event.id}
      ref={(node) => registerNode(event.id, node)}
      onPointerDown={(e) => onPointerDown(e, event)}
      className={selected ? "my-block my-block--selected" : "my-block"}
      style={{
        // square off the cut edge of a cross-midnight segment
        borderTopLeftRadius: cutTop ? 0 : undefined,
        borderTopRightRadius: cutTop ? 0 : undefined,
        borderBottomLeftRadius: cutBottom ? 0 : undefined,
        borderBottomRightRadius: cutBottom ? 0 : undefined,
      }}
    >
      <div data-resize-edge="start" className="my-resize-zone-top" />
      <span className="my-title">{event.title || "Untitled"}</span>
      <span data-slot="event-time" />
      <div data-resize-edge="end" className="my-resize-zone-bottom" />
    </div>
  );
}`}
        />
        <P>
          The block receives a <code>PlacedEvent</code>, not a raw{" "}
          <code>CalEvent</code>: the stored event projected into the current
          view&apos;s column/minute space. <code>dayIndex</code> is a{" "}
          <em>visible column</em>, not a weekday — which is why the props
          include <code>dayNamesShort</code> per visible column, so an
          accessible name announces the right day in a Sunday-start week or
          an n-day view. <code>continuesBefore</code> /{" "}
          <code>continuesAfter</code> are the segment predicates for
          cross-midnight events, which draw as one block per day.
        </P>
      </Section>

      <Section id="gutter-example" title="A real gutter: two zones on one axis">
        <P>
          <code>TimeGutterProps</code> hands in <code>minutesToPx</code> —{" "}
          <em>the</em> px↔time mapping, already accounting for a clipped day
          range (with <code>dayStartHour: 7</code>,{" "}
          <code>minutesToPx(7 * 60)</code> is 0). Labels must be positioned
          with it, never a re-derived scale, so a custom gutter cannot drift
          from the engine&apos;s math. The kloq.dev demo ships a two-column
          local + UTC gutter built exactly this way:
        </P>
        <CodeBlock
          title="dual-tz-gutter.tsx"
          code={`import type { TimeGutterProps } from "@/components/kloq";

export function DualTZGutter({
  minutesToPx,
  startHour,
  endHour,
  height,
}: TimeGutterProps) {
  const offset = Math.round(new Date().getTimezoneOffset() / 60);
  const hours: number[] = [];
  for (let h = Math.max(1, startHour); h < endHour; h++) hours.push(h);

  return (
    <div aria-hidden className="relative w-24 shrink-0" style={{ height }}>
      {hours.map((hour) => (
        <span
          key={hour}
          className="absolute inset-x-0 flex -translate-y-1/2 justify-between px-2 text-[11px]"
          style={{ top: minutesToPx(hour * 60) }}
        >
          <span>{fmtHour(hour + offset)}</span>
          <span>{fmtHour(hour)}</span>
        </span>
      ))}
    </div>
  );
}`}
        />
        <P>
          The props also carry <code>formatHour</code> — a label formatter
          honoring the calendar&apos;s <code>locale</code> /{" "}
          <code>hour12</code> — and <code>day</code>, the display-zone date
          this axis represents. A second-zone gutter cannot be correct
          without the date: whether London reads GMT or BST depends on it,
          and the answer changes mid-week twice a year.
        </P>
      </Section>

      <Section id="panel" title="The event panel slot">
        <P>
          <code>EventPanelProps</code> receives the selected placement as a{" "}
          <code>PlacedOccurrence</code> — the one surface that must tell an{" "}
          <em>instance</em> from an event. <code>event.id</code> is the
          placement key, <code>event.source.id</code> is what the store is
          keyed by, and <code>event.occurrence</code> says which instance of
          a series this is; a custom slot typed with plain{" "}
          <code>PlacedEvent</code> still fits. The panel also gets{" "}
          <code>getAnchor</code> (the block&apos;s live DOM node, so the
          panel can follow it per-frame during drags), <code>isNew</code>{" "}
          (true right after drag-create — focus and select the title), and
          an <code>onCancel</code> distinct from <code>onClose</code>:
          Escape abandons a just-created event entirely rather than
          confirming it.
        </P>
      </Section>

      <Pager slug="slots" />
    </DocPage>
  );
}
