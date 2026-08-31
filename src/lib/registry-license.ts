/**
 * Stripe is the database. A "license" is a Stripe customer with
 * `metadata.kloq = "source"`; `kloq_token_generation` versions the token and
 * `kloq_revoked` kills it after a refund or dispute.
 */

import "server-only";
import type Stripe from "stripe";
import { mintToken } from "@/lib/registry-token";
import { stripe } from "@/lib/stripe";

export type License = { customerId: string; generation: number; email: string | null };

export type LicenseState = { state: "ok"; generation: number } | { state: "missing" } | { state: "revoked" };

const asLicense = (c: Stripe.Customer): License => ({
  customerId: c.id,
  generation: Number(c.metadata.kloq_token_generation ?? "1"),
  email: c.email ?? null,
});

const cache = new Map<string, { value: LicenseState; expires: number }>();
const CACHE_TTL_MS = 5 * 60 * 1000;

export async function ensureLicensed(customerId: string): Promise<License> {
  const c = await stripe().customers.retrieve(customerId);
  if (c.deleted) throw new Error(`Stripe customer ${customerId} is deleted`);
  if (c.metadata.kloq === "source" && c.metadata.kloq_token_generation) return asLicense(c);
  const updated = await stripe().customers.update(customerId, {
    metadata: { kloq: "source", kloq_token_generation: c.metadata.kloq_token_generation ?? "1" },
  });
  cache.delete(customerId);
  return asLicense(updated);
}

export async function licenseState(customerId: string): Promise<LicenseState> {
  const hit = cache.get(customerId);
  if (hit && hit.expires > Date.now()) return hit.value;

  let value: LicenseState;
  try {
    const c = await stripe().customers.retrieve(customerId);
    value =
      c.deleted || c.metadata.kloq !== "source"
        ? { state: "missing" }
        : c.metadata.kloq_revoked === "true"
          ? { state: "revoked" }
          : { state: "ok", generation: Number(c.metadata.kloq_token_generation ?? "1") };
  } catch (e) {
    if ((e as { code?: string }).code !== "resource_missing") throw e;
    value = { state: "missing" };
  }
  cache.set(customerId, { value, expires: Date.now() + CACHE_TTL_MS });
  return value;
}

export function currentToken(license: License): string {
  return mintToken(license.customerId, license.generation);
}

/** Bumps the generation: every previously issued token stops working. */
export async function rotateToken(customerId: string): Promise<string> {
  const license = await ensureLicensed(customerId);
  const generation = license.generation + 1;
  await stripe().customers.update(customerId, {
    metadata: { kloq_token_generation: String(generation) },
  });
  cache.delete(customerId);
  return mintToken(customerId, generation);
}

export async function revokeLicense(customerId: string): Promise<void> {
  await stripe().customers.update(customerId, { metadata: { kloq_revoked: "true" } });
  cache.delete(customerId);
}

export async function findLicensedCustomer(email: string): Promise<License | null> {
  const escaped = email.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const found = await stripe().customers.search({
    query: `email:'${escaped}' AND metadata['kloq']:'source'`,
    limit: 10,
  });
  const c = found.data.find((c) => c.metadata.kloq_revoked !== "true");
  return c ? asLicense(c) : null;
}
