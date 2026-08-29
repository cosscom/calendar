import type { Metadata } from "next";

import { CodeBlock } from "@/components/docs/code-block";
import { Callout, DocPage, P, Pager, PropsTable, Section } from "@/components/docs/doc-kit";

export const metadata: Metadata = {
  title: "kloq — toolbar & chrome",
  description: "Kloq.Toolbar, Kloq.Nav, Kloq.Reset and useKloq() — the app bar as opt-in composable parts.",
};

export default function ChromePage() {
  return (
    <DocPage
      badge="Customization"
      title="Toolbar & chrome"
      lead={
        <>
          <code>&lt;Kloq&gt;</code> renders no app bar of its own — the
          chrome is opt-in parts you compose as children. It used to render
          its own header, wordmark and all; that made it an app, not a
          component. Now naming the product is the host&apos;s business.
        </>
      }
    >
      <Section id="parts" title="The parts">
        <CodeBlock
          code={`<div className="h-dvh">
  <Kloq>
    <Kloq.Toolbar>
      <h1>My calendar</h1>
      <div className="flex items-center gap-2">
        <Kloq.Nav />
        <Kloq.Reset />
      </div>
    </Kloq.Toolbar>
  </Kloq>
</div>`}
        />
        <PropsTable
          caption="Part"
          rows={[
            ["Kloq.Toolbar", "KloqToolbarProps", <>A bordered app-bar row above the surface. Pure layout — holds no state. With no children it renders the built-in arrangement: nav left, Reset right, no wordmark.</>],
            ["Kloq.Nav", "{ className? }", <>‹ › Today, the range title (with its month/year picker), and the view switcher.</>],
            ["Kloq.Reset", "{ className? }", <>Restore the sample events — through the store, so it hits <code>onCommit</code> and persistence like any other change.</>],
          ]}
        />
        <P>
          The same components are importable by name —{" "}
          <code>KloqToolbar</code>, <code>KloqNav</code>,{" "}
          <code>KloqReset</code> — the statics are a convenience. The
          toolbar&apos;s responsiveness is <code>flex-wrap</code>: below
          ~640px the nav and your controls stack instead of the view
          switcher being squeezed to nothing.
        </P>
      </Section>

      <Section id="why-children" title="Why children, not siblings">
        <P>
          The parts read <code>useKloq()</code> — the same view, anchor date
          and store the grid is using — so they have to be inside the
          provider. Rendering them as children of <code>&lt;Kloq&gt;</code>{" "}
          buys three things a sibling layout would have to re-solve: the
          keyboard layer&apos;s ownership test sees a click on Today as
          landing inside the calendar, so <code>t</code> /{" "}
          <code>←</code> / <code>→</code> keep working; design mode&apos;s
          scope and hover-inspect cover the toolbar; and a host never has to
          prop-drill <code>view</code> / <code>onViewChange</code> to
          reproduce the built-in bar.
        </P>
        <Callout>
          A host that genuinely wants the bar somewhere else on the page can
          still build one from the public <code>view</code> /{" "}
          <code>onViewChange</code> / <code>date</code> /{" "}
          <code>onDateChange</code> props — that is what they are for.
        </Callout>
      </Section>

      <Section id="usekloq" title="useKloq()">
        <P>
          The calendar&apos;s live view state and navigation actions, as one
          object — <code>KloqChrome</code>. Only valid inside{" "}
          <code>&lt;Kloq&gt;</code>: outside it there is no calendar to
          describe, and it throws rather than returning a plausible-looking
          default that would hide the mistake until a button silently did
          nothing.
        </P>
        <PropsTable
          caption="Field"
          rows={[
            ["view", "ViewDescriptor", "The resolved EFFECTIVE view: columns, dates, today's index — after any responsive collapse."],
            ["viewSetting", "KloqView", <>The effective view <em>setting</em> (<code>&quot;week&quot;</code>, <code>3</code>, …), not the shape.</>],
            ["intentView", "KloqView | undefined", "What the consumer asked for, when a narrow box is overriding it. undefined when the two agree."],
            ["collapsed", "boolean | undefined", "True while the box is overriding the view (three days, a day, or a month)."],
            ["narrow", "boolean | undefined", "True below the narrow breakpoint — the nav uses a short title."],
            ["fits", "(view: KloqView) => boolean", "Whether a view fits the box at its current width; the switcher disables the ones that don't."],
            ["date", "Date", "The anchor date the view is resolved around."],
            ["atToday", "boolean", "True when today is inside the visible range."],
            ["lastStep", "StepDirection | null", "Direction of the last range step, for directional animation."],
            ["step(dir)", "(dir) => void", "Step the range by one of the current view's units."],
            ["goToday()", "() => void", "Move the range back onto today."],
            ["switchView(view)", "(view: KloqView) => void", <>Request a view change — reports through <code>onViewChange</code>.</>],
            ["jumpToDay(date)", "(date: Date) => void", "Move the anchor and switch to the day view."],
            ["goToDate(date)", "(date: Date) => void", "Move the anchor, leaving the view alone."],
            ["reset()", "() => void", "Restore the sample events."],
            ["openCommand() / openShortcuts()", "() => void", "Open ⌘K / the ? shortcuts overlay."],
            ["keymap", "Keymap | undefined", "The host's keymap overrides, so chrome that advertises a key shows the real binding."],
          ]}
        />
      </Section>

      <Section id="custom-bar" title="Composing your own bar">
        <CodeBlock
          title="my-toolbar.tsx"
          code={`import { Kloq, useKloq } from "@/components/kloq";

function SaveIndicator() {
  const k = useKloq();
  return (
    <span className="text-xs text-muted-foreground">
      {k.atToday ? "Today" : k.date.toLocaleDateString()}
    </span>
  );
}

<Kloq>
  <Kloq.Toolbar>
    <MyLogo />
    <div className="flex items-center gap-2">
      <SaveIndicator />
      <Kloq.Nav />
      <MyAccountMenu />
    </div>
  </Kloq.Toolbar>
</Kloq>`}
        />
        <P>
          Anything inside the toolbar can call <code>useKloq()</code> — your
          components and the built-ins read the same context, so a custom
          Today button is <code>onClick=&#123;k.goToday&#125;</code> and
          nothing more. Note the distinction the shape encodes:{" "}
          <code>view</code> is what is <em>drawn</em>, <code>viewSetting</code>{" "}
          is the current setting, and <code>intentView</code> remembers what
          you asked for while a narrow box overrides it — chrome that steps
          the range or highlights the active view should read the effective
          one, or ‹ › would step by a week while showing a day.
        </P>
      </Section>

      <Pager slug="chrome" />
    </DocPage>
  );
}
