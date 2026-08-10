import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft, ArrowRight, Info, TriangleAlert } from "lucide-react";

import { cn } from "@/lib/utils";
import { docHref, docNeighbors } from "./docs-nav";

/** Shared building blocks for docs pages — one voice, one rhythm. */

export function DocPage({
  badge,
  title,
  lead,
  children,
}: {
  /** small pill above the h1, e.g. "Core concepts" */
  badge?: string;
  title: string;
  lead: ReactNode;
  children: ReactNode;
}) {
  return (
    <article className="min-w-0">
      {badge && (
        <p className="w-fit rounded-full border bg-card px-3 py-1 text-xs text-muted-foreground shadow-xs">
          {badge}
        </p>
      )}
      <h1 className="mt-4 max-w-[24ch] font-heading text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
        {title}
      </h1>
      <p className="mt-3 max-w-2xl text-pretty text-lg text-muted-foreground">
        {lead}
      </p>
      <div className="mt-10 flex flex-col gap-4">{children}</div>
    </article>
  );
}

export function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className="scroll-mt-24 border-t py-8 first:border-t-0 first:pt-0"
    >
      <h2 className="font-heading text-xl font-semibold tracking-tight">
        <a href={`#${id}`} className="hover:underline">
          {title}
        </a>
      </h2>
      <div className="mt-4 flex flex-col gap-4">{children}</div>
    </section>
  );
}

export function P({ children }: { children: ReactNode }) {
  return (
    <p className="max-w-2xl text-pretty text-base text-muted-foreground [&_code]:font-mono [&_code]:text-[0.9em] [&_code]:text-foreground">
      {children}
    </p>
  );
}

export function Callout({
  tone = "info",
  children,
}: {
  tone?: "info" | "warning";
  children: ReactNode;
}) {
  const Icon = tone === "warning" ? TriangleAlert : Info;
  return (
    <div
      className={cn(
        "flex max-w-2xl gap-3 rounded-xl border px-4 py-3 text-sm",
        tone === "warning"
          ? "border-amber-500/30 bg-amber-500/5 text-amber-900 dark:text-amber-200"
          : "bg-muted/40 text-muted-foreground",
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="[&_code]:font-mono [&_code]:text-[0.9em]">{children}</div>
    </div>
  );
}

export function PropsTable({
  caption = "Prop",
  rows,
}: {
  caption?: string;
  rows: [name: string, type: string, note: ReactNode][];
}) {
  return (
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b bg-muted/40">
            <th className="px-4 py-2.5 font-medium">{caption}</th>
            <th className="px-4 py-2.5 font-medium">Type</th>
            <th className="px-4 py-2.5 font-medium">Notes</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, type, note]) => (
            <tr key={name} className="border-b last:border-b-0">
              <td className="whitespace-nowrap px-4 py-2.5 align-top font-mono text-xs">
                {name}
              </td>
              <td className="max-w-56 px-4 py-2.5 align-top font-mono text-xs text-muted-foreground">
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
  );
}

/** Prev/next footer, driven by the page's position in DOCS_FLAT. */
export function Pager({ slug }: { slug: string }) {
  const { prev, next } = docNeighbors(slug);
  return (
    <nav className="mt-4 grid gap-3 border-t pt-8 sm:grid-cols-2">
      {prev ? (
        <Link
          href={docHref(prev.slug)}
          className="group rounded-xl border p-4 transition-colors hover:bg-muted/40"
        >
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <ArrowLeft className="size-3" aria-hidden /> Previous
          </span>
          <span className="mt-1 block font-medium group-hover:underline">
            {prev.title}
          </span>
        </Link>
      ) : (
        <span aria-hidden />
      )}
      {next && (
        <Link
          href={docHref(next.slug)}
          className="group rounded-xl border p-4 text-right transition-colors hover:bg-muted/40"
        >
          <span className="flex items-center justify-end gap-1 text-xs text-muted-foreground">
            Next <ArrowRight className="size-3" aria-hidden />
          </span>
          <span className="mt-1 block font-medium group-hover:underline">
            {next.title}
          </span>
        </Link>
      )}
    </nav>
  );
}
