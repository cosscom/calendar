import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getSession } from "@/server/identity";
import { Kbd } from "@/components/ui/kbd";
import { SiteHeader, SiteFooter } from "@/components/landing/site-chrome";
import { CodeCard } from "@/components/landing/code-card";

export const metadata: Metadata = {
  title: "kloq — docs",
  description:
    "Everything on kloq.dev is one React component. This page is the manual: install, events, sync, chrome, themes, and slots.",
};

const SECTIONS = [
  { id: "install", label: "Installation" },
  { id: "quick-start", label: "Quick start" },
  { id: "events", label: "Events" },
  { id: "persistence", label: "Persistence" },
  { id: "sync", label: "Optimistic sync" },
  { id: "props", label: "Key props" },
  { id: "chrome", label: "Toolbar & chrome" },
  { id: "commands", label: "Command palette" },
  { id: "theming", label: "Theming" },
  { id: "slots", label: "Slots" },
];

const PROPS: [name: string, type: string, note: string][] = [
  ["view / defaultView", "KloqView", "\"day\" | \"week\" | \"month\" | \"agenda\" | \"year\" | 2–14 (n-day span). Controlled when view is set."],
  ["date / defaultDate", "Date", "Anchor date for the view. Controlled when date is set."],
  ["events / defaultEvents", "CalEvent[]", "Controlled events switch the internal store off; pair with onEventsChange."],
  ["persistence", "false | PersistenceAdapter", "Omit for localStorage, false for ephemeral, or bring your own adapter."],
  ["onCommit", "(change: KloqChange) => unknown", "The optimistic seam — reject the returned promise and the change reverts."],
  ["onRangeChange", "(start: Date, end: Date) => void", "The visible [start, end) range — what a real backend should fetch."],
  ["timeZones", "string[]", "Extra gutter columns beside the local one, e.g. [\"Asia/Tokyo\"]."],
  ["displayTimeZone", "string", "Redraws the whole grid in another zone."],
  ["weekStartsOn", "number", "0 = Sunday … 6 = Saturday; default Monday."],
  ["workingHours", "{ start; end } | false", "Off-hours tint boundaries; default 9–17."],
  ["designMode", "boolean | { hint }", "The ⌥D inspector; default on."],
  ["components", "Partial<KloqComponents>", "Slot overrides — see Slots below."],
];

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24 border-t py-10 first:border-t-0 first:pt-0">
      <h2 className="font-heading text-2xl font-semibold tracking-tight">
        {title}
      </h2>
      <div className="mt-4 flex flex-col gap-4">{children}</div>
    </section>
  );
}

function P({ children }: { children: ReactNode }) {
  return (
    <p className="max-w-2xl text-pretty text-base text-muted-foreground">
      {children}
    </p>
  );
}

