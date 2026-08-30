import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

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

export function LiveDot({ className }: { className?: string }) {
  return <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full bg-red-500 motion-safe:animate-pulse", className)} />;
}

export function Eyebrow({ index, children, className }: { index?: string; children: ReactNode; className?: string }) {
  return (
    <p className={cn("flex items-center gap-3 font-mono text-xs text-muted-foreground", className)}>
      {index && <span className="text-red-500 tabular-nums">{index}</span>}
      <span>{children}</span>
    </p>
  );
}

export function Chip({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      {...props}
      className={cn("inline-flex items-center rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] leading-4 text-muted-foreground", className)}
    />
  );
}
