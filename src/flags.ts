import { flag } from "flags/next";
import { vercelAdapter } from "@flags-sdk/vercel";
import { CTA } from "@/components/landing/tiers";

/** Waitlist mode: every source CTA becomes "Join waitlist" and /pricing redirects to /waitlist. */
export const waitlist = flag<boolean>({
  key: "waitlist",
  adapter: vercelAdapter(),
  defaultValue: false,
  description: "Source is invite-only: CTAs say Join waitlist, /pricing redirects to /waitlist",
  options: [
    { value: false, label: "Off" },
    { value: true, label: "On" },
  ],
});

/** Where the paid-tier links go and what they say, given the flag. */
export async function sourceCta() {
  return (await waitlist()) ? CTA.waitlist : CTA.source;
}
