import type { Metadata } from "next";

import { Kbd } from "@/components/ui/kbd";
import { CodeBlock } from "@/components/docs/code-block";
import { Callout, DocPage, P, Pager, PropsTable, Section } from "@/components/docs/doc-kit";

export const metadata: Metadata = {
  title: "kloq — command palette",
  description: "⌘K ships with the component, and the registry is open: register your own commands and they rank alongside the built-ins.",
};

export default function CommandPalettePage() {
  return (
    <DocPage
      badge="Interaction"
      title="Command palette"
      lead={
        <>
          <Kbd>⌘K</Kbd> ships with the component, built on one rule borrowed
          from Notion Calendar: <em>if it&apos;s an action, it&apos;s in
          ⌘K</em>. The registry is open — your commands appear grouped
          alongside the built-ins, and registering one is a plain function
          call, no provider, no prop threading.
        </>
      }
    >
      <Section id="register" title="Registering commands">
        <P>
          <code>registerCommands</code> is variadic — pass one command or
          several — and returns an unregister function covering exactly what
          that call added, which makes it a one-liner from an effect:
        </P>
        <CodeBlock
          code={`import { registerCommands } from "@/components/kloq";

useEffect(() => registerCommands(
  {
    id: "app:invite",
    label: "Invite a teammate",
    keywords: "share add member",
    group: "Team",
    run: () => openInviteDialog(),
  },
), []);`}
        />
        <P>
          Ids are stable identity: re-registering an id replaces the command{" "}
          <em>in place</em>, keeping its original slot in the menu — which is
          what stops a toggling command from jumping around as you use it.
        </P>
      </Section>

      <Section id="shape" title="The command shape">
        <PropsTable
          caption="Field"
          rows={[
            ["id", "string", "Stable identity — re-registering the same id replaces it in place."],
            ["label", "string", "What the row says. For a toggle, describe the action (“Hide weekends”), not the state."],
            ["keywords", "string", "Extra words to match on that aren't in the label — synonyms, whatever the user might actually type."],
            ["hint", "string", <>Shortcut hint rendered on the right, e.g. <code>&quot;⌘K&quot;</code>. Purely cosmetic — it binds nothing.</>],
            ["group", "string", "Group heading. Unknown groups render after the built-in ones, in registration order."],
            ["order", "number", "Sort key within a group; lower first, default 0. The sort is stable, so untouched commands hold their slot."],
            ["checked", "boolean", "Live state for toggle-ish commands — the row renders a check when present."],
            ["disabled", "boolean", "Rendered dimmed and non-selectable."],
            ["run", "() => void", "The action."],
          ]}
        />
      </Section>

      <Section id="grouping" title="Grouping and ranking">
        <P>
          Built-in groups have a fixed order —{" "}
          <code>Quick add, Events, Calendar, Navigation, View, Appearance,
          App</code> (<code>COMMAND_GROUPS</code>) — and everything else
          follows, in the order the groups were first seen. A host
          registering a &quot;Demo&quot; group can never reshuffle itself
          above Navigation, and two host groups keep their registration
          order. A command that names no group lands in{" "}
          <code>DEFAULT_COMMAND_GROUP</code> (&quot;Commands&quot;). Empty
          groups are never emitted.
        </P>
        <P>
          Matching is deliberately simple: the query is folded (lowercased,
          diacritics stripped — &quot;Rosé&quot; is findable by typing
          &quot;rose&quot;), then every whitespace-separated token must
          appear somewhere in the label + keywords. AND across tokens,
          substring within one, order never matters — and an empty query
          matches everything, so the unfiltered menu is the same code path
          as the filtered one.
        </P>
      </Section>

      <Section id="pure-half" title="The pure half, exported">
        <P>
          Grouping and matching live outside React so the rules that decide
          what the menu looks like are unit-testable without rendering.
          They&apos;re exported for hosts building their own palette
          surfaces:
        </P>
        <CodeBlock
          code={`import {
  getCommands,       // current commands, in registration order
  subscribeCommands, // fires when the set changes
  clearCommands,     // test/teardown helper — drops everything
  groupCommands,     // bucket into ordered CommandGroupModel[]
  matchesQuery,      // the AND-of-tokens matcher
  normalizeQuery,    // lowercase, diacritics stripped, whitespace collapsed
} from "@/components/kloq";`}
        />
        <Callout>
          The registry is module-level, like the design-mode network sim: one
          per page, shared by every <code>&lt;Kloq&gt;</code> on it. That is
          the point — a page has one <Kbd>⌘K</Kbd>, and everything actionable
          belongs in it.
        </Callout>
      </Section>

      <Pager slug="command-palette" />
    </DocPage>
  );
}
