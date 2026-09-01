import type { ReactNode } from "react";
import Link from "next/link";
import { sourceCta } from "@/flags";
import { cn } from "@/lib/utils";

/** One-line pitch for the paid tier, placed where owning the code is the payoff. */
export async function Upsell({ children, className }: { children: ReactNode; className?: string }) {
  const cta = await sourceCta();
  return (
    <p className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs text-muted-foreground", className)}>
      <span className="rounded-full border border-foreground/25 px-1.5 py-px text-[10px] leading-4 text-foreground">Source</span>
      <span>{children}</span>
      <Link href={cta.href} className="text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground">
        {cta.upsell}
      </Link>
    </p>
  );
}