export default async function DocsPage() {
  const session = await getSession();

  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader signedIn={session !== null} />

      <main className="flex-1">
        <div className="mx-auto max-w-6xl px-6 py-16">
          <p className="w-fit rounded-full border bg-card px-3 py-1 text-sm text-muted-foreground shadow-xs">
            Docs · kloq v0.1 · MIT
          </p>
          <h1 className="mt-6 max-w-[24ch] font-heading text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
            The component manual.
          </h1>
          <p className="mt-4 max-w-2xl text-pretty text-lg text-muted-foreground">
            Everything on kloq.dev is one React component — <code>&lt;Kloq&gt;</code>,
            published as <code>kloq</code> on npm. It renders no chrome of its
            own, persists wherever you tell it to, and keeps the springs no
            matter what you swap.
          </p>

          <div className="mt-14 grid gap-12 lg:grid-cols-[13rem_1fr]">
            <aside className="max-lg:hidden">
              <nav className="sticky top-20">
                <p className="text-xs font-medium text-muted-foreground">
                  On this page
                </p>
                <ul role="list" className="mt-3 flex flex-col gap-1 border-l">
                  {SECTIONS.map((s) => (
                    <li key={s.id}>
                      <a
                        href={`#${s.id}`}
                        className="-ml-px block border-l border-transparent py-1 pl-4 text-sm text-muted-foreground hover:border-foreground hover:text-foreground"
                      >
                        {s.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            </aside>

            <div className="min-w-0">
              <Section id="install" title="Installation">
                <CodeCard title="terminal">{`$ npm install kloq`}</CodeCard>
                <P>
                  One stylesheet ships with the package — import it once,
                  anywhere above the component.
                </P>
                <CodeCard>{`import "kloq/styles.css";`}</CodeCard>
              </Section>

              <Section id="quick-start" title="Quick start">
                <P>
                  <code>&lt;Kloq&gt;</code> fills its container and renders no
                  app bar of its own — the toolbar is a child you compose.
                  With no props at all you get an uncontrolled week view,
                  sample events, and localStorage persistence.
                </P>
                <CodeCard title="app/calendar.tsx">{`import { Kloq } from "kloq";
import "kloq/styles.css";

export default function Calendar() {
  return (
    <div className="h-dvh">
      <Kloq>
        <Kloq.Toolbar />
      </Kloq>
    </div>
  );
}`}</CodeCard>
              </Section>

              <Section id="events" title="Events">
                <P>
                  A <code>CalEvent</code> is a discriminated union on{" "}
                  <code>allDay</code>. Timed events carry offset-qualified
                  instants; all-day events carry date-only instants with an
                  exclusive end — the RFC 5545 convention, so a one-day event
                  ends on the next date.
                </P>
                <CodeCard>{`const events: CalEvent[] = [
  {
    id: "1",
    title: "Deep work",
    start: "2026-08-05T10:00:00+01:00",
    end: "2026-08-05T11:30:00+01:00",
    color: "blue", // "blue" | "violet" | "emerald" | "amber" | "rose"
  },
  {
    id: "2",
    title: "OOO — Croatia",
    allDay: true,
    start: "2026-08-06",
    end: "2026-08-08", // exclusive: covers the 6th and 7th
  },
];`}</CodeCard>
                <P>
                  <code>color</code> is optional on purpose: an event with no
                  color of its own takes its calendar&apos;s, and one that
                  names a color keeps it wherever it moves. Seed an
                  uncontrolled store with <code>defaultEvents</code>, or take
                  the store over entirely with <code>events</code> +{" "}
                  <code>onEventsChange</code>.
                </P>
              </Section>

              <Section id="persistence" title="Persistence">
                <P>
                  Uncontrolled persistence is one prop: omit it for
                  localStorage, pass <code>false</code> for ephemeral, or
                  bring an adapter. <code>save</code> fires only on committed
                  changes — never mid-drag.
                </P>
                <CodeCard>{`import type { PersistenceAdapter } from "kloq";

const adapter: PersistenceAdapter = {
  load: () => fetchEvents(),        // CalEvent[] | null — null keeps the seeds
  save: (events) => putEvents(events),
  clear: () => deleteAll(),         // optional
};

<Kloq persistence={adapter} />
<Kloq persistence={false} />        // nothing leaves the component`}</CodeCard>
              </Section>

              <Section id="sync" title="Optimistic sync">
                <P>
                  <code>onCommit</code> is called on every committed change.
                  The change lands immediately; reject the returned promise
                  and the block springs back to where it was, with a shake
                  that owns the mistake.
                </P>
                <CodeCard>{`<Kloq
  onCommit={async (change) => {
    // change.type: "add" | "update" | "remove" | "reset"
    const res = await fetch("/api/events", {
      method: "POST",
      body: JSON.stringify(change),
    });
    if (!res.ok) throw new Error("declined"); // -> revert spring
  }}
/>`}</CodeCard>
              </Section>

              <Section id="props" title="Key props">
                <div className="overflow-x-auto rounded-xl border">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b bg-muted/40">
                        <th className="px-4 py-2.5 font-medium">Prop</th>
                        <th className="px-4 py-2.5 font-medium">Type</th>
                        <th className="px-4 py-2.5 font-medium">Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {PROPS.map(([name, type, note]) => (
                        <tr key={name} className="border-b last:border-b-0">
                          <td className="whitespace-nowrap px-4 py-2.5 align-top font-mono text-xs">
                            {name}
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 align-top font-mono text-xs text-muted-foreground">
                            {type}
                          </td>
                          <td className="min-w-64 px-4 py-2.5 align-top text-muted-foreground">
                            {note}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <P>
                  <code>view</code> and <code>date</code> follow the usual
                  React convention: provide them and the component is
                  controlled — the in-app switcher and ⌘K only request changes
                  through <code>onViewChange</code> /{" "}
                  <code>onDateChange</code>, and nothing moves until you pass
                  a new value.
                </P>
              </Section>

              <Section id="chrome" title="Toolbar & chrome">
                <P>
                  The app bar is opt-in parts, rendered as children so they
                  can read live view state through <code>useKloq()</code>.{" "}
                  <code>&lt;Kloq.Toolbar&gt;</code> with no children renders
                  nav and reset; give it children and it renders exactly what
                  you compose.
                </P>
                <CodeCard>{`import { Kloq, useKloq } from "kloq";

<Kloq>
  <Kloq.Toolbar>
    <MyLogo />
    <div className="flex items-center gap-2">
      <Kloq.Nav />
      <Kloq.Reset />
      <MyAccountMenu />
    </div>
  </Kloq.Toolbar>
</Kloq>`}</CodeCard>
              </Section>

              <Section id="commands" title="Command palette">
                <P>
                  <Kbd>⌘K</Kbd> ships with the component, and the registry is
                  open: register your own commands and they rank alongside the
                  built-ins. The call returns its own teardown.
                </P>
                <CodeCard>{`import { registerCommands } from "kloq";

const off = registerCommands({
  id: "app:invite",
  label: "Invite a teammate",
  keywords: "share add member",
  group: "Team",
  run: () => openInviteDialog(),
});`}</CodeCard>
              </Section>

              <Section id="theming" title="Theming">
                <P>
                  Sixteen themes, each with a light and dark scheme, all
                  tokenized. The <code>kloq/themes</code> subpath owns the
                  state — including a pre-paint restore script for zero-flash
                  SSR.
                </P>
                <CodeCard>{`import { THEMES, setTheme, setScheme, THEME_RESTORE_SCRIPT } from "kloq/themes";

setTheme("midnight");
setScheme("dark"); // "light" | "dark" | "system"

// in your document <head>, before first paint:
<script dangerouslySetInnerHTML={{ __html: THEME_RESTORE_SCRIPT }} />`}</CodeCard>
              </Section>

              <Section id="slots" title="Slots">
                <P>
                  Every visual piece is a slot: <code>EventBlock</code>,{" "}
                  <code>AllDayChip</code>, <code>EventPanel</code>,{" "}
                  <code>TimeGutter</code>, <code>DayHeader</code>, and{" "}
                  <code>NowIndicator</code>. Swap any of them; the drag engine
                  keeps the physics. <code>DEFAULT_COMPONENTS</code> exports
                  the originals so an override can wrap instead of replace.
                </P>
                <CodeCard>{`import { Kloq, DEFAULT_COMPONENTS, type TimeGutterProps } from "kloq";

function TwoZoneGutter(props: TimeGutterProps) {
  return <DEFAULT_COMPONENTS.TimeGutter {...props} />; // wrap, tweak, or replace
}

<Kloq components={{ TimeGutter: TwoZoneGutter }} />`}</CodeCard>
              </Section>
            </div>
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
