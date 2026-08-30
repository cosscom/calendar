import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Eyebrow({ index, label, className }: { index: string; label: ReactNode; className?: string }) {
  return (
    <p className={cn("flex items-center gap-3 font-mono text-xs text-muted-foreground", className)}>
      <span className="text-red-500 tabular-nums">{index}</span>
      <span>{label}</span>
    </p>
  );
}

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

export function Code({ children }: { children: ReactNode }) {
  return (
    <code className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[0.8125em] text-foreground [overflow-wrap:anywhere]">
      {children}
    </code>
  );
}

export function TextLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a
      href={href}
      className={cn(
        "text-foreground underline decoration-border underline-offset-4 transition-colors hover:decoration-foreground",
        className,
      )}
    >
      {children}
    </a>
  );
}
