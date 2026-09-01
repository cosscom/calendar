import type { ReactNode } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Reveal } from "@/components/landing/reveal";
import { Row, Section, SectionHead, Sheet } from "@/components/landing/section";
import { SiteFooter, SiteHeader } from "@/components/landing/site-chrome";
import { TOOLS, type Tool } from "@/lib/tools";

/**
 * The frame every tool page shares: hero, the tool itself, then the part that
 * turns a utility page into a doorway — what it is built from, and where the
 * same function is documented.
 */
export function ToolShell({ tool, children }: { tool: Tool; children: ReactNode }) {
  const others = TOOLS.filter((t) => t.slug !== tool.slug);

  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader />

      <main className="flex flex-1 flex-col">
        <section className="mt-8 sm:mt-12">
          <Sheet>
            <Row>
              <p className="landing-rise flex flex-wrap items-center gap-x-2 py-3 font-mono text-xs text-muted-foreground">
                <Link href="/tools" className="hover:text-foreground">
                  tools
                </Link>
                <span aria-hidden>·</span>
                <span className="text-foreground">free</span>
                <span aria-hidden>·</span>
                <span>no account, nothing leaves your browser</span>
              </p>
            </Row>
            <Row>
              <h1 className="landing-rise py-5 font-heading text-[clamp(1.9rem,4vw,3.25rem)] font-semibold leading-[1.04] tracking-[-0.03em] text-balance [animation-delay:80ms] sm:py-7">
                {tool.name}
              </h1>
            </Row>
            <Row>
              <p className="landing-rise max-w-3xl py-6 text-pretty text-lg text-muted-foreground [animation-delay:160ms]">
                {tool.lede}
              </p>
            </Row>
          </Sheet>
        </section>

        {/* the tool */}
        <Section>{children}</Section>

        <Section>
          <Reveal>
            <SectionHead
              index="—"
              label="where this comes from"
              title="It is one function out of a calendar."
              lede={`This page runs ${tool.built} — the same code that ships in kloq, not a re-implementation. Every interaction in the calendar is built to this standard, which is the whole pitch.`}
            />
          </Reveal>
          <Reveal delay={80}>
            <div className="mt-10 flex flex-wrap gap-3">
              <Button render={<Link href={tool.docs} />}>Read the docs</Button>
              <Button variant="outline" render={<Link href="/demo" />}>
                Try the calendar
              </Button>
              <Button variant="ghost" render={<Link href="/docs/installation" />}>
                npm install kloq
              </Button>
            </div>
          </Reveal>
        </Section>

        <Section>
          <Reveal>
            <SectionHead index="—" label="also free" title="The other four." />
          </Reveal>
          <div className="mt-10 grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2">
            {others.map((other) => (
              <Link
                key={other.slug}
                href={`/tools/${other.slug}`}
                className="flex h-full flex-col gap-2 bg-card p-6 transition-colors hover:bg-accent/40"
              >
                <h3 className="font-heading text-lg font-semibold tracking-tight text-balance">{other.name}</h3>
                <p className="text-pretty text-sm text-muted-foreground">{other.detail}</p>
              </Link>
            ))}
          </div>
        </Section>
      </main>

      <SiteFooter />
    </div>
  );
}
