import { readFileSync } from "node:fs";
import type { BrowserContext } from "@playwright/test";
import { encryptOverrides } from "flags";

function secret(): string | undefined {
  if (process.env.FLAGS_SECRET) return process.env.FLAGS_SECRET;
  for (const file of [".env.local", ".env"]) {
    try {
      const match = /^FLAGS_SECRET=(.*)$/m.exec(readFileSync(file, "utf8"));
      if (match) return match[1].trim().replace(/^["']|["']$/g, "");
    } catch {
      // no such file
    }
  }
}

export const canOverrideFlags = Boolean(secret());

/** Pins the `waitlist` flag for one browser context with the signed cookie the Flags SDK reads. */
export async function setWaitlist(context: BrowserContext, on: boolean, baseURL: string) {
  const value = await encryptOverrides({ waitlist: on }, secret());
  await context.addCookies([{ name: "vercel-flag-overrides", value, url: baseURL }]);
}
