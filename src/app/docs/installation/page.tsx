import type { Metadata } from "next";
import Link from "next/link";

import { CodeBlock } from "@/components/docs/code-block";
import { Callout, DocPage, P, Pager, PropsTable, Section } from "@/components/docs/doc-kit";

export const metadata: Metadata = {
  title: "kloq — installation",
  description: "kloq ships through the shadcn registry only — one CLI command and the calendar source lands in your repo.",
};

export default function InstallationPage() {
  return (
    <DocPage
      badge="Getting started"
      title="Installation"
      lead={
        <>
          kloq is not on npm. It ships through the shadcn registry: one CLI
          command copies the whole calendar — engine, views, themes, design
          mode — into your repo as source you own. A pro block, in the most
          literal sense.
        </>
      }
    >
      <Section id="token" title="1 — Get your token">
        <P>
          Every registry item is part of{" "}
          <Link href="/pricing" className="text-foreground underline">
            kloq Pro
          </Link>
          . Mint a registry token in{" "}
          <Link href="/settings?tab=developer" className="text-foreground underline">
            Settings → Developer
          </Link>{" "}
          and export it where the CLI runs — full walkthrough on the{" "}
          <Link href="/docs/registry-pro" className="text-foreground underline">
            Tokens &amp; access
          </Link>{" "}
          page.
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
      </Section>

      <Section id="install" title="2 — Install the calendar">
        <CodeBlock
          title="terminal"
          lang="bash"
          code={`npx shadcn@latest add @kloq/kloq`}
        />
        <P>
          That lands the library under <code>components/kloq/</code> and
          installs its five npm dependencies (<code>@base-ui/react</code>,{" "}
          <code>class-variance-authority</code>, <code>clsx</code>,{" "}
          <code>lucide-react</code>, <code>tailwind-merge</code>).{" "}
          <code>react</code> ≥ 19 and Tailwind CSS v4 are assumed — the same
          assumptions every shadcn project already meets.
        </P>
      </Section>

      <Section id="stylesheet" title="3 — Import the stylesheet">
        <P>
          Every token, spring and theme lives in one stylesheet in the
          copied tree. Import it once, anywhere above the component — the
          root layout is the usual place.
        </P>
        <CodeBlock
          title="app/layout.tsx"
          code={`import "@/components/kloq/styles/kloq.css";`}
        />
        <Callout>
          The stylesheet is scoped: kloq&apos;s tokens live on its own root
          element and its themes are activated by a{" "}
          <code>data-kloq-theme</code> attribute, so it will not restyle the
          rest of your page.
        </Callout>
      </Section>

      <Section id="entry-points" title="What you now own">
        <P>
          The copied tree is a normal part of your codebase — edit anything.
          Four modules matter day to day:
        </P>
        <PropsTable
          caption="Import"
          rows={[
            ["@/components/kloq", "component + API", <>The <code>&lt;Kloq&gt;</code> component, chrome parts, types, store helpers, the command registry, quick add, ICS.</>],
            ["@/components/kloq/lib/themes", "theme system", <>The fourteen themes, <code>setTheme</code> / <code>setScheme</code>, and the pre-paint restore script for zero-flash SSR.</>],
            ["@/components/kloq/settings", "settings dialog", <>The optional preferences dialog and its <code>KloqPreferences</code> model — for hosts without their own settings screen.</>],
            ["@/components/kloq/design-mode", "inspector", "The ⌥D design-mode surface, importable on its own for custom tooling."],
            ["@/components/kloq/styles/kloq.css", "stylesheet", "The single stylesheet. Import once."],
          ]}
        />
      </Section>

      <Section id="requirements" title="Requirements">
        <P>
          React 19+, Tailwind CSS v4, a browser with pointer events and
          WAAPI (every evergreen browser), and a container with a real
          height — <code>&lt;Kloq&gt;</code> is <code>h-full</code> and
          renders into whatever box you give it. There is no window-level
          layout: two calendars on one page work fine.
        </P>
      </Section>

      <Pager slug="installation" />
    </DocPage>
  );
}
