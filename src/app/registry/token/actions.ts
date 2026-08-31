"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { sendLinkEmail } from "@/lib/registry-email";
import { findLicensedCustomer, rotateToken } from "@/lib/registry-license";
import { mintLinkKey, parseLinkKey } from "@/lib/registry-token";

const recent = new Map<string, number>();
const THROTTLE_MS = 60_000;

export async function requestLink(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const last = recent.get(email) ?? 0;
  if (/^.+@.+\..+$/.test(email) && Date.now() - last > THROTTLE_MS) {
    recent.set(email, Date.now());
    try {
      const license = await findLicensedCustomer(email);
      if (license) {
        const h = await headers();
        const proto = h.get("x-forwarded-proto") ?? "https";
        const host = h.get("x-forwarded-host") ?? h.get("host") ?? "kloq.dev";
        await sendLinkEmail(email, `${proto}://${host}/registry/token?k=${encodeURIComponent(mintLinkKey(license.customerId))}`);
      }
    } catch (e) {
      console.error("registry token link", e);
    }
  }
  // The answer is the same whether or not the email holds a license.
  redirect("/registry/token?sent=1");
}

export async function rotate(formData: FormData) {
  const k = String(formData.get("k") ?? "");
  const link = parseLinkKey(k);
  if (!link) redirect("/registry/token?expired=1");
  await rotateToken(link.customerId);
  redirect(`/registry/token?k=${encodeURIComponent(k)}&rotated=1`);
}
