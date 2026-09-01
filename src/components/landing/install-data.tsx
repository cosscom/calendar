import { codeToHtml, type ThemeRegistrationAny } from "shiki";

/* The site's discipline is one accent; the code keeps it: zinc throughout, red keywords, sky strings. */
const KLOQ_DARK: ThemeRegistrationAny = {
  name: "kloq-dark",
  type: "dark",
  colors: { "editor.background": "#09090b", "editor.foreground": "#d4d4d8" },
  settings: [
    { settings: { foreground: "#d4d4d8" } },
    { scope: ["keyword", "storage", "keyword.control", "keyword.operator.expression"], settings: { foreground: "#f87171" } },
    { scope: ["string", "punctuation.definition.string"], settings: { foreground: "#7dd3fc" } },
    { scope: ["comment"], settings: { foreground: "#71717a", fontStyle: "italic" } },
    { scope: ["punctuation", "meta.brace", "punctuation.definition.tag"], settings: { foreground: "#a1a1aa" } },
    { scope: ["entity.name.tag", "support.class.component", "entity.name.function", "entity.name.type"], settings: { foreground: "#fafafa" } },
    { scope: ["variable", "constant", "support.type.property-name"], settings: { foreground: "#e4e4e7" } },
  ],
};

export const highlight = (code: string, lang: string) =>
  codeToHtml(code, { lang, theme: KLOQ_DARK, structure: "inline" });

/** The install stack's content, highlighted once on the server; the client tabs just render it. */

export type Pane = { file: string; code: string; html: string; command?: boolean };
export type InstallChannel = {
  id: "npm" | "registry";
  label: string;
  tag: string;
  note: string;
  panes: Pane[];
};

const PAGE = (from: string) => `import { Kloq, KloqToolbar } from "${from}";

export default function Page() {
  return (
    <div className="h-dvh">
      <Kloq>
        <KloqToolbar />
      </Kloq>
    </div>
  );
}`;

type RawPane = { file: string; code: string; lang: string; command?: true };

const RAW: { id: InstallChannel["id"]; label: string; tag: string; note: string; panes: RawPane[] }[] = [
  {
    id: "npm",
    label: "npm",
    tag: "free",
    note: "Compiled and typed, in node_modules. React 19 and Tailwind v4 assumed. Updates with npm update.",
    panes: [
      { file: "terminal", code: "npm install kloq", lang: "bash", command: true },
      { file: "app/layout.tsx", code: `import "kloq/styles.css";`, lang: "tsx" },
      { file: "app/page.tsx", code: PAGE("kloq"), lang: "tsx" },
    ],
  },
  {
    id: "registry",
    label: "Source",
    tag: "paid",
    note: "The whole calendar lands under components/kloq/ as files you own — a custom slot is another file, a spring tweak is a line you can edit. Nothing updates unless you re-run the CLI.",
    panes: [
      {
        file: "components.json",
        code: `{ "registries": { "@kloq": {
  "url": "https://kloq.dev/r/{name}.json",
  "headers": { "Authorization": "Bearer \${KLOQ_REGISTRY_TOKEN}" } } } }`,
        lang: "json",
      },
      { file: "terminal", code: "npx shadcn@latest add @kloq/kloq", lang: "bash", command: true },
      { file: "app/layout.tsx", code: `import "@/components/kloq/styles/kloq.css";`, lang: "tsx" },
      { file: "app/page.tsx", code: PAGE("@/components/kloq"), lang: "tsx" },
    ],
  },
];

export async function installChannels({ tagged = true }: { tagged?: boolean } = {}): Promise<InstallChannel[]> {
  return Promise.all(
    RAW.map(async ({ panes, ...channel }) => ({
      ...channel,
      tag: tagged ? channel.tag : "",
      panes: await Promise.all(
        panes.map(async ({ lang, ...pane }) => ({
          ...pane,
          html: await codeToHtml(pane.code, { lang, theme: KLOQ_DARK, structure: "inline" }),
        })),
      ),
    })),
  );
}
