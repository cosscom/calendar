"use client";

/**
 * Settings → Developer: the shadcn registry token.
 *
 * The plaintext exists exactly once, in this pane, right after minting —
 * we store only its hash. Rotation is the same action as minting; the old
 * token dies the moment the new one lands.
 */

import { useState } from "react";
import Link from "next/link";
import { Check, Copy, KeyRound, RotateCcw, Trash2 } from "lucide-react";

import {
  mintRegistryTokenAction,
  revokeRegistryTokenAction,
} from "../registry-actions";
import { Button } from "@/components/ui/button";

export interface RegistryTokenPanelProps {
  /** Pro (or better) — the only tier that can mint. */
  isPro: boolean;
  /** Stored-token metadata; never the token itself. */
  token: { createdAt: string; lastUsedAt: string | null } | null;
}

const fmt = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

function Row({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3">
      {children}
    </div>
  );
}

export function RegistryTokenPanel({ isPro, token }: RegistryTokenPanelProps) {
  const [fresh, setFresh] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [meta, setMeta] = useState(token);

  const mint = async () => {
    setBusy(true);
    setError(null);
    const result = await mintRegistryTokenAction();
    setBusy(false);
    if (!result.ok) return setError(result.error.message);
    setFresh(result.data.token);
    setCopied(false);
    setMeta({ createdAt: new Date().toISOString(), lastUsedAt: null });
  };

  const revoke = async () => {
    setBusy(true);
    setError(null);
    const result = await revokeRegistryTokenAction();
    setBusy(false);
    if (!result.ok) return setError(result.error.message);
    setFresh(null);
    setMeta(null);
  };

  if (!isPro) {
    return (
      <Row>
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="text-sm">Registry token</p>
          <p className="text-xs text-muted-foreground">
            Installs the Pro blocks from the shadcn registry. Available on
            kloq Pro.
          </p>
        </div>
        <Button size="sm" render={<Link href="/pricing" />}>
          See Pro
        </Button>
      </Row>
    );
  }

  return (
    <div className="flex flex-col">
      <Row>
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="text-sm">Registry token</p>
          <p className="text-xs text-muted-foreground">
            {meta
              ? `Created ${fmt(meta.createdAt)} · ${
                  meta.lastUsedAt
                    ? `last used ${fmt(meta.lastUsedAt)}`
                    : "never used"
                }`
              : "No token yet. Mint one and put it in your components.json."}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {meta && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={revoke}
              aria-label="Revoke token"
            >
              <Trash2 />
              Revoke
            </Button>
          )}
          <Button size="sm" disabled={busy} onClick={mint}>
            {meta ? <RotateCcw /> : <KeyRound />}
            {meta ? "Rotate" : "Generate token"}
          </Button>
        </div>
      </Row>

      {fresh && (
        <div className="mx-4 mb-3 flex items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2">
          <code className="min-w-0 flex-1 truncate font-mono text-xs">
            {fresh}
          </code>
          <Button
            size="sm"
            variant="ghost"
            onClick={async () => {
              await navigator.clipboard.writeText(fresh);
              setCopied(true);
            }}
          >
            {copied ? <Check /> : <Copy />}
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
      )}
      {fresh && (
        <p className="px-4 pb-3 text-xs text-muted-foreground">
          This is the only time the token is shown — we store a hash.
          Reference it from components.json as{" "}
          <code className="font-mono">
            &#36;&#123;KLOQ_REGISTRY_TOKEN&#125;
          </code>{" "}
          and export it in your shell or CI. Setup:{" "}
          <Link href="/docs/registry-pro" className="underline">
            docs/registry-pro
          </Link>
          .
        </p>
      )}
      {error && (
        <p className="px-4 pb-3 text-xs text-destructive">{error}</p>
      )}
    </div>
  );
}
