import type { Metadata } from "next";

import { CodeBlock } from "@/components/docs/code-block";
import { Callout, DocPage, P, Pager, PropsTable, Section } from "@/components/docs/doc-kit";

export const metadata: Metadata = {
  title: "kloq — settings dialog",
  description: "The settings module — the optional preferences dialog, its KloqPreferences model, and the account helpers behind it.",
};

export default function SettingsPage() {
  return (
    <DocPage
      badge="Customization"
      title="Settings dialog"
      lead={
        <>
          <code>@/components/kloq/settings</code> is its own module because it is genuinely
          optional: the calendar works with no settings surface at all, and
          a host with its own preferences screen wants the{" "}
          <code>KloqPreferences</code> model without pulling in a dialog it
          will never render.
        </>
      }
    >
      <Section id="owns-nothing" title="The dialog owns no settings">
        <P>
          <code>SettingsDialog</code> is a <code>value</code> /{" "}
          <code>onChange</code> pair over a plain{" "}
          <code>KloqPreferences</code> object and nothing else — no context,
          no localStorage, no writes into <code>&lt;Kloq&gt;</code>. That is
          forced by the architecture rather than chosen: &quot;show
          weekends&quot; and &quot;start week on&quot; are <em>props on the
          calendar</em>, so the only honest thing a settings surface can do
          is report intent upward and let the host pass it back down. A
          dialog that secretly mutated the calendar would be a second source
          of truth, and the two would drift the first time the host changed
          a prop.
        </P>
        <CodeBlock
          title="app/calendar.tsx"
          code={`import { Kloq } from "@/components/kloq";
import {
  SettingsDialog,
  DEFAULT_PREFERENCES,
  type KloqPreferences,
} from "@/components/kloq/settings";

const [prefs, setPrefs] = useState<KloqPreferences>(DEFAULT_PREFERENCES);
const [open, setOpen] = useState(false);

<>
  <SettingsDialog open={open} onOpenChange={setOpen}
    value={prefs} onChange={setPrefs} />
  <Kloq
    weekStartsOn={prefs.weekStartsOn}
    showWeekNumbers={prefs.showWeekNumbers}
    showDeclinedEvents={prefs.showDeclinedEvents}
    navigationKeys={prefs.navigationKeys}
    locale={prefs.language || undefined}
  />
</>`}
        />
        <Callout>
          Fully controlled means exactly that: a host that ignores{" "}
          <code>onChange</code> gets a UI that visibly refuses to move,
          rather than one that looks like it worked and didn&apos;t.
        </Callout>
      </Section>

      <Section id="preferences" title="The KloqPreferences model">
        <P>
          Flat and serializable on purpose: persist the whole object under
          one key. Every field maps to either a <code>&lt;Kloq&gt;</code>{" "}
          prop or a host behaviour, and nothing is optional — a settings
          screen with tri-state values renders switches that are neither on
          nor off. <code>DEFAULT_PREFERENCES</code> matches the
          calendar&apos;s own defaults.
        </P>
        <PropsTable
          caption="Field"
          rows={[
            ["showWeekends", "boolean", "Show Saturday and Sunday columns."],
            ["showDeclinedEvents", "boolean", <>Maps to the <code>showDeclinedEvents</code> prop.</>],
            ["showWeekNumbers", "boolean", "ISO week numbers in the gutter."],
            ["weekStartsOn", "WeekStart", <><code>0</code> Sunday, <code>1</code> Monday, <code>6</code> Saturday.</>],
            ["navigationKeys", "NavigationKeys", <><code>&quot;range&quot;</code> — ←/→ step the visible range; <code>&quot;day&quot;</code> — always one day.</>],
            ["language", "string", <>BCP 47 tag, or <code>&quot;&quot;</code> for &quot;follow the system&quot;. <code>LANGUAGE_OPTIONS</code> is the built-in list; pass your own.</>],
            ["desktopNotifications", "boolean", "The host may show desktop notifications at all."],
            ["eventReminders", "boolean", "Fire an alert before each event — delivery is the host's job."],
            ["defaultReminderMinutes", "number", "The default reminder offset stamped on new events."],
            ["dailyAgenda", "boolean", "A once-a-morning summary of the day."],
          ]}
        />
      </Section>

      <Section id="dialog-props" title="SettingsDialogProps">
        <P>
          Four panes — <code>&quot;general&quot;</code>,{" "}
          <code>&quot;accounts&quot;</code>,{" "}
          <code>&quot;conferencing&quot;</code>,{" "}
          <code>&quot;notifications&quot;</code> (<code>SettingsSection</code>;{" "}
          <code>defaultSection</code> picks which opens first). Beyond the{" "}
          <code>value</code> / <code>onChange</code> pair, the props follow
          one honesty rule: a button with nothing behind it isn&apos;t
          rendered. Omit <code>onAddAccount</code> and there is no
          &quot;Add calendar account&quot; button — the package owns no
          OAuth flow, so a connect button that couldn&apos;t connect would
          be a lie.
        </P>
        <PropsTable
          rows={[
            ["open / onOpenChange", "boolean / (open) => void", "Standard dialog control."],
            ["value / onChange", "KloqPreferences", "The whole preferences object, fully controlled."],
            ["accounts / sources", "CalendarAccount[] / CalendarSource[]", "Rows to render. Omit to read the calendar-source registry."],
            ["conferencing", "readonly ConferencingProvider[]", <>Options offered; default <code>CONFERENCING_PROVIDERS</code>.</>],
            ["languages", "readonly {id; label}[]", <>Default <code>LANGUAGE_OPTIONS</code>.</>],
            ["onAddAccount", "() => void", "Omit and the button isn't rendered."],
            ["onDisconnectAccount / onSetAccountConferencing", "(accountId, …) => void", "Forwarded to the account rows. Omit → the registry handles it."],
            ["defaultSection", "SettingsSection", <>Which pane opens first; default <code>&quot;general&quot;</code>.</>],
          ]}
        />
      </Section>

      <Section id="accounts" title="Accounts as first-class">
        <P>
          Accounts are the one exception to &quot;the dialog owns
          nothing&quot; — they already have a registry
          (<code>registerCalendarSources</code>), and the account rows write
          through it unless the host passes handlers: the same
          controlled/uncontrolled split as everything else. The module
          re-exports the grouping&apos;s helpers so a host&apos;s own
          settings screen can build the same rows:{" "}
          <code>findAccount</code>, <code>defaultAccount</code>,{" "}
          <code>setDefaultAccount</code>, <code>disconnectAccount</code>,{" "}
          <code>providerLabel</code>, <code>conferencingLabel</code>,{" "}
          <code>accountDefaultCalendar</code>,{" "}
          <code>setAccountDefaultCalendar</code>,{" "}
          <code>resolveDefaultCalendar</code>, and{" "}
          <code>setAccountConferencing</code>.
        </P>
      </Section>

      <Section id="segmented" title="SegmentedChoice">
        <P>
          The package ships no Select and no RadioGroup, so every &quot;pick
          one of a few&quot; control in the dialog is{" "}
          <code>SegmentedChoice</code> — a segmented control built from
          buttons with a real <code>role=&quot;radiogroup&quot;</code> /{" "}
          <code>role=&quot;radio&quot;</code> pair, exported for hosts
          building matching settings UI. For 2–5 options it is the better
          control anyway: every choice is visible and it costs one click,
          not two.
        </P>
      </Section>

      <Pager slug="settings" />
    </DocPage>
  );
}
