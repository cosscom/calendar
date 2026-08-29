"use client";

import * as React from "react";
import { getScheme, getTheme, resolveScheme, setScheme, setTheme, THEMES, type KloqScheme } from "../lib/themes";
import { EVENT_COLOR_KEYS, EVENT_COLORS, EVENT_INK_MIX, parseInk, parseTint } from "../lib/event-palette";
import { contrastRatio, mixOklab, type RGB } from "../lib/color";
import { cn } from "../lib/utils";
import { Row, Section, Segmented } from "./panel";
import { composite, hex, pageBackground, resolveColor } from "./resolve-color";

const SCHEMES: { value: KloqScheme; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "Auto" },
];

const FAMILY_LABELS = { coss: "Kloq originals", editor: "Editor ports", saas: "SaaS looks" } as const;

const TOKENS = ["background", "foreground", "primary", "accent", "muted-foreground", "border"] as const;

/** Re-render whenever the theme or scheme attributes on <html> change. */
function useThemeVersion(): number {
  const [v, bump] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    const mo = new MutationObserver(bump);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-kloq-theme", "data-theme"] });
    return () => mo.disconnect();
  }, []);
  return v;
}

function readVar(name: string): string {
  const root = document.querySelector<HTMLElement>("[data-kloq-root]") ?? document.documentElement;
  return getComputedStyle(root).getPropertyValue(name).trim();
}

interface EventScore {
  color: string;
  bg: RGB | null;
  text: RGB | null;
  ratio: number;
}

function scoreEvents(): EventScore[] {
  const scheme = resolveScheme();
  const page = pageBackground();
  const fg = resolveColor(readVar("--foreground"));
  return EVENT_COLOR_KEYS.map((color) => {
    const tint = parseTint(EVENT_COLORS[color].tint)[scheme].rest;
    const ramp = resolveColor(readVar(`--color-${tint.ramp}`));
    const ink = resolveColor(readVar(`--color-${parseInk(EVENT_COLORS[color].ink)[scheme]}`));
    const bg = ramp ? composite({ ...ramp, a: tint.alpha }, page) : null;
    const text = ink && fg ? mixOklab({ ...ink, a: 1 }, { ...fg, a: 1 }, EVENT_INK_MIX) : null;
    return { color, bg, text, ratio: bg && text ? contrastRatio(text, bg) : 0 };
  });
}

export function ThemeSection() {
  useThemeVersion();
  const [, force] = React.useReducer((n: number) => n + 1, 0);
  const active = typeof document === "undefined" ? "coss" : getTheme();
  const scheme = getScheme();
  const theme = THEMES.find((t) => t.id === active);
  const page = typeof document === "undefined" ? null : pageBackground();
  const tokens =
    typeof document === "undefined"
      ? []
      : TOKENS.map((t) => {
          const c = resolveColor(readVar(`--${t}`));
          const a = c?.a ?? 1;
          return [t, c && page && a < 1 ? composite(c, page) : c, a] as const;
        });
  const scores = typeof document === "undefined" ? [] : scoreEvents();
  const worst = scores.reduce((m, s) => Math.min(m, s.ratio), Infinity);

  return (
    <Section id="theme" title="Theme" summary={`${theme?.name ?? active} · ${resolveScheme(scheme)}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-sans text-xs">Appearance</span>
        <div className="w-36">
          <Segmented
            label="Colour scheme"
            value={scheme}
            options={SCHEMES}
            onChange={(s) => {
              setScheme(s);
              force();
            }}
          />
        </div>
      </div>
      {(["coss", "editor", "saas"] as const).map((family) => (
        <div key={family}>
          <span className="block font-sans text-[10px] uppercase tracking-wide text-muted-foreground/70">
            {FAMILY_LABELS[family]}
          </span>
          <div className="mt-1 flex flex-wrap gap-1">
            {THEMES.filter((t) => t.family === family).map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={active === t.id}
                title={t.credit ?? t.name}
                onClick={() => {
                  setTheme(t.id);
                  force();
                }}
                className={cn(
                  "flex cursor-pointer items-center gap-1.5 rounded-md border px-1.5 py-0.5 font-sans text-[11px] hover:bg-accent",
                  active === t.id && "border-ring bg-accent",
                )}
              >
                <span className="relative size-3 shrink-0 overflow-hidden rounded-full border border-border" style={{ background: t.swatch[0] }}>
                  <span className="absolute inset-y-0 right-0 w-1/2" style={{ background: t.swatch[1] }} />
                  <span className="absolute bottom-0 right-0 h-1/2 w-1/4" style={{ background: t.swatch[2] }} />
                </span>
                {t.name}
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="flex flex-col gap-1 border-t pt-2">
        {tokens.map(([name, c, a]) => (
          <Row
            key={name}
            label={
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm border border-border" style={{ background: hex(c) }} />
                --{name}
              </span>
            }
          >
            {hex(c)}
            {a < 1 ? ` (α ${a.toFixed(2)})` : ""}
          </Row>
        ))}
      </div>
      <div className="flex flex-col gap-1 border-t pt-2">
        <div className="flex items-baseline justify-between">
          <span className="font-sans text-xs font-medium">Event text contrast</span>
          <span className={cn("tabular-nums", worst < 4.5 ? "text-red-500" : "text-muted-foreground")}>worst {Number.isFinite(worst) ? worst.toFixed(2) : "—"}:1</span>
        </div>
        {scores.map((s) => (
          <div key={s.color} className="flex items-center gap-2">
            <span className="flex h-5 w-20 items-center rounded-md px-1.5 font-sans text-[11px] font-medium" style={{ background: hex(s.bg), color: hex(s.text) }}>
              {s.color}
            </span>
            <span className={cn("ml-auto tabular-nums", s.ratio < 4.5 && "text-red-500")}>
              {s.ratio.toFixed(2)}:1 {s.ratio >= 7 ? "AAA" : s.ratio >= 4.5 ? "AA" : "fail"}
            </span>
          </div>
        ))}
      </div>
    </Section>
  );
}
