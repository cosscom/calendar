import Link from "next/link";
import type { ReactNode } from "react";
import type { Node, Root } from "fumadocs-core/page-tree";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { source } from "@/lib/source";
import { cn } from "@/lib/utils";
import { EXAMPLES, exampleBySlug } from "../examples/registry";
import { Code, Eyebrow, Mono, Pin, TextLink } from "./bits";
import { CommandLine } from "./command-line";
import { HomeCalendar } from "./home-calendar";

const TRY: ReactNode[] = [
  <>Drag an event somewhere else. The point you grabbed stays under the pointer — it never drifts.</>,
  <>Pull its bottom edge. The hit zone is 8 px, bigger than the pixels you can see.</>,
  <>
    Press <Kbd>Esc</Kbd> mid-drag. It springs home.
  </>,
  <>
    Click inside, then press <Kbd>?</Kbd>. About fifty keys, all on one sheet.
  </>,
];

const STEPS: { title: string; file: string; code: string; command?: boolean; note: ReactNode; href: string; cta: string }[] = [
  {
    title: "Install",
    file: "terminal",
    code: "npm install kloq",
    command: true,
    note: <>React 19 and Tailwind v4 are assumed. Or land the whole calendar in your repo through the source registry.</>,
    href: "/docs/installation",
    cta: "Installation",
  },
  {
    title: "Import the stylesheet once",
    file: "app/layout.tsx",
    code: `import "kloq/styles.css";`,
    note: <>In the root layout — CSS imported inside a page or component only reaches that route.</>,
    href: "/docs/installation",
    cta: "Light and dark",
  },
  {
    title: "Give it a box",
    file: "app/page.tsx",
    code: `<div className="h-dvh">\n  <Kloq />\n</div>`,
    note: (
      <>
        <Code>{"<Kloq>"}</Code> is <Code>h-full</Code>. No height, no calendar — the one mistake everyone makes first.
      </>
    ),
    href: "/docs/quick-start",
    cta: "Quick start",
  },
];

const FEATURED = ["booking-page", "team-schedule", "server-sync", "custom-event-block"];

const FACTS: [string, string][] = [
  ["6", "views"],
  ["19", "themes"],
  ["~50", "keys"],
  ["0", "React renders per drag frame"],
  ["5", "npm deps"],
  ["React", "19"],
  ["Tailwind", "v4"],
];

type Page = { name: ReactNode; url: string; description?: ReactNode };
type Group = { name: ReactNode; pages: Page[] };

function groupsOf(tree: Root): Group[] {
  const groups: Group[] = [];
  let current: Group | undefined;
  const visit = (node: Node) => {
    if (node.type === "separator") {
      current = { name: node.name, pages: [] };
      groups.push(current);
      return;
    }
    if (node.type === "folder") {
      if (node.index) visit(node.index);
      node.children.forEach(visit);
      return;
    }
    if (!current) {
      current = { name: "", pages: [] };
      groups.push(current);
    }
    current.pages.push({ name: node.name, url: node.url, description: node.description });
  };
  tree.children.forEach(visit);
  return groups.filter((g) => g.pages.length > 0);
}

const lower = (n: ReactNode) => (typeof n === "string" ? n.toLowerCase() : n);

function Section({ index, label, children, className }: { index: string; label: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn("py-12 sm:py-16", className)}>
      <Eyebrow index={index} label={label} />
      {children}
    </section>
  );
}

