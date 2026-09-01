import { sourceCta } from "@/flags";
import type { Cta } from "./tiers";

/** One sentence of plan copy, resolved against the flag, for server components that only need the words. */
export async function PlanCopy({ of }: { of: Exclude<keyof Cta, "tiers"> }) {
  const cta = await sourceCta();
  return <>{cta[of]}</>;
}
