/**
 * Stateless registry tokens. A token is `kloq_<b64(customerId:generation)>.<sig>`,
 * signed with KLOQ_TOKEN_SECRET — Stripe customer metadata holds the current
 * generation, so rotation is a metadata bump and recovery is re-derivation.
 */

import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

const LINK_TTL_SECONDS = 30 * 60;

export const tokenConfigured = () => Boolean(process.env.KLOQ_TOKEN_SECRET);

function secret(): string {
  const s = process.env.KLOQ_TOKEN_SECRET;
  if (!s) throw new Error("KLOQ_TOKEN_SECRET is not set");
  return s;
}

const b64 = (buf: Buffer) => buf.toString("base64url");

function sign(context: string, payload: string): string {
  return b64(createHmac("sha256", secret()).update(`${context}:${payload}`).digest().subarray(0, 16));
}

function verify(context: string, payload: string, sig: string): boolean {
  const expected = Buffer.from(sign(context, payload), "base64url");
  const got = Buffer.from(sig, "base64url");
  return expected.length === got.length && timingSafeEqual(expected, got);
}

function split(payload: string): [string, number] {
  const i = payload.lastIndexOf(":");
  return [payload.slice(0, i), Number(payload.slice(i + 1))];
}

export function mintToken(customerId: string, generation: number): string {
  const payload = `${customerId}:${generation}`;
  return `kloq_${b64(Buffer.from(payload))}.${sign("token", payload)}`;
}

export function parseToken(token: string): { customerId: string; generation: number } | null {
  const m = /^kloq_([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(token);
  if (!m) return null;
  const payload = Buffer.from(m[1], "base64url").toString();
  if (!verify("token", payload, m[2])) return null;
  const [customerId, generation] = split(payload);
  return customerId && Number.isInteger(generation) ? { customerId, generation } : null;
}

/** Short-lived key for the magic link on /registry/token. */
export function mintLinkKey(customerId: string): string {
  const payload = `${customerId}:${Math.floor(Date.now() / 1000) + LINK_TTL_SECONDS}`;
  return `${b64(Buffer.from(payload))}.${sign("link", payload)}`;
}

export function parseLinkKey(key: string): { customerId: string } | null {
  const m = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(key);
  if (!m) return null;
  const payload = Buffer.from(m[1], "base64url").toString();
  if (!verify("link", payload, m[2])) return null;
  const [customerId, exp] = split(payload);
  return customerId && exp * 1000 > Date.now() ? { customerId } : null;
}
