/**
 * The two ways in, and where "buy" goes.
 *
 * `CHECKOUT_HREF` redirects to a fresh Stripe Checkout Session; deployments
 * without a Stripe key fall back to the registry docs.
 */
export const SOURCE_HREF = "/pricing";
export const CHECKOUT_HREF = "/api/checkout";
export const WAITLIST_HREF = "/waitlist";

/** What the paid-tier links say and where they go — Source when selling, waitlist when the flag is on. */
export const CTA = {
  source: {
    href: SOURCE_HREF,
    label: "Get the source",
    link: "license the source →",
    upsell: "own the code →",
    nav: "Pricing",
    tagline: "Source is the paid tier: every file, yours",
  },
  waitlist: {
    href: WAITLIST_HREF,
    label: "Join waitlist",
    link: "join the waitlist →",
    upsell: "join the waitlist →",
    nav: "Waitlist",
    tagline: "Source is invite-only, for now",
  },
} as const;

export const PRICE = { amount: 299, currency: "$", cadence: "one-time", scope: "per team" } as const;

export const TIERS = {
  free: {
    name: "npm",
    tag: "free",
    blurb: "The compiled, typed build in node_modules. Every feature, every theme, design mode included.",
    points: ["npm install kloq", "All six views, nineteen themes, ⌘K, design mode", "Updates with npm update"],
    cta: "Install free",
  },
  source: {
    name: "Source",
    tag: "paid",
    blurb: "The whole calendar as commercially licensed files in your repo, through the shadcn registry. Edit anything from the moment it lands.",
    points: [
      "Engine, views, themes, ⌘K and design mode as source",
      "A spring tweak is a line; a custom slot is a file",
      "Add-on blocks: calendar, utc-gutter, zone-gutter",
      "Nothing updates unless you re-run the CLI",
    ],
    cta: "Get the source",
  },
} as const;
