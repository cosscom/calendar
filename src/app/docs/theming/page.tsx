import type { Metadata } from "next";

import { CodeBlock } from "@/components/docs/code-block";
import { Callout, DocPage, P, Pager, PropsTable, Section } from "@/components/docs/doc-kit";

export const metadata: Metadata = {
  title: "kloq — theming",
  description: "Fourteen themes across two families, light and dark schemes inside every one, and a zero-flash SSR restore script.",
};

export default function ThemingPage() {
  return (
    <DocPage
      badge="Customization"
      title="Theming"
      lead={
        <>
          Fourteen themes, each shipping light <em>and</em> dark token
          blocks, all driven from the <code>@/components/kloq/lib/themes</code> module. A
          theme is a set of coss token overrides in CSS; this module is the
          metadata and the apply/persist side.
        </>
      }
    >
      <Section id="how-it-works" title="How a theme works">
        <P>
          Each theme is a <code>[data-kloq-theme=&quot;&lt;id&gt;&quot;]</code>{" "}
          block in the stylesheet that re-points the coss custom properties
          (<code>--background</code>, <code>--primary</code>,{" "}
          <code>--radius</code>, …) for <em>both</em> light and dark schemes
          — so the light/dark toggle keeps working inside any theme.{" "}
          <code>setTheme</code> stamps the attribute on{" "}
          <code>&lt;html&gt;</code>, persists to localStorage, and (motion
          permitting) wraps the swap in a ~200ms crossfade so the reveal
          reads as one deliberate transition instead of a hard repaint.
        </P>
        <CodeBlock
          code={`import { THEMES, setTheme, setScheme } from "@/components/kloq/lib/themes";

setTheme("midnight"); // stamps <html data-kloq-theme="midnight">, persists
setScheme("dark");    // "light" | "dark" | "system"`}
        />
        <P>
          The default theme is <code>&quot;coss&quot;</code> — picking it{" "}
          <em>removes</em> the attribute and the stored key rather than
          setting them, so an untouched install carries no state at all.
        </P>
      </Section>

      <Section id="the-themes" title="The two families">
        <P>
          Seven <strong>coss</strong> themes are authored directly against
          the coss token palette: Coss, Midnight, Paper, Forest, Ultraviolet,
          Terminal and Rosé. Seven <strong>editor</strong> themes are ports
          of well-known code-editor palettes — Dracula, Nord, Tokyo Night,
          Catppuccin, Gruvbox, Solarized and One. Each editor port uses a
          real upstream light <em>and</em> dark palette (Catppuccin Mocha /
          Latte, One Dark / One Light — no invented counterparts), mapped
          onto coss&apos;s semantic tokens. Every entry in{" "}
          <code>THEMES</code> carries its metadata: an <code>id</code>, a
          display <code>name</code>, a three-color <code>swatch</code> for
          picker chips, its <code>family</code>, the scheme it was originally
          designed in (<code>origin</code>), and an upstream{" "}
          <code>credit</code>.
        </P>
        <CodeBlock
          code={`import { THEMES, type KloqTheme } from "@/components/kloq/lib/themes";

THEMES.map((t) => t.id);
// "coss" | "midnight" | "paper" | "forest" | "ultraviolet" | "terminal"
// | "rose" | "dracula" | "nord" | "tokyo-night" | "catppuccin"
// | "gruvbox" | "solarized" | "one"`}
        />
      </Section>

      <Section id="schemes" title="Light, dark, and system">
        <P>
          The scheme is a second, independent axis. <code>.dark</code> on{" "}
          <code>&lt;html&gt;</code> is the coss convention — a host that
          already drives that class can ignore kloq&apos;s scheme API
          entirely; the module only touches the class once{" "}
          <code>setScheme</code> is called. <code>&quot;system&quot;</code>{" "}
          clears the stored preference and follows the OS from then on;{" "}
          <code>watchSystemScheme</code> keeps it live across OS changes and
          returns an unsubscribe.
        </P>
        <CodeBlock
          code={`import {
  getScheme,      // the stored preference — may be "system"
  resolveScheme,  // what's on screen — "system" collapsed to light/dark
  toggleScheme,   // light ⇄ dark, resolving "system" first
  watchSystemScheme,
} from "@/components/kloq/lib/themes";

const off = watchSystemScheme(); // re-applies on OS changes while pref is "system"`}
        />
      </Section>

      <Section id="ssr" title="Zero-flash SSR restore">
        <P>
          Theme and scheme persist in localStorage, which the server cannot
          read — so a server-rendered page would flash the default theme
          before hydration. <code>THEME_RESTORE_SCRIPT</code> is a tiny
          inline script that restores <em>both axes</em> before first paint;
          without the scheme half, a dark preference flashes light on every
          load.
        </P>
        <CodeBlock
          title="app/layout.tsx"
          code={`import { THEME_RESTORE_SCRIPT } from "@/components/kloq/lib/themes";

// in your document <head>, before first paint:
<script dangerouslySetInnerHTML={{ __html: THEME_RESTORE_SCRIPT }} />`}
        />
        <Callout>
          The script also reads the pre-rename storage keys
          (<code>chrono-theme</code> / <code>chrono-scheme</code>) as
          fallbacks, so upgrading from an older install never resets
          anyone&apos;s theme.
        </Callout>
      </Section>

      <Section id="api" title="The full surface">
        <PropsTable
          caption="Export"
          rows={[
            ["THEMES", "KloqTheme[]", "All fourteen themes with id, name, swatch, family, origin and credit."],
            ["setTheme(id)", "(id: string) => void", <>Stamps <code>data-kloq-theme</code>, persists, crossfades. <code>&quot;coss&quot;</code> clears both.</>],
            ["getTheme()", "() => string", <>The active theme id; <code>&quot;coss&quot;</code> on the server or when unset.</>],
            ["setScheme(pref)", "(pref: KloqScheme) => void", <>Applies and persists <code>&quot;light&quot; | &quot;dark&quot; | &quot;system&quot;</code>.</>],
            ["getScheme()", "() => KloqScheme", "The stored preference — may be \"system\"."],
            ["resolveScheme(pref?)", "() => \"light\" | \"dark\"", "What's actually on screen, \"system\" collapsed."],
            ["toggleScheme()", "() => \"light\" | \"dark\"", "Flip light ⇄ dark; returns what it landed on."],
            ["watchSystemScheme()", "() => () => void", "Follow OS changes while the preference is \"system\". Returns unsubscribe."],
            ["THEME_RESTORE_SCRIPT", "string", "The pre-paint inline restore script for SSR."],
            ["THEME_STORAGE_KEY / SCHEME_STORAGE_KEY", "string", <>The localStorage keys (<code>kloq-theme</code> / <code>kloq-scheme</code>), plus <code>LEGACY_*</code> twins.</>],
          ]}
        />
        <P>
          Reduced motion is honored throughout: with{" "}
          <code>prefers-reduced-motion</code> set, the crossfade is skipped
          and swaps apply instantly. Storage failures (private windows,
          blocked storage) are swallowed — the theme still applies for the
          session.
        </P>
      </Section>

      <Pager slug="theming" />
    </DocPage>
  );
}
