// Offline check of the playground's hand-written tokenizer (DOC-35) against shiki, no browser needed.
//   node --experimental-strip-types screenshots/audit/_scripts/verify-docs-shell-snippet.mts
// The token functions below are copied verbatim from src/components/docs/playground.tsx (types removed).
import { codeToHtml } from "shiki";
import { KLOQ_PROPS, propsNamed } from "../../../src/components/docs/kloq-props.ts";

const UNSET = "";
const literal = (v: any) => (typeof v === "string" ? [`"${v}"`, "string"] : [String(v), "value"]);
function valueTokens(value: any): any[] {
  if (typeof value === "string") return [literal(value)];
  if (typeof value === "number" || typeof value === "boolean") return [["{"], literal(value), ["}"]];
  if (Array.isArray(value)) return [["{["], ...value.flatMap((v, i) => (i ? [[", "], literal(v)] : [literal(v)])), ["]}"]];
  return [["{{ "], ...Object.entries(value).flatMap(([k, v], i) => [[`${i ? ", " : ""}${k}: `], literal(v)]), [" }}"]];
}
function snippetLines(values: any, props: any[], toolbar: boolean): any[][] {
  const attrs = props
    .filter((p) => values[p.name] !== UNSET && JSON.stringify(values[p.name]) !== JSON.stringify(p.knob.defaultValue))
    .map((p) => {
      const v = values[p.name];
      return v === true ? [["  "], [p.name, "attr"]] : [["  "], [p.name, "attr"], ["=", "op"], ...valueTokens(v)];
    });
  const open = [["<"], ["Kloq", "tag"]];
  const tail = toolbar ? [[["  <"], ["Kloq.Toolbar", "tag"], [" />"]], [["</"], ["Kloq", "tag"], [">"]]] : [];
  if (attrs.length === 0) return toolbar ? [[...open, [">"]], ...tail] : [[...open, [" />"]]];
  return [open, ...attrs, [[toolbar ? ">" : "/>"]], ...tail];
}

const hl = (code: string) => codeToHtml(code, { lang: "tsx", themes: { light: "github-light", dark: "github-dark" }, defaultColor: false, structure: "inline" });
const un = (t: string) => t.replace(/&#x3C;|&lt;/g, "<").replace(/&gt;|&#x3E;/g, ">").replace(/&#x26;|&amp;/g, "&").replace(/&quot;|&#x22;/g, '"').replace(/&#x27;/g, "'");
async function truth(code: string) {
  const html = await hl(code);
  const chars: [string, string, string][] = [];
  for (const m of html.matchAll(/<span style="--shiki-light:([^;"]+);--shiki-dark:([^;"]+)[^"]*">([^<]*)<\/span>|<br\s*\/?>|([^<]+)/g)) {
    if (m[0].startsWith("<br")) chars.push(["\n", "", ""]);
    else if (m[3] !== undefined) for (const ch of un(m[3])) chars.push([ch, m[1].toUpperCase(), m[2].toUpperCase()]);
    else for (const ch of un(m[4])) chars.push([ch, "", ""]);
  }
  return chars;
}
// snippetPalette(), as in src/components/docs/ui/snippet-palette.ts
const sample = await hl(`<Kloq a="s" b={1} />`);
const colors = new Map<string, [string, string]>();
for (const [, light, dark, text] of sample.matchAll(/<span style="--shiki-light:([^;"]+);--shiki-dark:([^;"]+)">([^<]*)<\/span>/g)) if (!colors.has(un(text).trim())) colors.set(un(text).trim(), [light, dark]);
const PROBES: Record<string, string> = { tag: "Kloq", attr: "a", op: "=", string: `"s"`, value: "1" };
const palette = Object.fromEntries(Object.keys(PROBES).map((k) => [k, colors.get(PROBES[k]) ?? ["inherit", "inherit"]]));
console.log("palette", JSON.stringify(palette));
console.log("sample tokens", [...colors].map(([t, c]) => `${t}=${c[0]}`).join("  "));

const FG = new Set(["#24292E", "#E1E4E8", ""]);
const eq = (a: string, b: string) => a.toUpperCase() === b.toUpperCase() || (FG.has(a.toUpperCase()) && FG.has(b.toUpperCase()));
const seen = new Map<string, string>();
let states = 0;
let badStates = 0;
async function check(label: string, values: any, props: any[], toolbar: boolean) {
  const lines = snippetLines(values, props, toolbar);
  const got: [string, string, string][] = [];
  lines.forEach((line, li) => {
    for (const [text, kind] of line) for (const ch of text) got.push([ch, kind ? palette[kind][0] : "", kind ? palette[kind][1] : ""]);
    if (li < lines.length - 1) got.push(["\n", "", ""]);
  });
  const text = got.map((g) => g[0]).join("");
  const want = await truth(text);
  states++;
  const bad: string[] = [];
  for (let i = 0; i < got.length; i++) {
    if (/\s/.test(got[i][0])) continue;
    if (!want[i] || want[i][0] !== got[i][0]) {
      bad.push("TEXT DIVERGES");
      break;
    }
    if (!eq(got[i][1], want[i][1]) || !eq(got[i][2], want[i][2])) {
      // widen to the whole token for the report
      let a = i;
      while (a > 0 && !/[\s]/.test(got[a - 1][0]) && want[a - 1][1] === want[i][1]) a--;
      let b = i;
      while (b < got.length - 1 && !/[\s]/.test(got[b + 1][0]) && want[b + 1][1] === want[i][1]) b++;
      bad.push(`"${text.slice(a, b + 1)}" tokenizer ${got[i][1] || "default"}/${got[i][2] || "default"} · shiki ${want[i][1]}/${want[i][2]}`);
      i = b;
    }
  }
  if (bad.length) {
    badStates++;
    for (const b of new Set(bad)) if (!seen.has(b)) seen.set(b, `${label}: ${text.replace(/\n/g, "⏎")}`);
  }
}

for (const [name, knobs, toolbar] of [["playground", undefined, true], ["views", ["defaultView", "weekStartsOn", "showWeekNumbers"], true], ["no-toolbar", undefined, false]] as const) {
  const props = propsNamed(knobs as any);
  const defaults = Object.fromEntries(props.map((p) => [p.name, p.knob!.defaultValue]));
  await check(`${name}/default`, defaults, props, toolbar);
  for (const p of props) {
    const k = p.knob!;
    const alts: any[] = k.kind === "boolean" ? [!k.defaultValue] : k.kind === "number" ? [k.min, k.max] : k.options.map((o) => o.value);
    for (const v of alts) await check(`${name}/${p.name}=${JSON.stringify(v)}`, { ...defaults, [p.name]: v }, props, toolbar);
  }
  // every knob on its last option at once
  const all = Object.fromEntries(props.map((p) => [p.name, p.knob!.kind === "boolean" ? true : p.knob!.kind === "number" ? (p.knob as any).max - 1 : (p.knob as any).options.at(-1).value]));
  await check(`${name}/all`, all, props, toolbar);
}
console.log(`states checked: ${states}, states with a colour that differs from shiki: ${badStates}`);
for (const [b, where] of seen) console.log("  MISMATCH", b, "\n     first seen in", where);
console.log("knobbed props:", KLOQ_PROPS.filter((p) => p.knob).length);
