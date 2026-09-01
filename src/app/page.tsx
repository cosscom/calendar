import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { HANDS } from "@/components/kloq-wordmark";
import { HeroCalendarLazy } from "@/components/landing/hero-calendar-lazy";
import { Install } from "@/components/landing/install";
import { installChannels } from "@/components/landing/install-data";
import { Keyboard } from "@/components/landing/keyboard";
import { MiniEvent } from "@/components/landing/mini-event";
import { QuickAddLab } from "@/components/landing/quick-add-lab";
import { SampleCalendar } from "@/components/landing/sample-calendar";
import { Reveal } from "@/components/landing/reveal";
import { Mono, Pin, Row, Section, SectionHead, Sheet, Upsell } from "@/components/landing/section";
import { TierCards } from "@/components/landing/tier-cards";
import { SOURCE_HREF } from "@/components/landing/tiers";
import { SiteFooter, SiteHeader } from "@/components/landing/site-chrome";
import { JsonLd } from "@/components/seo/json-ld";
import { canonical, abs } from "@/lib/site";
import { softwareSchema, websiteSchema } from "@/lib/structured-data";
import { Specimen } from "@/components/landing/specimen";
import { SpringLab } from "@/components/landing/spring-lab";

/** The wordmark's clock-for-an-"o", at headline scale: 4:04, the red minute hand sweeping on from there. */
function ClockO() {
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden
      style={{ height: "0.74em", width: "auto" }}
      className="mx-[0.04em] inline-block -translate-y-[0.015em]"
    >
      <g fill="none" strokeLinecap="round">
        <circle cx="16" cy="16" r="13.8" stroke="currentColor" strokeWidth="4.3" />
        <path d="M16 16L21.5 19.4" stroke="currentColor" strokeWidth="3.4" />
        <path
          d="M16 16L19.7 7.7"
          stroke={HANDS.red}
          strokeWidth="3.4"
          style={{ transformOrigin: "16px 16px", animation: "landing-sweep 60s linear infinite" }}
        />
      </g>
    </svg>
  );
}

/** The 404's grid fragment, inverted: this meeting made it onto the calendar. */
function ScheduledFragment() {
  return (
    <div className="w-full max-w-sm overflow-hidden rounded-xl border bg-card text-left shadow-(--shadow-lg)">
      <div className="relative h-36">
        <div className="absolute inset-x-0 top-8 border-t" />
        <div className="absolute inset-x-0 top-24 border-t" />
        <span className="absolute left-2 top-8 -translate-y-1/2 bg-card px-1 text-[10px] font-medium text-muted-foreground">
          4 PM
        </span>
        <span className="absolute left-2 top-24 -translate-y-1/2 bg-card px-1 text-[10px] font-medium text-muted-foreground">
          5 PM
        </span>
        <MiniEvent
          color="emerald"
          title="Try kloq"
          time="4:04 PM — 4:34 PM · accepted by you"
          className="absolute left-14 right-4 top-[46px] h-16"
        />
        <div className="absolute inset-x-0 top-[45px]">
          <div className="absolute left-12 right-0 h-px bg-red-500" />
          <div className="absolute left-12 top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500" />
          <span className="absolute right-2 -top-0.5 -translate-y-full text-[9px] font-semibold text-red-500">
            now
          </span>
        </div>
      </div>
    </div>
  );
}

const TRY = [
  <>Drag an event somewhere else. The point you grabbed stays under the pointer — it never drifts.</>,
  <>Pull its bottom edge. The hit zone is 8 px, bigger than the pixels you can see.</>,
  <>Press <Kbd>Esc</Kbd> mid-drag. It springs home.</>,
  <>Press <Kbd>⌥</Kbd><Kbd>D</Kbd>. The calendar annotates its own craft.</>,
];

const DETAILS: [string, ReactNode][] = [
  ["intent", "4 px of movement before a drag exists. A click is never a drag."],
  ["snap", <>15-minute steps, <Kbd>⌥</Kbd> for 5. Magnetism is eased in, not teleported.</>],
  ["the weld", "The point you grabbed stays under the pointer for the whole gesture."],
  ["origin ghost", "A 40 % ghost holds the old slot until you drop."],
  ["handles", "8 px resize zones straddle the block edge — bigger than the pixels you see."],
  ["auto-scroll", "Ramped at the grid edges, so the page never lurches."],
  ["promotion", "Drag a timed draft into the all-day lane and it becomes all-day mid-gesture."],
  ["failure", "The server says no → the block springs home and shakes. Sync that owns its mistakes."],
  ["escape", "Mid-drag, Esc springs it back where it came from."],
  ["reduced motion", <>Designed alternatives, not <code className="font-mono text-xs">animation: none</code>.</>],
  ["the render", "Transforms go straight to DOM nodes. React sees nothing until drop."],
  ["the bus", "Every frame publishes velocity to a zero-render pub/sub — the inspector reads it, and so can you."],
];

