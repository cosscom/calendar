// Foundation census: counts off-system styling per directory bucket.
//   ROUND=1 node screenshots/audit/_scripts/census.mjs
// Writes screenshots/audit/round-$ROUND/foundation/census.json (+ census.hits.json, every hit with file:line)
// and prints a table. TS/TSX is read through the TypeScript AST, so comments, JSX prose and import
// paths never count; CSS is read through a small rule walker with comments blanked.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const ROUND = process.env.ROUND ?? "1";
const OUT = join(ROOT, `screenshots/audit/round-${ROUND}/foundation`);

const SCAN = ["packages/kloq/src", "src"];
const SKIP = [
  /(^|\/)(node_modules|dist|\.next|\.source|__tests__|e2e)(\/|$)/,
  /\.(test|spec|bench)\.[cm]?[jt]sx?$/,
  /^packages\/kloq\/src\/(bench|test)\//,
  /\.d\.ts$/,
  /^src\/registry\/generated\.json$/,
  /^src\/assets\//,
];

// first match wins
const BUCKETS = [
  ["packages/kloq/src/calendar", /^packages\/kloq\/src\/calendar\//],
  ["packages/kloq/src/timeline", /^packages\/kloq\/src\/timeline\//],
  ["packages/kloq/src/design-mode", /^packages\/kloq\/src\/design-mode\//],
  ["packages/kloq/src/ui", /^packages\/kloq\/src\/(ui\/|lib\/segmented-control\.ts$)/],
  ["packages/kloq/src/styles", /^packages\/kloq\/src\/styles\//],
  ["packages/kloq/src/lib+root", /^packages\/kloq\/src\//],
  ["src/components/landing", /^src\/components\/landing\//],
  ["src/components/docs/examples", /^src\/components\/docs\/examples\//],
  ["src/components/docs", /^src\/components\/docs\//],
  ["src/components/tools", /^src\/components\/tools\//],
  ["src/components/pricing|compare|waitlist|registry", /^src\/components\/(pricing|compare|waitlist|registry)\//],
  ["src/components/ui", /^src\/(components\/ui\/|lib\/segmented-control\.ts$)/],
  ["src/demo", /^src\/demo\//],
  ["src/app", /^src\/app\//],
  ["src/registry", /^src\/registry\//],
  ["src/(lib|hooks|components root)", /^src\//],
];

// The two primitive directories: raw form elements are expected there.
const PRIMITIVE_DIR = /^(src\/components\/ui|packages\/kloq\/src\/ui)\/|^(src|packages\/kloq\/src)\/lib\/segmented-control\.ts$/;

// Places a token cannot reach. Hits are kept, but under `exempt`, not in the totals.
const EXEMPT = [
  [/^src\/lib\/og\.tsx$|^src\/app\/(apple-icon|opengraph-image|icon)\.tsx$|^src\/app\/og\//, "next/og (satori) renders outside the DOM: inline literals only"],
  [/^src\/lib\/registry-email\.ts$/, "HTML email: inline literals only"],
  [/^packages\/kloq\/src\/lib\/themes\.ts$/, "theme picker swatch metadata"],
  [/^packages\/kloq\/src\/lib\/color\.ts$/, "colour maths for the contrast tests"],
  [/^src\/components\/landing\/install-data\.tsx$/, "shiki TextMate theme (needs literal colours)"],
  [/^packages\/kloq\/src\/lib\/event-palette\.ts$/, "the five data-driven event colours"],
  [/^packages\/kloq\/src\/design-mode\/resolve-color\.ts$/, "canvas probe sentinel, never painted"],
];

const CATEGORIES = [
  "raw_color",
  "palette_class",
  "palette_var",
  "arb_text_size",
  "arb_rounded",
  "arb_space",
  "arb_size",
  "arb_shadow",
  "arb_z",
  "arb_duration_ease",
  "arb_leading_tracking",
  "inline_style_literal",
  "raw_element",
  "raw_other_tag",
  "raw_no_focus_style",
  "handrolled_role",
  "important",
  "css_font_size_px",
  "css_radius_literal",
  "css_shadow_literal",
  "css_z_index",
  "css_motion_literal",
];

const HEX = /(?<![\w&/-])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g;
const COLOR_FN = /\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(\s*(?!var\(|from\b)[\d.]/g;
const PALETTE = "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const COLOR_UTIL =
  "bg|text|border(?:-[trblxyse])?|ring|ring-offset|inset-ring|outline|fill|stroke|from|via|to|divide|shadow|inset-shadow|drop-shadow|text-shadow|decoration|caret|accent|placeholder";
const PALETTE_CLASS = new RegExp(`^(?:${COLOR_UTIL})-(?:(?:${PALETTE})-(?:50|[1-9]00|950)|white|black)(?:/[\\w.\\[\\]%()-]+)?$`);
const PALETTE_VAR = new RegExp(`--color-(?:(?:${PALETTE})-(?:50|[1-9]00|950)|white|black)\\b`, "g");

const SPACE_UTIL = /^-?(?:p[xytrblse]?|m[xytrblse]?|gap(?:-[xy])?|space-[xy]|scroll-[pm][xytrblse]?)-\[(.+)\]$/;
const SIZE_UTIL = /^(?:w|h|size|min-w|max-w|min-h|max-h|basis)-\[(.+)\]$/;
const ROUNDED_UTIL = /^rounded(?:-(?:[trblse]{1,2}|ss|se|ee|es))?-\[(.+)\]$/;
const SHADOW_UTIL = /^(?:shadow|inset-shadow|drop-shadow|text-shadow)-\[(.+)\]$/;
const Z_UTIL = /^-?z-(\[.+\]|\d+)$/;
const MOTION_UTIL = /^(?:duration|delay|ease)-\[(.+)\]$/;
const LEAD_TRACK_UTIL = /^(?:leading|tracking)-\[(.+)\]$/;
const TEXT_ARB = /^text-\[(.+)\]$/;

/** A bare length such as `13px` or `1.25rem`: something a scale step would replace. */
const isLiteralLength = (v) => /^-?[\d.]+(?:px|rem|em|ch|ex|pt)$/.test(v);
const isColorLiteral = (v) => new RegExp(HEX.source).test(v) || new RegExp(COLOR_FN.source).test(v);

const hits = [];
const lines = {};
const zScale = {};

function bucketOf(rel) {
  for (const [name, re] of BUCKETS) if (re.test(rel)) return name;
  return "other";
}
const exemptReason = (rel) => EXEMPT.find(([re]) => re.test(rel))?.[1];

function add(category, rel, line, match, detail) {
  hits.push({ category, file: rel, line, match: match.length > 140 ? `${match.slice(0, 137)}...` : match, ...(detail ? { detail } : {}) });
}

/** Variant prefixes off, important marks off: `sm:hover:!text-[13px]` -> `text-[13px]`. */
function splitClass(token) {
  let depth = 0;
  let last = 0;
  for (let i = 0; i < token.length; i++) {
    const c = token[i];
    if (c === "[" || c === "(") depth++;
    else if (c === "]" || c === ")") depth--;
    else if (c === ":" && depth === 0) last = i + 1;
  }
  let base = token.slice(last);
  let important = false;
  if (base.startsWith("!")) {
    important = true;
    base = base.slice(1);
  }
  if (base.endsWith("!")) {
    important = true;
    base = base.slice(0, -1);
  }
  return { base, important };
}

/** Whitespace split that keeps `[...]` and `(...)` groups whole. */
function classTokens(text) {
  const out = [];
  let depth = 0;
  let cur = "";
  let at = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "[" || c === "(") depth++;
    else if (c === "]" || c === ")") depth = Math.max(0, depth - 1);
    if (/\s/.test(c) && depth === 0) {
      if (cur) out.push([cur, at]);
      cur = "";
    } else {
      if (!cur) at = i;
      cur += c;
    }
  }
  if (cur) out.push([cur, at]);
  return out;
}

const looksLikeClass = (base) => /^-?[a-z][a-z0-9-]*(?:-\[.+\]|-\(.+\)|\/[\w.[\]%-]+)?$/.test(base) || /^\[.+\]$/.test(base);

function scanClassString(text, rel, lineOf) {
  for (const [token, at] of classTokens(text)) {
    if (token.length > 400 || !/[a-z]/.test(token)) continue;
    const { base, important } = splitClass(token);
    if (!looksLikeClass(base)) continue;
    const line = lineOf(at);
    if (important && /-|\[/.test(base)) add("important", rel, line, token, "tailwind");
    if (PALETTE_CLASS.test(base)) add("palette_class", rel, line, token);
    let m;
    if ((m = TEXT_ARB.exec(base))) {
      const v = m[1].replace(/^length:/, "");
      if (isLiteralLength(v)) add("arb_text_size", rel, line, token, "literal");
      else if (/^(?:color:)?(?:#|rgb|hsl|oklch|oklab)/.test(m[1])) add("raw_color", rel, line, token, "arbitrary class");
      else if (/^(?:clamp|calc|min|max)\(|^[\d.]+(?:vw|vh|cqw|cqi|%)$/.test(v)) add("arb_text_size", rel, line, token, "computed");
    } else if ((m = ROUNDED_UTIL.exec(base))) add("arb_rounded", rel, line, token, isLiteralLength(m[1]) ? "literal" : "computed");
    else if ((m = SPACE_UTIL.exec(base))) add("arb_space", rel, line, token, isLiteralLength(m[1]) ? "literal" : "computed");
    else if ((m = SIZE_UTIL.exec(base))) add("arb_size", rel, line, token, isLiteralLength(m[1]) ? "literal" : "computed");
    else if ((m = SHADOW_UTIL.exec(base))) add("arb_shadow", rel, line, token);
    else if ((m = MOTION_UTIL.exec(base))) add("arb_duration_ease", rel, line, token);
    else if ((m = LEAD_TRACK_UTIL.exec(base))) add("arb_leading_tracking", rel, line, token, isLiteralLength(m[1]) ? "literal" : "computed");
    else if ((m = Z_UTIL.exec(base))) {
      zScale[m[1]] = (zScale[m[1]] ?? 0) + 1;
      if (m[1].startsWith("[")) add("arb_z", rel, line, token);
    }
    // a colour inside any other arbitrary value: bg-[#fff], border-[rgba(…)]
    if (!TEXT_ARB.test(base) && /-\[/.test(base) && isColorLiteral(base)) add("raw_color", rel, line, token, "arbitrary class");
    for (const pv of base.matchAll(PALETTE_VAR)) add("palette_var", rel, line, token, pv[0]);
  }
}

const RAW_ELEMENTS = new Set(["button", "input", "select", "textarea", "dialog"]);
// not in the brief's five, but a primitive exists for each (accordion/collapsible, table, kbd, label, progress, meter)
const RAW_OTHER_TAGS = new Set(["details", "table", "kbd", "label", "progress", "meter"]);
const WIDGET_ROLES = new Set(["dialog", "alertdialog", "menu", "menuitem", "tab", "tablist", "tooltip", "switch", "listbox", "combobox", "checkbox", "radio"]);
const SIZE_PROPS =
  /^(?:width|height|minWidth|maxWidth|minHeight|maxHeight|padding\w*|margin\w*|gap|rowGap|columnGap|fontSize|lineHeight|letterSpacing|borderRadius|border\w*Radius|borderWidth|top|right|bottom|left|inset\w*|zIndex|boxShadow|transition\w*|animation\w*)$/;

function scanTs(rel, text) {
  const kind = rel.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, kind);
  const lineAt = (pos) => sf.getLineAndCharacterOfPosition(pos).line + 1;

  const isModuleSpecifier = (node) => {
    const p = node.parent;
    return (
      (ts.isImportDeclaration(p) || ts.isExportDeclaration(p)) && p.moduleSpecifier === node ||
      (ts.isCallExpression(p) && p.expression.kind === ts.SyntaxKind.ImportKeyword) ||
      ts.isExternalModuleReference(p)
    );
  };
  const insideStyleAttr = (node) => {
    for (let p = node.parent; p; p = p.parent) {
      if (ts.isJsxAttribute(p)) return p.name.getText(sf) === "style";
      if (ts.isJsxElement(p) || ts.isJsxSelfClosingElement(p) || ts.isBlock(p)) return false;
    }
    return false;
  };

  function scanString(node, value) {
    if (isModuleSpecifier(node)) return;
    const start = node.getStart(sf);
    // colour literals anywhere in a string; inline style ones are reported once, under inline_style_literal
    if (!insideStyleAttr(node)) {
      for (const m of value.matchAll(HEX)) add("raw_color", rel, lineAt(start), m[0], "string");
      for (const m of value.matchAll(COLOR_FN)) {
        const end = value.indexOf(")", m.index);
        add("raw_color", rel, lineAt(start), value.slice(m.index, end < 0 ? m.index + 24 : end + 1), "string");
      }
    }
    if (/!important/.test(value)) add("important", rel, lineAt(start), "!important", "string");
    // a template literal can span lines: count the newlines before the token
    const first = lineAt(start);
    scanClassString(value, rel, (at) => first + (value.includes("\n") ? value.slice(0, at).split("\n").length - 1 : 0));
  }

  function visit(node) {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) scanString(node, node.text);
    else if (ts.isTemplateExpression(node)) {
      scanString(node.head, node.head.text);
      for (const span of node.templateSpans) scanString(span.literal, span.literal.text);
    } else if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(sf);
      if (RAW_ELEMENTS.has(tag) && !PRIMITIVE_DIR.test(rel)) add("raw_element", rel, lineAt(node.getStart(sf)), `<${tag}`, tag);
      if (RAW_OTHER_TAGS.has(tag) && !PRIMITIVE_DIR.test(rel)) add("raw_other_tag", rel, lineAt(node.getStart(sf)), `<${tag}`, tag);
      if (RAW_ELEMENTS.has(tag) && tag !== "dialog" && !PRIMITIVE_DIR.test(rel)) {
        // only when the classes are written inline: a className held in a constant cannot be judged from here
        const cls = node.attributes.properties.find((p) => ts.isJsxAttribute(p) && p.name.getText(sf) === "className");
        const init = cls?.initializer;
        const expr = init && ts.isJsxExpression(init) ? init.expression : init;
        const inline = !expr || ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr) || ts.isTemplateExpression(expr) ||
          (ts.isCallExpression(expr) && /^(cn|clsx|cx)$/.test(expr.expression.getText(sf)) && expr.arguments.every((a) => !ts.isIdentifier(a)));
        const hidden = /type="(hidden|file)"|\bhidden\b|sr-only/.test(node.attributes.getText(sf));
        const attrs = node.attributes.getText(sf);
        const styledInCss = [...cssFocusClasses].some((c) => new RegExp(`(?<![\\w-])${c}(?![\\w-])`).test(attrs));
        if (inline && !hidden && !styledInCss && !/focus/.test(attrs)) add("raw_no_focus_style", rel, lineAt(node.getStart(sf)), `<${tag}`, tag);
      }
      for (const attr of node.attributes.properties) {
        if (!ts.isJsxAttribute(attr)) continue;
        const name = attr.name.getText(sf);
        if (name === "role" && attr.initializer && ts.isStringLiteral(attr.initializer) && WIDGET_ROLES.has(attr.initializer.text) && !PRIMITIVE_DIR.test(rel)) {
          add("handrolled_role", rel, lineAt(attr.getStart(sf)), `<${tag} role="${attr.initializer.text}"`, attr.initializer.text);
        }
        if (name === "style" && attr.initializer && ts.isJsxExpression(attr.initializer) && attr.initializer.expression && ts.isObjectLiteralExpression(attr.initializer.expression)) {
          const literal = [];
          for (const prop of attr.initializer.expression.properties) {
            if (!ts.isPropertyAssignment(prop)) continue;
            const key = prop.name.getText(sf).replace(/^["']|["']$/g, "");
            if (key.startsWith("--")) continue; // passing a variable down is the sanctioned use
            const v = prop.initializer;
            if (ts.isStringLiteral(v) || ts.isNoSubstitutionTemplateLiteral(v)) {
              if (isColorLiteral(v.text)) literal.push(`${key}: ${v.text}`);
              else if (SIZE_PROPS.test(key) && /(?:^|[\s(,])-?[\d.]+(?:px|rem|em|ms|s)\b/.test(v.text) && !/var\(/.test(v.text)) literal.push(`${key}: ${v.text}`);
            } else if (ts.isNumericLiteral(v) && SIZE_PROPS.test(key) && v.text !== "0") literal.push(`${key}: ${v.text}`);
          }
          if (literal.length) add("inline_style_literal", rel, lineAt(attr.getStart(sf)), `style={{ ${literal.join("; ")} }}`, `${literal.length} literal prop(s)`);
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
}

/** Declarations with their selector chain; comments are blanked first so line numbers hold. */
function walkCss(text) {
  const css = text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  const decls = [];
  const stack = [];
  let buf = "";
  let bufStart = 0;
  let paren = 0;
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (!buf.trim()) bufStart = i;
    if (c === "(") paren++;
    else if (c === ")") paren = Math.max(0, paren - 1);
    if (c === "{" && paren === 0) {
      stack.push(buf.trim().replace(/\s+/g, " "));
      buf = "";
    } else if ((c === ";" || c === "}") && paren === 0) {
      const d = buf.trim();
      const colon = d.indexOf(":");
      if (d && colon > 0 && !d.startsWith("@")) {
        const lead = css.slice(bufStart, i).match(/^\s*/)[0].length;
        decls.push({ prop: d.slice(0, colon).trim(), value: d.slice(colon + 1).trim().replace(/\s+/g, " "), selectors: [...stack], line: css.slice(0, bufStart + lead).split("\n").length });
      }
      buf = "";
      if (c === "}") stack.pop();
    } else buf += c;
  }
  return decls;
}

/** A custom property set on the token root, a theme block or `@theme`: that is where literals belong. */
function isTokenDefinition(d) {
  if (!d.prop.startsWith("--")) return false;
  const sel = d.selectors.join(" ");
  return /@theme\b/.test(sel) || /\[data-kloq-root\]|\[data-kloq-theme|(^|\s|,):root\b/.test(d.selectors.at(-1) ?? "");
}

function scanCss(rel, text) {
  for (const d of walkCss(text)) {
    const token = isTokenDefinition(d);
    const shown = `${d.prop}: ${d.value}`;
    if (/!important/.test(d.value)) add("important", rel, d.line, shown, "css");
    if (token) continue;
    for (const m of d.value.matchAll(HEX)) add("raw_color", rel, d.line, shown, m[0]);
    for (const m of d.value.matchAll(COLOR_FN)) add("raw_color", rel, d.line, shown, m[0]);
    for (const m of d.value.matchAll(PALETTE_VAR)) add("palette_var", rel, d.line, shown, m[0]);
    if (d.prop === "font-size" && /^[\d.]+px/.test(d.value)) add("css_font_size_px", rel, d.line, shown);
    if (/^border(-[a-z-]+)?-radius$/.test(d.prop) && /\d(px|rem|em)\b/.test(d.value) && !/var\(/.test(d.value)) add("css_radius_literal", rel, d.line, shown);
    if (d.prop === "box-shadow" && /\d/.test(d.value) && !/^(none|var\(--shadow-[a-z]+\))$/.test(d.value)) add("css_shadow_literal", rel, d.line, shown, /var\(--shadow-/.test(d.value) ? "extends token" : "literal");
    if (d.prop === "z-index" && /^-?\d+$/.test(d.value)) {
      zScale[`css:${d.value}`] = (zScale[`css:${d.value}`] ?? 0) + 1;
      add("css_z_index", rel, d.line, shown);
    }
    if (/^(transition|animation)(-duration|-timing-function|-delay)?$/.test(d.prop) && /\d(ms|s)\b|cubic-bezier\(/.test(d.value) && !/var\(--(duration|ease|overlay-|kloq-)/.test(d.value)) {
      add("css_motion_literal", rel, d.line, shown);
    }
  }
  // `@apply a b c;` has no colon, so the declaration walker never sees it
  const blanked = text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  for (const m of blanked.matchAll(/@apply\s+([^;]+);/g)) {
    const line = blanked.slice(0, m.index).split("\n").length;
    scanClassString(m[1], rel, () => line);
  }
}

function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, e.name);
    const rel = relative(ROOT, abs);
    if (SKIP.some((re) => re.test(rel))) continue;
    if (e.isDirectory()) walk(abs, out);
    else if (/\.(tsx?|css)$/.test(e.name)) out.push(rel);
  }
  return out;
}

const files = SCAN.flatMap((d) => walk(join(ROOT, d))).sort();
// classes that get their focus ring from a stylesheet rule (`.dm-switch:focus-visible`)
const cssFocusClasses = new Set();
for (const rel of files.filter((f) => f.endsWith(".css"))) {
  for (const m of readFileSync(join(ROOT, rel), "utf8").matchAll(/\.([a-zA-Z][\w-]*):focus(?:-visible)?\b/g)) cssFocusClasses.add(m[1]);
}
for (const rel of files) {
  const text = readFileSync(join(ROOT, rel), "utf8");
  const b = bucketOf(rel);
  lines[b] = (lines[b] ?? 0) + text.split("\n").length;
  if (rel.endsWith(".css")) scanCss(rel, text);
  else scanTs(rel, text);
}

const buckets = {};
for (const [name] of BUCKETS) buckets[name] = { files: 0, lines: lines[name] ?? 0, ...Object.fromEntries(CATEGORIES.map((c) => [c, 0])) };
for (const rel of files) buckets[bucketOf(rel)].files++;

const exempt = {};
const perFile = {};
const subkinds = {};
for (const h of hits) {
  const reason = exemptReason(h.file);
  if (reason) {
    h.exempt = reason;
    const e = (exempt[h.file] ??= { reason, count: 0, by_category: {} });
    e.count++;
    e.by_category[h.category] = (e.by_category[h.category] ?? 0) + 1;
    continue;
  }
  buckets[bucketOf(h.file)][h.category]++;
  ((perFile[h.category] ??= {})[h.file] ??= 0);
  perFile[h.category][h.file]++;
  if (h.detail && /^(literal|computed|tailwind|css|string|extends token|arbitrary class)$/.test(h.detail)) {
    ((subkinds[h.category] ??= {})[h.detail] ??= 0);
    subkinds[h.category][h.detail]++;
  }
}

const totals = Object.fromEntries(CATEGORIES.map((c) => [c, Object.values(buckets).reduce((n, b) => n + b[c], 0)]));
// the primitives are upstream COSS code: their arbitrary values are the system, not drift from it
const PRIMITIVE_BUCKETS = new Set(["packages/kloq/src/ui", "src/components/ui"]);
const totalsExPrimitives = Object.fromEntries(
  CATEGORIES.map((c) => [c, Object.entries(buckets).reduce((n, [name, b]) => n + (PRIMITIVE_BUCKETS.has(name) ? 0 : b[c]), 0)]),
);
const topOf = (keep) =>
  Object.fromEntries(
    CATEGORIES.map((c) => [
      c,
      Object.entries(perFile[c] ?? {})
        .filter(([file]) => keep(file))
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, 10)
        .map(([file, count]) => ({ file, count })),
    ]),
  );
const top = topOf((file) => !PRIMITIVE_DIR.test(file));
const topPrimitives = topOf((file) => PRIMITIVE_DIR.test(file));
const rawElements = {};
for (const h of hits) if (/^raw_(element|other_tag)$/.test(h.category) && !h.exempt) rawElements[h.detail] = (rawElements[h.detail] ?? 0) + 1;

const census = {
  round: Number(ROUND),
  generated_by: "screenshots/audit/_scripts/census.mjs",
  files_scanned: files.length,
  categories: {
    raw_color: "hex / rgb / hsl / oklch literal in a string, an arbitrary class or a CSS declaration that is not a token definition",
    palette_class: "Tailwind palette class: bg-zinc-100, text-white, border-black/10 ...",
    palette_var: "var(--color-<palette>-N) / --theme(--color-black/4%) outside a token definition",
    arb_text_size: "text-[13px] and friends",
    arb_rounded: "rounded-[...]",
    arb_space: "p|m|gap|space-[...]",
    arb_size: "w|h|size|min-*|max-*|basis-[...]",
    arb_shadow: "shadow|inset-shadow|drop-shadow-[...]",
    arb_z: "z-[...]",
    arb_duration_ease: "duration|delay|ease-[...]",
    arb_leading_tracking: "leading|tracking-[...]",
    inline_style_literal: "style={{...}} carrying a colour or size literal (custom properties and computed values are not counted)",
    raw_element: "<button|input|select|textarea|dialog> JSX outside src/components/ui and packages/kloq/src/ui",
    raw_other_tag: "<details|table|kbd|label|progress|meter> JSX outside the primitive directories (a primitive exists for each)",
    raw_no_focus_style: "subset of raw_element: inline-classed <button|input|select|textarea> with no focus/focus-visible class at all (falls back to the UA ring tinted outline-ring/50)",
    handrolled_role: 'role="dialog|menu|tab|tooltip|switch|..." set by hand outside the primitive directories',
    important: "!important in CSS, or Tailwind's ! modifier",
    css_font_size_px: "CSS font-size in px",
    css_radius_literal: "CSS border-radius with a literal length and no var()",
    css_shadow_literal: "CSS box-shadow that is not exactly var(--shadow-*)",
    css_z_index: "CSS z-index number",
    css_motion_literal: "CSS transition/animation with a literal duration or cubic-bezier",
  },
  totals,
  totals_excluding_primitives: totalsExPrimitives,
  subkinds,
  raw_elements_by_tag: rawElements,
  z_index_values: Object.fromEntries(Object.entries(zScale).sort((a, b) => b[1] - a[1])),
  buckets,
  top_files: top,
  top_files_in_primitives: topPrimitives,
  exempt,
};

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "census.json"), `${JSON.stringify(census, null, 2)}\n`);
writeFileSync(join(OUT, "census.hits.json"), `${JSON.stringify(hits, null, 1)}\n`);

const SHORT = {
  raw_color: "color",
  palette_class: "palCls",
  palette_var: "palVar",
  arb_text_size: "text[]",
  arb_rounded: "rnd[]",
  arb_space: "spc[]",
  arb_size: "size[]",
  arb_shadow: "shdw[]",
  arb_z: "z[]",
  arb_duration_ease: "dur[]",
  arb_leading_tracking: "ld/tr[]",
  inline_style_literal: "style",
  raw_element: "rawEl",
  raw_other_tag: "rawOth",
  raw_no_focus_style: "noFocus",
  handrolled_role: "role",
  important: "!imp",
  css_font_size_px: "cssFs",
  css_radius_literal: "cssRad",
  css_shadow_literal: "cssShd",
  css_z_index: "cssZ",
  css_motion_literal: "cssMot",
};
const pad = (s, n) => String(s).padStart(n);
const nameW = Math.max(...Object.keys(buckets).map((b) => b.length)) + 1;
const cols = CATEGORIES.map((c) => SHORT[c]);
console.log(`census round ${ROUND}: ${files.length} files\n`);
console.log("bucket".padEnd(nameW) + pad("files", 6) + pad("lines", 7) + cols.map((c) => pad(c, 8)).join(""));
for (const [name, b] of Object.entries(buckets)) {
  console.log(name.padEnd(nameW) + pad(b.files, 6) + pad(b.lines, 7) + CATEGORIES.map((c) => pad(b[c] || "·", 8)).join(""));
}
console.log("TOTAL".padEnd(nameW) + pad(files.length, 6) + pad(Object.values(buckets).reduce((n, b) => n + b.lines, 0), 7) + CATEGORIES.map((c) => pad(totals[c], 8)).join(""));
console.log("ex-primitives".padEnd(nameW) + pad("", 13) + CATEGORIES.map((c) => pad(totalsExPrimitives[c], 8)).join(""));
console.log("\ntop files per category, primitives left out");
for (const c of CATEGORIES) {
  if (!top[c].length) continue;
  console.log(`  ${c} (${totalsExPrimitives[c]})`);
  for (const t of top[c].slice(0, 5)) console.log(`    ${pad(t.count, 4)}  ${t.file}`);
}
console.log("\nraw elements by tag:", JSON.stringify(rawElements));
console.log("z-index values in use:", JSON.stringify(census.z_index_values));
console.log("exempt files:", Object.entries(exempt).map(([f, e]) => `${f} (${e.count})`).join(", ") || "none");
console.log(`\nwrote ${relative(ROOT, join(OUT, "census.json"))} and census.hits.json (${hits.length} hits)`);
