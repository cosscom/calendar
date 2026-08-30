import type { ReactNode } from "react";
import Link from "next/link";
import { SOURCE_HREF } from "./tiers";
import { cn } from "@/lib/utils";

export function Section({
  id,
  className,
  inner,
  children,
}: {
  id?: string;
  className?: string;
  inner?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className={cn("border-t", className)}>
      <div className={cn("mx-auto max-w-7xl px-6 py-20 sm:py-28", inner)}>{children}</div>
    </section>
  );
}

export function SectionHead({
  index,
  label,
  title,
  lede,
  className,
}: {
  index: string;
  label: string;
  title: ReactNode;
  lede?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("max-w-3xl", className)}>
      <p className="flex items-center gap-3 font-mono text-xs text-muted-foreground">
        <span className="text-red-500 tabular-nums">{index}</span>
        <span>{label}</span>
      </p>
      <h2 className="mt-5 font-heading text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
        {title}
      </h2>
      {lede && <p className="mt-5 max-w-2xl text-pretty text-lg text-muted-foreground">{lede}</p>}
    </div>
  );
}

/** The design-mode annotation pin: a red disc with a number. */
export function Pin({ n, className }: { n: number | string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-grid size-5 shrink-0 place-items-center rounded-full bg-red-500 font-mono text-[10px] font-semibold leading-none text-white tabular-nums",
        className,
      )}
    >
      {n}
    </span>
  );
}

export function Mono({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("font-mono text-xs text-muted-foreground", className)}>{children}</span>;
}

/**
 * A ruled sheet: every horizontal rule is a row boundary and runs full-bleed; two vertical
 * rules frame the content column. Nothing decorative — every line is a real edge.
 */
export function Sheet({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("relative", className)}>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-1/2 z-10 w-full max-w-7xl -translate-x-1/2 border-x"
      />
      {children}
    </div>
  );
}

export function Row({
  children,
  className,
  inner,
  flush = false,
}: {
  children: ReactNode;
  className?: string;
  inner?: string;
  /** no horizontal padding — the content meets the frame lines */
  flush?: boolean;
}) {
  return (
    <div className={cn("border-t", className)}>
      <div className={cn("relative mx-auto max-w-7xl", !flush && "px-6", inner)}>{children}</div>
    </div>
  );
}

/** One-line pitch for the paid tier, placed where owning the code is the payoff. */
export function Upsell({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs text-muted-foreground", className)}>
      <span className="rounded-full border border-foreground/25 px-1.5 py-px text-[10px] leading-4 text-foreground">Source</span>
      <span>{children}</span>
      <Link href={SOURCE_HREF} className="text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground">
        own the code →
      </Link>
    </p>
  );
}
