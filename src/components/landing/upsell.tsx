import type { ReactNode } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { TEXT_LINK } from "@/components/site/text-link";
import { sourceCta } from "@/flags";
import { cn } from "@/lib/utils";

/** One-line pitch for the paid tier, placed where owning the code is the payoff. */
export async function Upsell({ children, className }: { children: ReactNode; className?: string }) {
  const cta = await sourceCta();
  return (
    <p className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs text-muted-foreground", className)}>
      <Badge variant="outline">Source</Badge>
      <span>{children}</span>
      <Link href={cta.href} className={TEXT_LINK}>
        {cta.upsell}
      </Link>
    </p>
  );
}
