import type { Metadata } from "next";
import Link from "next/link";

import { CodeBlock } from "@/components/docs/code-block";
import { DOCS_NAV, docHref } from "@/components/docs/docs-nav";
import { Callout, DocPage, P, Pager, Section } from "@/components/docs/doc-kit";

export const metadata: Metadata = {
  title: "kloq — docs",
  description:
    "Everything on kloq.dev is one React component. The manual: install, events, sync, chrome, themes, slots, and the shadcn registry.",
};

export default function DocsOverviewPage() {
  return (
    <DocPage
      badge="Docs · kloq v0.1"
      title="The component manual."
      lead={
        <>
          Everything on kloq.dev is one React component — <code>&lt;Kloq&gt;</code>,
          shipped through the shadcn registry as source you own. It renders
          no chrome of its own, persists wherever you tell it to, and keeps
          the springs no matter what you swap.
        </>
      }
    >
      <Section id="one-minute" title="The one-minute version">
        <P>
          Install the package, import the stylesheet once, give the component
          a sized container. With no props you get an uncontrolled week view
          with sample events and localStorage persistence.
        </P>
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
          From there, everything is progressive: hand it{" "}
          <code>events</code> to control the store, <code>onCommit</code> to
          sync optimistically, <code>components</code> to swap any visual
          piece, and <code>@/components/kloq/lib/themes</code> to restyle all of it.
        </P>
        <Callout>
          Press <code>⌥D</code> in any kloq calendar — including the ones
          embedded in these docs — for design mode: annotation pins, live
          computed-style inspect, and a frame-by-frame drag inspector.
        </Callout>
      </Section>

      <Section id="ways-to-get-it" title="How you get kloq">
        <P>
          <strong>The shadcn registry</strong> is the only distribution:
          there is no npm package. <code>npx shadcn add @kloq/kloq</code>{" "}
          copies the whole calendar into your repo as source you own — the
          entire thing is a pro block, with add-on blocks beside it.{" "}
          <strong>The hosted app</strong> at{" "}
          <Link href="/" className="text-foreground underline">
            kloq.dev
          </Link>{" "}
          is the same component wired to real calendar accounts — free to
          use, and the easiest way to feel the springs before buying the
          source.
        </P>
      </Section>

      <Section id="contents" title="Everything in here">
        <div className="grid gap-6 sm:grid-cols-2">
          {DOCS_NAV.map((group) => (
            <div key={group.label} className="rounded-xl border p-5">
              <p className="text-xs font-medium text-muted-foreground">
                {group.label}
              </p>
              <ul role="list" className="mt-3 flex flex-col gap-2">
                {group.pages
                  .filter((p) => p.slug !== "")
                  .map((page) => (
                    <li key={page.slug}>
                      <Link
                        href={docHref(page.slug)}
                        className="group block text-sm"
                      >
                        <span className="font-medium group-hover:underline">
                          {page.title}
                        </span>
                        <span className="block text-muted-foreground">
                          {page.description}
                        </span>
                      </Link>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </div>
      </Section>

      <Pager slug="" />
    </DocPage>
  );
}