export function DocsHome() {
  const groups = groupsOf(source.getPageTree());
  const pageCount = groups.reduce((n, g) => n + g.pages.length, 0);
  const featured = FEATURED.map(exampleBySlug).filter((e) => e !== undefined);

  return (
    <div className="@container not-prose divide-y">
      <section className="pb-12 sm:pb-16">
        <Eyebrow index="00" label="overview" />
        <h1 className="mt-5 font-heading text-4xl font-semibold leading-[1.05] tracking-[-0.03em] text-balance sm:text-5xl">
          One component. The whole calendar.
        </h1>
        <p className="mt-5 max-w-2xl text-pretty text-lg leading-relaxed text-muted-foreground">
          kloq is a calendar for React 19 and Tailwind v4: six views, hand-tuned drag physics, a <Kbd>⌘</Kbd>
          <Kbd>K</Kbd> palette and a design mode, all behind one <Code>{"<Kloq>"}</Code>. Install it free from npm,
          or license the source through the shadcn registry.
        </p>
        <div className="mt-7 flex flex-wrap items-center gap-3">
          <Button size="lg" render={<Link href="/docs/quick-start" />}>
            Quick start
          </Button>
          <Button size="lg" variant="outline" render={<Link href="/docs/examples" />}>
            Examples
          </Button>
          <Button size="lg" variant="ghost" render={<Link href="/docs/playground" />}>
            Playground
          </Button>
        </div>

        <div className="mt-12 flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t py-3 font-mono text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-2 text-foreground">
            <span className="size-1.5 rounded-full bg-red-500 motion-safe:animate-pulse" />
            live
          </span>
          <span className="max-sm:hidden">week · 7 columns</span>
          <span className="sm:hidden">day</span>
          <span>64 px / hour</span>
          <span>snap 15 min</span>
          <span className="ml-auto">drag anything · nothing is saved</span>
        </div>
        <HomeCalendar />
        <ol aria-label="Things to try" className="mt-6 grid gap-x-8 gap-y-4 @xl:grid-cols-2 @4xl:grid-cols-4">
          {TRY.map((t, i) => (
            <li key={i} className="flex gap-2.5 text-sm text-muted-foreground">
              <Pin n={i + 1} className="mt-0.5" />
              <span className="text-pretty">{t}</span>
            </li>
          ))}
        </ol>
      </section>

      <Section index="01" label="start here">
        <h2 className="mt-4 font-heading text-2xl font-semibold tracking-[-0.02em]">Three steps to a calendar.</h2>
        <ol className="mt-8 grid gap-x-8 gap-y-10 @3xl:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex flex-col">
              <div className="flex items-center gap-2.5">
                <Pin n={i + 1} />
                <h3 className="font-heading text-lg font-semibold tracking-tight">{s.title}</h3>
              </div>
              <Mono className="mt-4">{s.file}</Mono>
              <CommandLine code={s.code} command={s.command} className="mt-1.5" />
              <p className="mt-3 text-pretty text-sm leading-relaxed text-muted-foreground">{s.note}</p>
              <p className="mt-auto pt-3 text-sm">
                <TextLink href={s.href}>{s.cta} →</TextLink>
              </p>
            </li>
          ))}
        </ol>
      </Section>

      <Section index="02" label="the map">
        <div className="mt-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <h2 className="font-heading text-2xl font-semibold tracking-[-0.02em]">Seven sections. Every page.</h2>
          <Mono>
            {groups.length} sections · {pageCount} pages · <Kbd>⌘</Kbd>
            <Kbd>K</Kbd> searches all of them
          </Mono>
        </div>
        <ol className="mt-6 divide-y border-t">
          {groups.map((g, gi) => (
            <li key={gi} className="grid gap-x-8 gap-y-3 py-6 @2xl:grid-cols-[9rem_1fr] @5xl:grid-cols-[11rem_1fr]">
              <div>
                <Eyebrow index={String(gi + 1).padStart(2, "0")} label={lower(g.name)} />
                <Mono className="mt-1.5 block tabular-nums">
                  {g.pages.length} {g.pages.length === 1 ? "page" : "pages"}
                </Mono>
              </div>
              <ul className="grid gap-x-6 gap-y-2 @xl:grid-cols-2 @xl:gap-y-3 @5xl:grid-cols-3">
                {g.pages.map((p) => (
                  <li key={p.url} className="min-w-0">
                    {p.url === "/docs" ? (
                      <span className="flex items-baseline gap-2 text-sm">
                        <span className="text-muted-foreground">{p.name}</span>
                        <span className="font-mono text-[10px] text-red-500">you are here</span>
                      </span>
                    ) : (
                      <Link
                        href={p.url}
                        className="group block text-sm text-foreground underline decoration-transparent underline-offset-4 transition-colors hover:decoration-foreground"
                      >
                        {p.name}
                      </Link>
                    )}
                    {p.description != null && (
                      <span className="mt-0.5 line-clamp-2 text-pretty text-xs leading-relaxed text-muted-foreground @max-xl:hidden">
                        {p.description}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </Section>

      <Section index="03" label="examples">
        <div className="mt-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <h2 className="font-heading text-2xl font-semibold tracking-[-0.02em]">The real component, with its source beside it.</h2>
          <TextLink href="/docs/examples" className="text-sm">
            All {EXAMPLES.length} examples →
          </TextLink>
        </div>
        <ul className="mt-6 grid gap-4 @xl:grid-cols-2 @5xl:grid-cols-4">
          {featured.map((e) => (
            <li key={e.slug}>
              <Link
                href={`/docs/examples/${e.slug}`}
                className="flex h-full flex-col gap-2 rounded-xl border bg-card p-4 shadow-xs transition-colors hover:border-foreground/30"
              >
                <span className="font-heading font-semibold tracking-tight">{e.title}</span>
                <span className="text-pretty text-sm text-muted-foreground">{e.description}</span>
                <span className="mt-auto flex flex-wrap gap-1.5 pt-2">
                  {e.uses.slice(0, 3).map((u) => (
                    <span key={u} className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                      {u}
                    </span>
                  ))}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Section>

      <Section index="04" label="facts" className="pb-4 sm:pb-8">
        <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-2 font-mono text-xs text-muted-foreground">
          {FACTS.map(([n, label]) => (
            <li key={label} className="flex items-baseline gap-1.5">
              <span className="text-foreground tabular-nums">{n}</span>
              <span>{label}</span>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
