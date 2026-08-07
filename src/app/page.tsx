import Link from "next/link";
import { getSession } from "@/server/identity";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { KloqWordmark } from "@/components/kloq-wordmark";
import { ScrollDemo } from "@/components/landing/scroll-demo";
import { DayScrub } from "@/components/landing/day-scrub";
import { MiniEvent } from "@/components/landing/mini-event";

/** The wordmark's clock-for-an-"o" trick, at headline scale, minute hand sweeping. */
function ClockO() {
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden
      style={{ height: "0.74em", width: "auto" }}
      className="mx-[0.04em] inline-block -translate-y-[0.015em]"
    >
      <g fill="none" stroke="currentColor" strokeLinecap="round">
        <circle cx="16" cy="16" r="13.8" strokeWidth="4.3" />
        <path
          d="M16 16v-8.2"
          strokeWidth="3.4"
          style={{
            transformOrigin: "16px 16px",
            animation: "kloq-sweep 60s linear infinite",
          }}
        />
        <path d="M16 16l5.4 3.6" strokeWidth="3.4" />
      </g>
    </svg>
  );
}

/** The 404's grid fragment, inverted: this meeting made it onto the calendar. */
function ScheduledFragment() {
  return (
    <div className="w-full max-w-sm overflow-hidden rounded-xl border bg-card text-left shadow-xs">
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

/* Feature-card stages: little calendar scenes that play on hover. */

function Stage({ children }: { children: React.ReactNode }) {
  return (
    <div
      aria-hidden
      className="relative h-28 overflow-hidden rounded-lg border bg-background"
    >
      {children}
    </div>
  );
}

function HourLines() {
  return (
    <>
      <div className="absolute inset-x-0 top-9 border-t" />
      <div className="absolute inset-x-0 top-19 border-t" />
    </>
  );
}

function StageDrag() {
  return (
    <Stage>
      <HourLines />
      <div className="absolute left-10 right-10 top-15 h-9 rounded-md border border-dashed border-muted-foreground/40" />
      <MiniEvent
        color="violet"
        title="Deep work"
        className="absolute left-10 right-10 top-5 h-9 cursor-grab motion-safe:group-hover:animate-demo-drag"
      />
    </Stage>
  );
}

function StageQuickAdd() {
  return (
    <Stage>
      <div className="absolute inset-x-6 top-5 flex h-8 items-center rounded-md border bg-card px-2.5 shadow-xs">
        <span className="flex overflow-hidden whitespace-nowrap motion-safe:group-hover:animate-demo-type">
          <span className="text-xs">
            Lunch with Sam{" "}
            <span className="underline decoration-sky-500/70 decoration-2 underline-offset-2">
              tomorrow
            </span>{" "}
            <span className="underline decoration-violet-500/70 decoration-2 underline-offset-2">
              1pm
            </span>
          </span>
        </span>
        <span className="ml-0.5 h-3.5 w-px shrink-0 animate-caret-blink bg-foreground" />
      </div>
      <MiniEvent
        color="sky"
        title="Lunch with Sam"
        time="Tomorrow · 1 PM — 2 PM"
        className="absolute inset-x-6 top-16 h-9 motion-safe:group-hover:animate-demo-pop"
      />
    </Stage>
  );
}

function StageRevert() {
  return (
    <Stage>
      <HourLines />
      <MiniEvent
        color="blue"
        title="Lunch with Sam"
        className="absolute left-10 right-10 top-9.5 h-9 motion-safe:group-hover:animate-demo-revert"
      >
        <div className="absolute inset-0 rounded-md bg-red-500/20 opacity-0 motion-safe:group-hover:animate-demo-flash" />
      </MiniEvent>
    </Stage>
  );
}

function StagePalette() {
  return (
    <Stage>
      <div className="absolute inset-x-6 top-1/2 -translate-y-1/2 rounded-lg border bg-card p-1.5 shadow-xs">
        <div className="relative">
          <div className="absolute inset-x-0 top-0 h-7 rounded-md bg-accent motion-safe:group-hover:animate-demo-palette" />
          {["Go to today", "Show weekends", "Switch to dark"].map((label) => (
            <div
              key={label}
              className="relative flex h-7 items-center px-2 text-xs text-muted-foreground"
            >
              {label}
            </div>
          ))}
        </div>
      </div>
    </Stage>
  );
}

function StageTimezones() {
  return (
    <Stage>
      <HourLines />
      <div className="absolute inset-x-0 top-[116px] border-t" />
      {["9 AM", "10 AM", "11 AM"].map((t, i) => (
        <span
          key={t}
          className="absolute left-11 -translate-y-1/2 bg-background px-1 text-[10px] font-medium text-muted-foreground"
          style={{ top: `${36 + i * 40}px` }}
        >
          {t}
        </span>
      ))}
      {["5 PM", "6 PM", "7 PM"].map((t, i) => (
        <span
          key={t}
          className="absolute left-2 -translate-y-1/2 bg-background px-1 text-[10px] font-medium text-violet-600 motion-safe:opacity-0 motion-safe:group-hover:animate-demo-tz dark:text-violet-400"
          style={{ top: `${36 + i * 40}px` }}
        >
          {t}
        </span>
      ))}
      <MiniEvent
        color="emerald"
        title="Call with Tokyo"
        className="absolute left-24 right-10 top-5 h-9"
      />
    </Stage>
  );
}

function StageTint() {
  return (
    <Stage>
      <HourLines />
      <MiniEvent
        color="violet"
        title="Pick a color"
        className="absolute left-10 right-10 top-9.5 h-9 motion-safe:group-hover:animate-demo-tint"
      />
    </Stage>
  );
}

const FEATURES = [
  {
    stage: <StageDrag />,
    title: "Hand-tuned drag physics",
    body: "Every drag, resize, and drop rides a spring that was tweaked until it felt inevitable. Grab an event above and see.",
  },
  {
    stage: <StageQuickAdd />,
    title: "Quick add, in plain English",
    body: "Type “lunch with Sam tomorrow 1pm” — kloq underlines what it understood and drafts the event live while you write.",
  },
  {
    stage: <StageRevert />,
    title: "Sync that owns its mistakes",
    body: "Changes land instantly and save in the background. If the server declines, the block springs back and says so.",
  },
  {
    stage: <StagePalette />,
    title: (
      <>
        <Kbd>⌘K</Kbd> reaches everything
      </>
    ),
    body: "Views, calendars, timezones, themes — if it's an action, it's in the palette.",
  },
  {
    stage: <StageTimezones />,
    title: "Timezones in the gutter",
    body: "Pin a second timezone beside the first, so 9 AM here is never 4 AM there by accident.",
  },
  {
    stage: <StageTint />,
    title: "Themed to the last pixel",
    body: "Light, dark, and five event tints — every color is a token, and themes switch live.",
  },
] as const;

export default async function Home() {
  const session = await getSession();
  const signedIn = session !== null;

  const primaryCta = signedIn ? (
    <Button render={<Link href="/calendar" />}>Open my calendar</Button>
  ) : (
    <Button render={<Link href="/sign-up" />}>Get started</Button>
  );

  return (
    <div className="flex flex-1 flex-col">
      <style>{`
        @keyframes kloq-sweep {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>

      <header className="sticky top-0 z-50 border-b bg-background/80 backdrop-blur">
        <div className="flex h-14 w-full items-center justify-between px-6">
          <Link href="/" className="text-foreground">
            <KloqWordmark className="h-5" />
          </Link>
          <nav className="flex items-center gap-2">
            <Button
              size="sm"
              variant="ghost"
              render={<Link href="/demo" />}
              className="max-sm:hidden"
            >
              Demo
            </Button>
            {!signedIn && (
              <Button size="sm" variant="ghost" render={<Link href="/sign-in" />}>
                Sign in
              </Button>
            )}
            {signedIn ? (
              <Button size="sm" render={<Link href="/calendar" />}>
                Open my calendar
              </Button>
            ) : (
              <Button size="sm" render={<Link href="/sign-up" />}>
                Get started
              </Button>
            )}
          </nav>
        </div>
      </header>

      <main className="flex flex-1 flex-col">
        {/* Hero */}
        <section className="pt-16 sm:pt-24">
          <div className="mx-auto flex max-w-4xl flex-col items-center px-6 text-center">
            <p className="landing-rise rounded-full border bg-card px-3 py-1 text-sm text-muted-foreground shadow-xs">
              It&apos;s about time.
            </p>
            <h1 className="landing-rise mt-6 font-heading text-5xl font-semibold tracking-tight text-balance [animation-delay:80ms] sm:text-6xl md:text-7xl">
              <span className="sr-only">
                A calendar obsessed with micro-perfection.
              </span>
              <span aria-hidden>
                A calendar{" "}
                <span className="whitespace-nowrap">
                  <ClockO />
                  bsessed
                </span>{" "}
                with micro&#8209;perfection.
              </span>
            </h1>
            <p className="landing-rise mt-6 max-w-2xl text-pretty text-lg text-muted-foreground [animation-delay:160ms]">
              Hand-tuned drag physics, optimistic sync that reverts honestly,
              and a command palette that reaches everything. Scheduling, taken
              unreasonably seriously.
            </p>
            <div className="landing-rise mt-8 flex items-center gap-3 [animation-delay:240ms]">
              {primaryCta}
              <Button variant="outline" render={<Link href="/demo" />}>
                Try the live demo
              </Button>
            </div>
          </div>

        </section>

        {/* Pinned scroll tour of the live component */}
        <ScrollDemo />

        {/* Features */}
        <section className="py-24 sm:py-32">
          <div className="mx-auto max-w-6xl px-6">
            <h2 className="max-w-[20ch] font-heading text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
              Serious about the little things.
            </h2>
            <p className="mt-4 max-w-xl text-pretty text-lg text-muted-foreground">
              Most calendars stop at correct. kloq keeps going until every
              interaction feels inevitable. Hover a card — each one plays the
              real thing.
            </p>
            <ul role="list" className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ stage, title, body }, i) => (
                <li
                  key={i}
                  className="landing-reveal group rounded-xl border bg-card p-4 shadow-xs transition duration-300 hover:shadow-md motion-safe:hover:-translate-y-0.5"
                >
                  {stage}
                  <h3 className="mt-4 px-2 font-medium">{title}</h3>
                  <p className="mt-1.5 px-2 pb-2 text-pretty text-base text-muted-foreground sm:text-sm">
                    {body}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Scroll-scrubbed day */}
        <DayScrub />

        {/* CTA */}
        <section className="border-t bg-muted/30 py-24 sm:py-32">
          <div className="mx-auto flex max-w-6xl flex-col items-center px-6 text-center">
            <div className="landing-reveal w-full max-w-sm">
              <ScheduledFragment />
            </div>
            <h2 className="landing-reveal mt-10 font-heading text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
              Put it on your calendar.
            </h2>
            <p className="landing-reveal mt-4 max-w-md text-pretty text-lg text-muted-foreground">
              Getting started takes about a minute. The demo takes even less.
            </p>
            <div className="landing-reveal mt-8 flex items-center gap-3">
              {primaryCta}
              <Button variant="outline" render={<Link href="/demo" />}>
                Try the live demo
              </Button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-8">
          <Link href="/" className="text-foreground">
            <KloqWordmark className="h-4.5" />
          </Link>
          <nav className="flex items-center gap-6 text-sm text-muted-foreground">
            <Link href="/demo" className="hover:text-foreground">
              Demo
            </Link>
            <Link href="/sign-in" className="hover:text-foreground">
              Sign in
            </Link>
          </nav>
          <p className="text-sm text-muted-foreground">© 2026 kloq.</p>
        </div>
      </footer>
    </div>
  );
}
