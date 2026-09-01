/**
 * One-time Stripe provisioning for the paid registry. Idempotent — re-running
 * finds what exists. Needs STRIPE_SECRET_KEY (env or .env.local); prints the
 * env vars to add.
 *
 *   node scripts/setup-stripe.mjs [site-origin]   # default https://kloq.dev
 */

import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import Stripe from "stripe";

const SITE = process.argv[2] ?? "https://kloq.dev";
const WEBHOOK_URL = `${SITE}/api/stripe/webhook`;
const WEBHOOK_EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "charge.refunded",
  "charge.dispute.created",
];

function envLocal(name) {
  if (process.env[name]) return process.env[name];
  try {
    const line = readFileSync(new URL("../.env.local", import.meta.url), "utf8")
      .split("\n")
      .find((l) => l.startsWith(`${name}=`));
    return line?.slice(name.length + 1).trim().replace(/^["']|["']$/g, "");
  } catch {
    return undefined;
  }
}

const key = envLocal("STRIPE_SECRET_KEY");
if (!key) {
  console.error("STRIPE_SECRET_KEY not found in env or .env.local — run `vercel env pull` first.");
  process.exit(1);
}
const stripe = new Stripe(key);
const out = {};

let product = (await stripe.products.search({ query: "active:'true' AND metadata['kloq']:'source'" })).data[0];
if (product) {
  console.log(`product exists: ${product.id} (${product.name})`);
} else {
  product = await stripe.products.create({
    name: "kloq Source",
    description: "The whole calendar as source in your repo, through the shadcn registry. One-time, per team.",
    metadata: { kloq: "source", kloq_license: "1.0-2026-09-01" },
  });
  console.log(`product created: ${product.id}`);
}

const prices = (await stripe.prices.list({ product: product.id, active: true, limit: 10 })).data;
let price = prices.find((p) => p.currency === "usd" && p.unit_amount === 299_00 && !p.recurring);
if (price) {
  console.log(`price exists: ${price.id} ($${price.unit_amount / 100})`);
} else {
  price = await stripe.prices.create({ product: product.id, currency: "usd", unit_amount: 299_00 });
  console.log(`price created: ${price.id}`);
}
out.KLOQ_STRIPE_PRICE_ID = price.id;

const hooks = (await stripe.webhookEndpoints.list({ limit: 100 })).data;
let hook = hooks.find((h) => h.url === WEBHOOK_URL);
if (hook) {
  if (WEBHOOK_EVENTS.some((e) => !hook.enabled_events.includes(e))) {
    hook = await stripe.webhookEndpoints.update(hook.id, { enabled_events: WEBHOOK_EVENTS });
    console.log(`webhook updated: ${hook.id} (events refreshed)`);
  } else {
    console.log(`webhook exists: ${hook.id}`);
  }
  console.log("  its signing secret is only shown at creation (see the Stripe dashboard)");
} else {
  hook = await stripe.webhookEndpoints.create({ url: WEBHOOK_URL, enabled_events: WEBHOOK_EVENTS });
  console.log(`webhook created: ${hook.id} → ${WEBHOOK_URL}`);
  out.STRIPE_WEBHOOK_SECRET = hook.secret;
}

if (!envLocal("KLOQ_TOKEN_SECRET")) out.KLOQ_TOKEN_SECRET = randomBytes(32).toString("hex");

console.log("\nAdd to .env.local and to Vercel (vercel env add NAME production):\n");
for (const [name, value] of Object.entries(out)) console.log(`${name}=${value}`);
