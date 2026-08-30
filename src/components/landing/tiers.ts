/**
 * The two ways in, and where "buy" goes.
 *
 * `CHECKOUT_HREF` is the one place the purchase points — swap it for the checkout URL once
 * there is one; every accept/buy action on the site reads it. `PRICE` is a placeholder until
 * the real number is set.
 */
export const SOURCE_HREF = "/pricing";
export const CHECKOUT_HREF = "/docs/registry";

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
    blurb: "The whole calendar as files in your repo, through the shadcn registry. Edit anything — you own it from the moment it lands.",
    points: [
      "Engine, views, themes, ⌘K and design mode as source",
      "A spring tweak is a line; a custom slot is a file",
      "Add-on blocks: calendar, utc-gutter, zone-gutter",
      "Nothing updates unless you re-run the CLI",
    ],
    cta: "Get the source",
  },
} as const;
