import { REGISTRY_ITEMS } from "@/registry/manifest";

export const SOURCE_HREF = "/pricing";
export const CHECKOUT_HREF = "/api/checkout";
export const WAITLIST_HREF = "/waitlist";
export const INSTALL_HREF = "/docs/installation";

const core = REGISTRY_ITEMS.find((item) => item.name === "kloq");

/** What the registry ships, read from its manifest. */
export const SOURCE_FACTS = {
  dependencies: core?.dependencies ?? [],
  blocks: REGISTRY_ITEMS.filter((item) => item.name !== "kloq").map((item) => item.name),
};

/** One vocabulary while selling, another while the waitlist is open. Every label sits beside the href it belongs to. */
export const CTA = {
  source: {
    href: SOURCE_HREF,
    label: "Get the source",
    link: "license the source →",
    upsell: "own the code →",
    nav: "Pricing",
    eyebrow: "free on npm",
    heroTail: "free on npm, or as commercially licensed source",
    heroLine: "free on npm · Source is the paid tier: every file, yours ·",
    heroCta: "Install it",
    heroHref: "#install",
    installTitle: "Free on npm. License the source.",
    installLede:
      "npm gives you the compiled, typed build for free — every feature, every theme. Source is the paid tier: the whole calendar copied into your repo through the shadcn registry under a commercial licence. Same component, same API; the difference is whether it lives in node_modules or in your tree.",
    outro: "Free on npm in about a minute. License the source when you want to bend it.",
    toolsLede: "free on npm, or as commercially licensed source",
    docsHome: "Install it free from npm, or license the source through the shadcn registry.",
    installCta: "Install free from npm",
    installHref: INSTALL_HREF,
    headerCta: "Install",
    siteDescription: "free on npm or available as commercially licensed source",
    tiers: true,
  },
  waitlist: {
    href: WAITLIST_HREF,
    label: "Join waitlist",
    link: "join the waitlist →",
    upsell: "join the waitlist →",
    nav: "Waitlist",
    eyebrow: "coming soon",
    heroTail: "coming soon",
    heroLine: "coming soon · one email when it's your turn",
    heroCta: "Join waitlist",
    heroHref: WAITLIST_HREF,
    installTitle: "Two ways in. Both on the way.",
    installLede:
      "npm gives you the compiled, typed build — every feature, every theme. The registry copies the whole calendar into your repo through the shadcn CLI, as files you can edit. Same component, same API; the difference is whether it lives in node_modules or in your tree. Join the waitlist and we'll email you when yours is ready.",
    outro: "Coming soon. Join the waitlist and we'll email you when it's your turn.",
    toolsLede: "coming soon",
    docsHome: "It's coming soon — join the waitlist and we'll email you when it's your turn.",
    installCta: "Join waitlist",
    installHref: WAITLIST_HREF,
    headerCta: "Join waitlist",
    siteDescription: "coming soon",
    tiers: false,
  },
} as const;

export type Cta = (typeof CTA)[keyof typeof CTA];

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
    blurb: "The whole calendar as licensed files in your repo, through the shadcn registry. Edit anything from the moment it lands.",
    points: [
      "Engine, views, themes, ⌘K and design mode as source",
      "A spring tweak is a line; a custom slot is a file",
      `Add-on blocks: ${SOURCE_FACTS.blocks.join(", ")}`,
      "Nothing updates unless you re-run the CLI",
    ],
    cta: "Get the source",
  },
} as const;
