import type { Metadata } from "next";

import { Kbd } from "@/components/ui/kbd";
import { CodeBlock } from "@/components/docs/code-block";
import { Callout, DocPage, P, Pager, Section } from "@/components/docs/doc-kit";

export const metadata: Metadata = {
  title: "kloq — design mode",
  description: "⌥D: annotation pins, live computed-style inspect, and the craft bus streaming drag physics frame by frame.",
};

export default function DesignModePage() {
  return (
    <DocPage
      badge="Interaction"
      title="Design mode"
      lead={
        <>
          Press <Kbd>⌥D</Kbd> and the calendar annotates its own craft:
          Figma-style pins explaining the details, a hover inspector reading
          computed styles live, and a panel streaming the drag engine&apos;s
          physics frame by frame. It ships on by default because it{" "}
          <em>is</em> the product pitch — and turns off with one prop.
        </>
      }
    >
      <Section id="prop" title="The prop">
        <CodeBlock
          code={`<Kloq designMode />                  // default: on, with the hint pill
<Kloq designMode={{ hint: false }} />  // on, but no ⌥D hint pill
<Kloq designMode={false} />            // off entirely`}
        />
        <P>
          The toggle follows the same keyboard-scope rules as everything
          else: <Kbd>⌥D</Kbd> fires when the calendar owns the keyboard, or
          page-wide with <code>globalShortcuts</code>.
        </P>
      </Section>

      <Section id="pins" title="Annotation pins">
        <P>
          The calendar marks elements with <code>data-craft</code>{" "}
          attributes; the overlay finds them and renders authored notes
          beside them — &quot;4px of intent&quot;, &quot;Visible
          magnetism&quot;, &quot;The weld&quot;, &quot;Origin ghost&quot;.
          The notes live in <code>PINS</code> (with{" "}
          <code>PIN_ORDER</code>), exported from{" "}
          <code>@/components/kloq/design-mode</code>; ids present in the table but absent
          from the DOM are simply skipped, so a host that swapped a slot
          loses only that slot&apos;s pins.
        </P>
      </Section>

      <Section id="craft-bus" title="The craft bus">
        <P>
          Every drag publishes to <code>craftBus</code> at rAF cadence with
          zero React involvement — the inspector reads it imperatively, and
          so can you:
        </P>
        <CodeBlock
          code={`import { craftBus, type CraftEvent } from "@/components/kloq";

const off = craftBus.subscribe((e: CraftEvent) => {
  if (e.type === "drag:frame") {
    // e.frame: kind, id, velocity (px/s, smoothed),
    // rect, startMin/endMin (snapped), dayIndex, pointer
  }
  if (e.type === "drag:end") console.log("cancelled:", e.cancelled);
});`}
        />
        <P>
          Events are <code>drag:start</code>, <code>drag:frame</code>,{" "}
          <code>drag:end</code> (with <code>cancelled</code>), and{" "}
          <code>design-mode</code>; <code>craftBus.frame</code> holds the
          last published frame, <code>null</code> when idle.{" "}
          <code>DragKind</code> is{" "}
          <code>&quot;create&quot; | &quot;move&quot; | &quot;resize-start&quot;
          | &quot;resize-end&quot;</code>. Subscribers should write to refs
          or the DOM — never <code>setState</code> per frame.
        </P>
        <Callout>
          The settle and cancel animations run through WAAPI with a damped
          spring sampled into a CSS <code>linear()</code> easing —{" "}
          <code>springLinear(stiffness?, damping?, samples?)</code> is
          exported, so the exact curves the engine uses are yours too.
        </Callout>
      </Section>

      <Section id="network" title="The network panel">
        <P>
          Design mode stays generic: an app that runs a simulated (or real)
          network can register a handle and the inspector grows a Network
          section — latency and failure-rate controls, in-flight count, last
          result. Nothing renders when no sim is registered.
        </P>
        <CodeBlock
          code={`import { registerNetworkSim, type NetworkSimHandle } from "@/components/kloq/design-mode";

registerNetworkSim(myHandle); // once at mount
registerNetworkSim(null);     // teardown`}
        />
        <P>
          The handle exposes <code>getLatency</code>/<code>setLatency</code>,{" "}
          <code>getFailureRate</code>/<code>setFailureRate</code>,{" "}
          <code>getInFlight</code>, <code>getLastResult</code>, a{" "}
          <code>subscribe</code>, and optional{" "}
          <code>getEnabled</code>/<code>setEnabled</code> so design mode can
          switch the sim itself — register once, let the inspector drive.
        </P>
      </Section>

      <Section id="subpath" title="The design-mode module">
        <P>
          The full surface is importable on its own for custom tooling:{" "}
          <code>DesignModeProvider</code> / <code>useDesignMode</code>,{" "}
          <code>DesignModeOverlay</code>, <code>DesignModeHint</code>,{" "}
          <code>KloqDesignMode</code>, the pins, and the network-sim
          registry. You only need it for building surfaces of your own —{" "}
          <Kbd>⌥D</Kbd> inside <code>&lt;Kloq&gt;</code> works with no
          imports at all.
        </P>
      </Section>

      <Pager slug="design-mode" />
    </DocPage>
  );
}
