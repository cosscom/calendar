import Link from "next/link";
import { Button, type ButtonProps } from "@/components/ui/button";
import { sourceCta } from "@/flags";
import type { Cta } from "./tiers";

type CopyKey = Exclude<keyof Cta, "tiers" | "href" | "installHref" | "heroHref">;

/** One string of plan copy, resolved against the flag. */
export async function PlanCopy({ of }: { of: CopyKey }) {
  const cta = await sourceCta();
  return <>{cta[of]}</>;
}

/** The install action: label and destination resolved together. "Install free from npm" → docs, or "Join waitlist" → /waitlist. */
export async function InstallCta(props: Omit<ButtonProps, "render" | "children">) {
  const cta = await sourceCta();
  return (
    <Button {...props} render={<Link href={cta.installHref} />}>
      {cta.installCta}
    </Button>
  );
}

/** The source action: "Get the source" → /pricing, or "Join waitlist" → /waitlist. */
export async function SourceCta(props: Omit<ButtonProps, "render" | "children">) {
  const cta = await sourceCta();
  return (
    <Button {...props} render={<Link href={cta.href} />}>
      {cta.label}
    </Button>
  );
}
