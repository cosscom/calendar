import type { Metadata } from "next";
import Link from "next/link";

import { CodeBlock } from "@/components/docs/code-block";
import { DocDemo } from "@/components/docs/doc-demo";
import { Callout, DocPage, P, Pager, Section } from "@/components/docs/doc-kit";

export const metadata: Metadata = {
  title: "kloq — quick start",
  description: "A working calendar in one component: container, toolbar, defaults, and where to go next.",
};

export default function QuickStartPage() {
  return (
    <DocPage
      badge="Getting started"
      title="Quick start"
      lead={
        <>
          <code>&lt;Kloq&gt;</code> fills its container and renders no app
          bar of its own — the toolbar is a child you compose. With no props
          at all you get an uncontrolled week view, sample events, and
          localStorage persistence.
        </>
      }
    >
      <Section id="first-calendar" title="Your first calendar">
        <CodeBlock
          title="app/calendar.tsx"
          code={`import { Kloq } from "@/components/kloq";
import "@/components/kloq/styles/kloq.css";

export default function Calendar() {
  return (
    <div className="h-dvh">
      <Kloq>
        <Kloq.Toolbar />
      </Kloq>
    </div>
  );
}`}
        />
        <P>
          That is the whole program. This one is live — drag on empty grid to
          create, grab a block to move it, take an edge to resize, double-click
          for quick add, <code>⌘K</code> for the command palette:
        </P>
        <DocDemo height="30rem" toolbar />
        <Callout>
          The embedded demos on these pages run with{" "}
          <code>persistence=&#123;false&#125;</code> — nothing you do here is
          saved. Your app gets localStorage by default.
        </Callout>
      </Section>

      <Section id="what-just-happened" title="What's in the box">
        <P>
          The default calendar is deliberately complete: drag-to-create with
          snap magnetism, move with a welded pointer, resize with oversized
          hit zones, an all-day lane with mid-gesture promotion, undo/redo on{" "}
          <code>⌘Z</code>, a <code>⌘K</code> palette, keyboard navigation, a{" "}
          <code>?</code> shortcuts sheet, and ⌥D design mode. Everything else
          in these docs is about taking control of pieces of it.
        </P>
        <P>
          The free tier is the app, not the source: kloq.dev itself is a
          free calendar tool built on this exact component — sign up and use
          it daily, or open the{" "}
          <Link href="/demo" className="text-foreground underline">
            demo
          </Link>{" "}
          with no account at all. Buying the block is for putting the
          calendar in <em>your</em> product.
        </P>
      </Section>

      <Section id="the-container" title="The container is the contract">
        <P>
          <code>&lt;Kloq&gt;</code> is <code>h-full</code>: it renders into
          whatever box you give it and never reaches for the window. Give it
          a real height (<code>h-dvh</code>, a grid row, a flex column) or it
          will collapse to nothing — the one mistake everyone makes first.
          When its own box gets too narrow for a multi-column grid it
          collapses to a single-day view on its own; <code>responsive=&#123;false&#125;</code>{" "}
          opts out.
        </P>
      </Section>

      <Section id="next" title="Where to go next">
        <P>
          Feed it your own data on the events page, wire it to a backend with
          persistence and optimistic sync, restyle it with theming and slots
          — or open the playground and flip every prop with a knob.
        </P>
      </Section>

      <Pager slug="quick-start" />
    </DocPage>
  );
}
