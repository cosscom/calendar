import type { Metadata } from "next";
import Link from "next/link";

import { CodeBlock } from "@/components/docs/code-block";
import { Callout, DocPage, P, Pager, Section } from "@/components/docs/doc-kit";

export const metadata: Metadata = {
  title: "kloq — tokens & access",
  description: "Mint a registry token, wire it into components.json, and install kloq anywhere the CLI runs.",
};

export default function RegistryProPage() {
  return (
    <DocPage
      badge="Registry"
      title="Tokens & access"
      lead={
        <>
          Registry access comes with{" "}
          <Link href="/pricing" className="text-foreground underline">
            kloq Pro
          </Link>{" "}
          — subscription or one-time. Access is a bearer token the shadcn
          CLI sends for you: mint it once, keep it in an environment
          variable, and <code>npx shadcn add</code> works from any machine
          or CI that has it.
        </>
      }
    >
      <Section id="mint" title="1 — Mint your token">
        <P>
          In the hosted app, go to{" "}
          <Link href="/settings?tab=developer" className="text-foreground underline">
            Settings → Developer
          </Link>{" "}
          and press <strong>Generate token</strong>. The plaintext is shown
          exactly once — we store only a hash. <strong>Rotate</strong> mints
          a replacement and kills the old one in the same stroke;{" "}
          <strong>Revoke</strong> just kills it.
        </P>
      </Section>

      <Section id="configure" title="2 — Put it in components.json">
        <P>
          Reference the token as an environment variable — never commit the
          plaintext. The CLI expands <code>&#36;&#123;VAR&#125;</code> from
          your shell or CI environment.
        </P>
        <CodeBlock
          title="components.json"
          lang="json"
          code={`{
  "registries": {
    "@kloq": {
      "url": "https://kloq.dev/r/{name}.json",
      "headers": {
        "Authorization": "Bearer \${KLOQ_REGISTRY_TOKEN}"
      }
    }
  }
}`}
        />
        <CodeBlock
          title="terminal"
          lang="bash"
          code={`export KLOQ_REGISTRY_TOKEN=kloq_...   # or your CI's secret store

npx shadcn@latest add @kloq/kloq`}
        />
      </Section>

      <Section id="semantics" title="What the gate does — and doesn't">
        <P>
          Entitlement is checked at fetch time: an active plan (or a
          lifetime purchase) installs; a lapsed subscription gets a clear
          403 pointing at pricing. Nothing reaches into your codebase —
          every file the CLI already copied is yours, full stop. Lapsing
          stops <em>new</em> installs, not code you own. The token
          authenticates only the registry; it grants nothing else on
          kloq.dev.
        </P>
        <Callout tone="warning">
          Treat the token like any credential: environment variables and CI
          secrets, not dotfiles in a public repo. If one leaks, Rotate in
          Settings → Developer invalidates it instantly.
        </Callout>
      </Section>

      <Section id="errors" title="If the CLI says no">
        <P>
          <code>401 — no token</code>: the header didn&apos;t reach us; check
          the variable is exported in the shell running the CLI.{" "}
          <code>401 — unknown token</code>: it was rotated or revoked; mint a
          fresh one. <code>403</code>: the token is fine but the account has
          no active Pro — the fix lives at{" "}
          <Link href="/pricing" className="text-foreground underline">
            /pricing
          </Link>
          .
        </P>
      </Section>

      <Pager slug="registry-pro" />
    </DocPage>
  );
}
