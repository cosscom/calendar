import type { Metadata } from "next";
import Link from "next/link";

import { CodeBlock } from "@/components/docs/code-block";
import { Callout, DocPage, P, Pager, PropsTable, Section } from "@/components/docs/doc-kit";
import { REGISTRY_ITEMS } from "@/registry/manifest";

export const metadata: Metadata = {
  title: "kloq — the registry",
  description: "How kloq ships: pro blocks delivered by the shadcn CLI as source you own. No npm package.",
};

export default function RegistryPage() {
  return (
    <DocPage
      badge="Registry"
      title="The registry"
      lead={
        <>
          kloq has no npm package — the registry <em>is</em> the product.
          Every item is a pro block delivered by the shadcn CLI as source
          files copied into your project: the calendar itself, and the
          add-on blocks built around it. You own the code from the moment it
          lands.
        </>
      }
    >
      <Section id="setup" title="Point the CLI at kloq">
        <P>
          Add the registry to your <code>components.json</code> once with
          your token (<Link href="/docs/registry-pro" className="text-foreground underline">Tokens &amp; access</Link>),
          then install items by name with the <code>@kloq</code> namespace.
        </P>
        <CodeBlock
          title="components.json"
          lang="json"
          code={`{
  "registries": {
    "@kloq": {
      "url": "https://kloq.dev/r/{name}.json",
      "headers": { "Authorization": "Bearer \${KLOQ_REGISTRY_TOKEN}" }
    }
  }
}`}
        />
        <CodeBlock
          title="terminal"
          lang="bash"
          code={`npx shadcn@latest add @kloq/kloq            # the calendar
npx shadcn@latest add @kloq/booking-picker  # blocks built on it`}
        />
      </Section>

      <Section id="catalog" title="The catalog">
        <PropsTable
          caption="Item"
          rows={REGISTRY_ITEMS.map((item) => [
            `@kloq/${item.name}`,
            item.type.replace("registry:", ""),
            item.description,
          ])}
        />
        <P>
          <code>@kloq/kloq</code> is the whole library — the drag engine,
          every view, themes, the ⌘K palette, design mode — landing under{" "}
          <code>components/kloq/</code>. The other items declare it as a
          registry dependency, so the CLI pulls the calendar in
          automatically the first time you install any block.
        </P>
        <Callout>
          The machine-readable index lives at{" "}
          <code>https://kloq.dev/r/registry.json</code> — item metadata is
          public; fetching any item&apos;s files requires the token.
        </Callout>
      </Section>

      <Section id="why-registry" title="Why source, not a dependency">
        <P>
          A calendar this opinionated is <em>meant</em> to be edited — a
          package would put a wall between you and the springs. Source in
          your repo means a custom slot is just another file, a theme tweak
          is a CSS edit, and nothing updates under you unless you re-run the
          CLI on purpose. The trade is honest: you take ownership, and
          ownership is the feature.
        </P>
      </Section>

      <Pager slug="registry" />
    </DocPage>
  );
}
