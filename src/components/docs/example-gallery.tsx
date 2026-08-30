import Link from "next/link";
import { EXAMPLE_GROUPS, EXAMPLES } from "./examples/registry";
import { ExamplePreview } from "./example-preview";
import { LazyMount } from "./ui/lazy-mount";
import { Chip, Eyebrow, LiveDot } from "./ui/pin";

const pad = (n: number) => String(n).padStart(2, "0");

export function ExampleGallery() {
  return (
    <div className="not-prose flex flex-col gap-14">
      {EXAMPLE_GROUPS.map((group, gi) => {
        const items = EXAMPLES.filter((e) => e.group === group.id);
        return (
          <section key={group.id} aria-labelledby={`examples-${group.id}`}>
            <Eyebrow index={pad(gi + 1)}>{group.title.toLowerCase()}</Eyebrow>
            <h2 id={`examples-${group.id}`} className="mt-3 font-heading text-2xl font-semibold tracking-[-0.02em]">
              {group.title}
            </h2>
            <p className="mt-2 max-w-2xl text-pretty text-muted-foreground">{group.lede}</p>
            <ul className="mt-6 grid gap-4 sm:grid-cols-2">
              {items.map((e) => (
                <li
                  key={e.slug}
                  className="relative flex flex-col overflow-hidden rounded-xl border bg-card shadow-xs transition-colors hover:border-foreground/30 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring"
                >
                  <div className="h-44 overflow-hidden border-b bg-background">
                    <LazyMount className="h-full" placeholder={<div className="h-full bg-muted/30" />}>
                      <div inert aria-hidden className="pointer-events-none select-none" style={{ zoom: 0.8 }}>
                        <ExamplePreview name={e.slug} minHeight="14rem" />
                      </div>
                    </LazyMount>
                  </div>
                  <div className="flex flex-1 flex-col gap-1.5 p-4">
                    <Link
                      href={`/docs/examples/${e.slug}`}
                      className="flex items-center gap-2 font-heading font-semibold tracking-tight outline-none after:absolute after:inset-0"
                    >
                      <LiveDot />
                      {e.title}
                    </Link>
                    <span className="text-pretty text-sm leading-relaxed text-muted-foreground">{e.description}</span>
                    <span className="mt-auto flex flex-wrap gap-1.5 pt-2">
                      {e.uses.slice(0, 4).map((u) => (
                        <Chip key={u}>{u}</Chip>
                      ))}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
