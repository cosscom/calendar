import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PlanCopy } from "@/components/landing/plan-copy";
import { Reveal } from "@/components/landing/reveal";
import { Row, Section, SectionHead, Sheet } from "@/components/landing/section";
import { SiteFooter, SiteHeader } from "@/components/landing/site-chrome";
import { TOOLS } from "@/lib/tools";
import { abs, canonical } from "@/lib/site";

const TITLE = "Free calendar and date tools — RRULE, time zones, spring easing";
const DESCRIPTION =
  "Five small tools built from the functions inside kloq: an RRULE explainer and builder, a time zone overlap map, a spring-to-CSS-linear() generator, and a natural-language date parser that shows its working.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: canonical("/tools"),
  openGraph: { title: TITLE, description: DESCRIPTION, url: abs("/tools") },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

export default function Tools() {
  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader />

      <main className="flex flex-1 flex-col">
        <section className="mt-8 sm:mt-12">
          <Sheet>
            <Row>
              <p className="landing-rise flex flex-wrap items-center gap-x-2 py-3 font-mono text-xs text-muted-foreground">
                <span>tools</span>
                <span aria-hidden>·</span>
                <span>free</span>
                <span aria-hidden>·</span>
                <span className="text-foreground">no account, nothing leaves your browser</span>
              </p>
            </Row>
            <Row>
              <h1 className="landing-rise py-5 font-heading text-[clamp(2rem,4.5vw,3.75rem)] font-semibold leading-[1.02] tracking-[-0.03em] text-balance [animation-delay:80ms] sm:py-7">
                Five functions, taken out of the calendar.
              </h1>
            </Row>
            <Row flush inner="grid divide-y xl:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] xl:divide-x xl:divide-y-0">
              <p className="landing-rise max-w-3xl px-6 py-6 text-pretty text-lg text-muted-foreground [animation-delay:160ms]">
                A calendar has to solve some genuinely annoying problems that have nothing to
                do with calendars: what a recurrence rule means and how to write one, what
                easing a spring makes, which words in a sentence were a date, when everyone is
                awake at once. kloq solves all of them as pure, exported, tested functions — so
                here they are as pages, free, with nothing to sign up for.
              </p>
              <p className="landing-rise px-6 py-6 text-pretty text-sm text-muted-foreground [animation-delay:200ms]">
                Each page runs the real export, not a copy. If a tool here gets something
                wrong, the calendar gets it wrong too — which is a good reason for us to keep
                them honest.
              </p>
            </Row>
          </Sheet>
        </section>

        <Section>
          <Reveal>
            <SectionHead index="01" label="the tools" title="Pick one." />
          </Reveal>
          <div className="mt-12 grid gap-px overflow-hidden rounded-xl border bg-border lg:grid-cols-3">
            {TOOLS.map((tool, i) => (
              <Reveal key={tool.slug} delay={i * 70}>
                <Link
                  href={`/tools/${tool.slug}`}
                  className="group flex h-full flex-col gap-4 bg-card p-6 transition-colors hover:bg-accent/40"
                >
                  <p className="font-mono text-xs text-muted-foreground">{tool.detail}</p>
                  <h2 className="font-heading text-2xl font-semibold tracking-tight text-balance">{tool.name}</h2>
                  <p className="flex-1 text-pretty text-sm text-muted-foreground">{tool.lede}</p>
                  <span className="flex items-center gap-1.5 font-mono text-xs text-foreground">
                    Open it
                    <ArrowRight
                      className="size-3.5 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
                      aria-hidden
                    />
                  </span>
                </Link>
              </Reveal>
            ))}
          </div>
        </Section>

        <Section>
          <Reveal>
            <SectionHead
              index="02"
              label="the calendar they came from"
              title="All five ship inside one React component."
              lede={<>Recurrence, quick add, the zone layer and the spring sampler are all exported from kloq alongside the calendar itself — <PlanCopy of="toolsLede" />.</>}
            />
          </Reveal>
          <Reveal delay={80}>
            <div className="mt-10 flex flex-wrap gap-3">
              <Button render={<Link href="/demo" />}>Open the live demo</Button>
              <Button variant="outline" render={<Link href="/docs/installation" />}>
                npm install kloq
              </Button>
            </div>
          </Reveal>
        </Section>
      </main>

      <SiteFooter />
    </div>
  );
}