/* borders for a 4-cell row that is 1 column on phones, 2×2 from sm, 1×4 from lg — every rule a real edge */
const CELLS4 = ["sm:border-r", "lg:border-r", "sm:border-t sm:border-r lg:border-t-0", "sm:border-t lg:border-t-0"];

const PERF = { count: "10,000", avg: "9.2", p50: "8.3", p95: "9.2", worst: "109", frames: "537" };

function Code({ children }: { children: ReactNode }) {
  return (
    <code className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[0.8125em] text-foreground [overflow-wrap:anywhere]">{children}</code>
  );
}

function Stat({ value, unit, label, className }: { value: string; unit?: string; label: string; className?: string }) {
  return (
    <div className={`px-6 py-8 ${className ?? ""}`}>
      <p className="font-heading text-5xl font-semibold tracking-tight tabular-nums sm:text-6xl">
        {value}
        {unit && <span className="ml-1 text-2xl text-muted-foreground sm:text-3xl">{unit}</span>}
      </p>
      <p className="mt-2 text-sm text-muted-foreground">{label}</p>
    </div>
  );
}

export const metadata: Metadata = {
  alternates: canonical("/"),
  openGraph: { url: abs("/") },
};

export default async function Home() {
  const channels = await installChannels();
  return (
    <div className="flex flex-1 flex-col">
      <JsonLd data={websiteSchema} />
      <JsonLd data={softwareSchema} />
      <SiteHeader />

      <main className="flex flex-1 flex-col">
        {/* Hero — a ruled sheet: every line is a row edge */}
        <section className="mt-10 sm:mt-16">
        <Sheet>
          <Row>
            <p className="landing-rise flex flex-wrap items-center gap-x-2 py-3 font-mono text-xs text-muted-foreground">
              <span>v0.1.0</span>
              <span aria-hidden>·</span>
              <span>React 19</span>
              <span aria-hidden>·</span>
              <span>Tailwind v4</span>
              <span aria-hidden>·</span>
              <span className="text-foreground">free on npm</span>
              <span aria-hidden>·</span>
              <Link href={SOURCE_HREF} className="text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground">
                license the source →
              </Link>
            </p>
          </Row>

          <Row>
            <h1 className="landing-rise py-8 font-heading text-[clamp(2.25rem,7.5vw,6.25rem)] font-semibold leading-[0.98] tracking-[-0.03em] text-balance [animation-delay:80ms] sm:py-12">
              <span className="sr-only">A calendar obsessed with micro-perfection.</span>
              <span aria-hidden>
                A calendar{" "}
                <span className="whitespace-nowrap">
                  <ClockO />
                  bsessed
                </span>{" "}
                with micro-perfection.
              </span>
            </h1>
          </Row>

          <Row flush inner="grid divide-y xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] xl:divide-x xl:divide-y-0">
            <p className="landing-rise max-w-3xl px-6 py-6 text-pretty text-lg text-muted-foreground [animation-delay:160ms]">
              Hand-tuned drag physics, a design mode that annotates its own craft, and a command palette
              that reaches everything. One React component — free on npm, or as commercially licensed source.
            </p>
            <div className="landing-rise flex flex-col justify-center gap-3 px-6 py-6 [animation-delay:200ms]">
              <div className="flex flex-wrap items-center gap-3">
                <Button size="lg" render={<a href="#install" />}>
                  Install it
                </Button>
                <Button size="lg" variant="outline" render={<Link href="/demo" />}>
                  Try the live demo
                </Button>
              </div>
              <p className="font-mono text-xs text-muted-foreground">
                free on npm ·{" "}
                <Link href={SOURCE_HREF} className="text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground">
                  Source
                </Link>{" "}
                is the paid tier: every file, yours
              </p>
            </div>
          </Row>

          <Row>
            <div className="landing-rise flex flex-wrap items-center gap-x-5 gap-y-1.5 py-3 font-mono text-xs text-muted-foreground [animation-delay:280ms]">
              <span className="inline-flex items-center gap-2 text-foreground">
                <span className="size-1.5 rounded-full bg-red-500 motion-safe:animate-pulse" />
                live
              </span>
              <span className="max-sm:hidden">week · 7 columns</span>
              <span>64 px / hour</span>
              <span>
                snap 15 min · <span aria-hidden>⌥</span>
                <span className="sr-only">option</span> 5
              </span>
              <span>intent 4 px</span>
              <span className="ml-auto">drag anything</span>
            </div>
          </Row>

          <Row flush className="landing-rise [animation-delay:320ms]">
            <div className="bg-card">
              <HeroCalendarLazy />
            </div>
          </Row>

          <Row flush>
            <ol aria-label="Things to try" className="grid divide-y sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4">
              {TRY.map((t, i) => (
                <li
                  key={i}
                  style={{ animationDelay: `${400 + i * 60}ms` }}
                  className={`landing-rise flex gap-2.5 px-6 py-4 text-sm text-muted-foreground ${CELLS4[i]}`}
                >
                  <Pin n={i + 1} className="mt-0.5" />
                  <span className="text-pretty">{t}</span>
                </li>
              ))}
            </ol>
          </Row>
        </Sheet>
        </section>

        {/* 01 Physics */}
        <Section>
          <Reveal>
          <SectionHead
            index="01"
            label="physics"
            title="Every drag has a spring."
            lede={
              <>
                Nothing lerps. Settle, cancel and nudge run through WAAPI on a damped spring sampled into a CSS{" "}
                <code className="font-mono text-base">linear()</code> easing. The curves below are drawn from the
                engine&rsquo;s own <code className="font-mono text-base">springSamples()</code> — hover one to play it.
              </>
            }
          />
          </Reveal>
          <Reveal delay={80} className="mt-12">
            <SpringLab />
            <Upsell className="mt-5">these three live in lib/springs.ts — retune them in design mode, then keep it</Upsell>
          </Reveal>
          <Reveal delay={120}>
          <dl className="mt-14 grid gap-x-10 border-t sm:grid-cols-2 lg:grid-cols-3">
            {DETAILS.map(([k, v]) => (
              <div key={k} className="grid grid-cols-[7.5rem_1fr] gap-4 border-b py-4">
                <dt className="pt-0.5 font-mono text-xs text-muted-foreground">{k}</dt>
                <dd className="text-pretty text-sm">{v}</dd>
              </div>
            ))}
          </dl>
          </Reveal>
        </Section>

        {/* 02 English */}
        <Section>
          <Reveal>
          <SectionHead
            index="02"
            label="quick add · ⌘K"
            title="Write it in English."
            lede="One line becomes a draft. The parser reports the exact source offsets of every phrase it consumed, so the field underlines what it understood as you type. Below is the real ⌘K surface, not a mock."
          />
          </Reveal>
          <Reveal delay={80} className="mt-12">
            <QuickAddLab />
          </Reveal>
        </Section>

        {/* 03 Keys */}
        <Section>
          <div className="grid gap-10 xl:grid-cols-[minmax(0,22rem)_1fr] xl:gap-16">
            <Reveal>
              <SectionHead
                index="03"
                label="keyboard"
                title="Everything has a key."
                lede="About fifty bindings and one table behind them. The dispatcher and the ? sheet read the same rows, so a remapped key can never make the sheet lie."
              />
              <ul className="mt-8 flex flex-col gap-4 text-sm text-muted-foreground">
                <li className="flex gap-2.5">
                  <Pin n={1} className="mt-0.5" />
                  <span>
                    <span className="text-foreground">Scoped.</span> An embedded calendar claims no key it hasn&rsquo;t
                    earned — nothing fires until you&rsquo;ve clicked inside it, and never in a text field.
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <Pin n={2} className="mt-0.5" />
                  <span>
                    <span className="text-foreground">Remappable.</span> Mnemonics take a <Code>keymap</Code> prop. The{" "}
                    <Kbd>⌘</Kbd> conventions and the arrows are fixed on purpose.
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <Pin n={3} className="mt-0.5" />
                  <span>
                    <span className="text-foreground">Announced.</span> Every move, resize, colour and undo is read out
                    once, on completion — not per frame.
                  </span>
                </li>
              </ul>
              <p className="mt-8 font-mono text-xs text-muted-foreground">
                click a modifier — or hold the real one — to see its layer
              </p>
              <Upsell className="mt-4">the table itself is lib/keymap.ts — add a binding, not just remap one</Upsell>
            </Reveal>
            <Reveal delay={80}>
              <Keyboard />
            </Reveal>
          </div>
        </Section>

        {/* 04 Scale — a dark island on the page's own dark tokens, ruled like the hero */}
        <section className="dark border-t">
          <div data-kloq-root className="bg-background text-foreground">
            <Sheet>
              <Row className="border-t-0">
                <Reveal>
                  <SectionHead
                    index="04"
                    label="scale"
                    title="Ten thousand events. Nine milliseconds a frame."
                    lede="Zero React renders during a gesture — transforms go straight to the DOM from one rAF loop — and views that stay quick when the store gets big."
                    className="py-16 sm:py-20"
                  />
                </Reveal>
              </Row>
              <Row flush inner="grid divide-y sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4">
                <Stat value={PERF.count} label="events seeded into one store" className={CELLS4[0]} />
                <Stat value={PERF.avg} unit="ms" label="average frame, scrolling and switching views" className={CELLS4[1]} />
                <Stat value={PERF.p50} unit="ms" label="median frame" className={CELLS4[2]} />
                <Stat value="0" label="React renders per drag frame" className={CELLS4[3]} />
              </Row>
              <Row flush inner="grid divide-y lg:grid-cols-[minmax(0,1fr)_auto] lg:divide-x lg:divide-y-0">
                <p className="max-w-3xl px-6 py-6 font-mono text-xs leading-5 text-muted-foreground tabular-nums">
                  p95 {PERF.p95} ms · worst {PERF.worst} ms · {PERF.frames} frames. The demo takes the same seed, so you can
                  watch it yourself.
                </p>
                <div className="flex min-w-0 items-center px-6 py-6">
                  <Button
                    variant="outline"
                    render={<Link href="/demo?events=10000" />}
                    className="max-sm:h-auto max-sm:min-h-9 max-sm:whitespace-normal"
                  >
                    Open the demo with 10,000 events
                  </Button>
                </div>
              </Row>
            </Sheet>
          </div>
        </section>

        {/* 05 Views & themes */}
        <Section>
          <Reveal>
            <SectionHead
              index="05"
              label="views · themes"
              title="Six views. Nineteen themes. One component."
              lede="Day, n-day, week, month, agenda and year behind one prop, with a FLIP morph between them. Nineteen themes, each in light and dark."
            />
          </Reveal>
          <Reveal delay={80} className="mt-12">
            <Specimen />
            <Upsell className="mt-5">a theme is one token block in styles/kloq.css — ship a twentieth with your brand</Upsell>
          </Reveal>
        </Section>

        {/* 06 Install */}
        <Section id="install" className="bg-muted/30">
          <Reveal>
          <SectionHead
            index="06"
            label="install"
            title="Free on npm. License the source."
            lede="npm gives you the compiled, typed build for free — every feature, every theme. Source is the paid tier: the whole calendar copied into your repo through the shadcn registry under a commercial licence. Same component, same API; the difference is whether it lives in node_modules or in your tree."
          />
          </Reveal>

          <Reveal delay={80} className="mt-12">
            <TierCards freeHref="#channels" sourceHref={SOURCE_HREF} />
          </Reveal>

          <Reveal delay={120}>
          <div id="channels" className="mt-12 grid scroll-mt-24 gap-12 lg:grid-cols-[minmax(0,30rem)_1fr] lg:gap-16">
            <Install channels={channels} />
            <div className="flex min-w-0 flex-col">
              <Mono className="mb-3 flex items-center gap-2">
                <span className="size-1.5 rounded-full bg-red-500" />
                what app/page.tsx renders — live, not a screenshot
              </Mono>
              <SampleCalendar className="lg:h-140" />
            </div>
          </div>
          <div className="mt-12 flex flex-wrap items-center gap-3">
            <Button render={<Link href="/docs/installation" />}>Read the install guide</Button>
            <Button variant="ghost" render={<Link href="/docs/registry" />}>
              About the registry
            </Button>
          </div>
          </Reveal>
        </Section>

        {/* Outro */}
        <Section>
          <Reveal>
          <div className="flex flex-col items-center text-center">
            <div className="w-full max-w-sm">
              <ScheduledFragment />
            </div>
            <h2 className="mt-10 font-heading text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
              Put it on your calendar.
            </h2>
            <p className="mt-4 max-w-md text-pretty text-lg text-muted-foreground">
              Free on npm in about a minute. License the source when you want to bend it.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Button render={<Link href="/demo" />}>Try the live demo</Button>
              <Button variant="outline" render={<a href="#install" />}>
                Install it
              </Button>
              <Button variant="ghost" render={<Link href={SOURCE_HREF} />}>
                Get the source
              </Button>
            </div>
          </div>
          </Reveal>
        </Section>
      </main>

      <SiteFooter />
    </div>
  );
}
