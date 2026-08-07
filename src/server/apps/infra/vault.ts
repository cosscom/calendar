/**
 * The credential vault — AES-256-GCM over a JSON payload, keyed from
 * `KLOQ_CREDENTIALS_KEY` (32 bytes, base64). The only file that touches
 * crypto for app secrets; everything above trades in opaque ids.
 */

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";

import { db as defaultDb, type Db } from "@/db/client";
import { newId, type UserId } from "@/server/shared";

import type { CredentialVault } from "../application/ports";
import { appCredentials } from "./schema";

const KEY_VERSION = "v1";
const IV_BYTES = 12;

function keyFromEnv(): Buffer {
  const raw = process.env.KLOQ_CREDENTIALS_KEY;
  if (!raw) {
    throw new Error(
      "KLOQ_CREDENTIALS_KEY is not set — generate one with: node -e \"console.log(require('crypto').randomBytes(32).toString('base64'))\"",
    );
  }
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) {
    throw new Error("KLOQ_CREDENTIALS_KEY must be 32 bytes of base64.");
  }
  return key;
}

export function seal(payload: Record<string, string>, key = keyFromEnv()): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const sealed = Buffer.concat([
    cipher.update(JSON.stringify(payload), "utf8"),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), sealed]).toString("base64");
}

export function open(
  ciphertext: string,
  key = keyFromEnv(),
): Record<string, string> | null {
  try {
    const raw = Buffer.from(ciphertext, "base64");
    const iv = raw.subarray(0, IV_BYTES);
    const tag = raw.subarray(IV_BYTES, IV_BYTES + 16);
    const sealed = raw.subarray(IV_BYTES + 16);
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const json = Buffer.concat([decipher.update(sealed), decipher.final()]);
    return JSON.parse(json.toString("utf8")) as Record<string, string>;
  } catch {
    // Wrong key, tampered row, or corrupt data — all read as "no credential".
    return null;
  }
}

export class DrizzleCredentialVault implements CredentialVault {
  constructor(private readonly db: Db = defaultDb) {}

  async seal(input: {
    userId: UserId;
    appId: string;
    payload: Record<string, string>;
  }): Promise<string> {
    const id = newId();
    await this.db.insert(appCredentials).values({
      id,
      userId: input.userId,
      appId: input.appId,
      ciphertext: seal(input.payload),
      keyVersion: KEY_VERSION,
    });
    return id;
  }

  async open(credentialId: string): Promise<Record<string, string> | null> {
    const [row] = await this.db
      .select()
      .from(appCredentials)
      .where(eq(appCredentials.id, credentialId))
      .limit(1);
    return row ? open(row.ciphertext) : null;
  }

  async delete(credentialId: string): Promise<void> {
    await this.db.delete(appCredentials).where(eq(appCredentials.id, credentialId));
  }
}
