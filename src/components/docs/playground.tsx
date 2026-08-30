"use client";

import { useMemo, useState, type ComponentProps, type CSSProperties } from "react";
import { Kloq, type KloqProps } from "kloq";
import { RotateCcw } from "lucide-react";
import { DynamicCodeBlock } from "fumadocs-ui/components/dynamic-codeblock";

import { cn } from "@/lib/utils";
import { Label } from "@/components/ui/label";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { propsNamed, type KloqPropDef, type KnobValue } from "./kloq-props";
import { CodeBlock, type CodeBlockProps } from "./ui/code-block";
import { Dot, Live, LiveFrame, StatusBar, StatusText } from "./ui/live-frame";

/** "" is the playground's "prop unset" marker — dropped before the spread and left out of the snippet. */
const UNSET = "";

function jsxValue(value: KnobValue): string {
  if (typeof value === "string") return `"${value}"`;
  if (typeof value === "number" || typeof value === "boolean") return `{${String(value)}}`;
  if (Array.isArray(value)) return `{[${value.map((v) => `"${v}"`).join(", ")}]}`;
  const body = Object.entries(value)
    .map(([k, v]) => `${k}: ${typeof v === "string" ? `"${v}"` : String(v)}`)
    .join(", ");
  return `{{ ${body} }}`;
}

export function snippetFor(values: Record<string, KnobValue>, props: KloqPropDef[], toolbar: boolean): string {
  // only what you changed: a prop at its default is noise in a snippet meant to be copied
  const attrs = props
    .filter((p) => values[p.name] !== UNSET && JSON.stringify(values[p.name]) !== JSON.stringify(p.knob!.defaultValue))
    .map((p) => {
      const v = values[p.name];
      return v === true ? `  ${p.name}` : `  ${p.name}=${jsxValue(v)}`;
    });
  const open = attrs.length ? `<Kloq\n${attrs.join("\n")}\n` : "<Kloq";
  if (toolbar) return `${open}>\n  <Kloq.Toolbar />\n</Kloq>`;
  return attrs.length ? `${open}/>` : "<Kloq />";
}

function KnobControl({ prop, value, onChange }: { prop: KloqPropDef; value: KnobValue; onChange: (value: KnobValue) => void }) {
  const knob = prop.knob!;
  const name = <span className="font-mono text-xs text-foreground">{prop.name}</span>;
  const help = <span className="text-xs leading-snug text-muted-foreground">{prop.description}</span>;
  if (knob.kind === "boolean") {
    return (
      <Label className="flex cursor-pointer flex-col items-stretch gap-1.5 py-3 font-normal">
        <span className="flex items-center justify-between gap-3">
          {name}
          <Switch checked={value === true} onCheckedChange={(on) => onChange(on === true)} />
        </span>
        {help}
      </Label>
    );
  }
  if (knob.kind === "number") {
    return (
      <div className="flex flex-col gap-2 py-3">
        <div className="flex items-center justify-between gap-3">
          {name}
          <span className="font-mono text-xs text-muted-foreground tabular-nums">{String(value)}</span>
        </div>
        <Slider
          value={typeof value === "number" ? value : knob.defaultValue}
          min={knob.min}
          max={knob.max}
          step={knob.step ?? 1}
          onValueChange={(v) => onChange(Array.isArray(v) ? v[0] : v)}
          aria-label={prop.name}
        />
        {help}
      </div>
    );
  }
  const selected = knob.options.findIndex((o) => JSON.stringify(o.value) === JSON.stringify(value));
  const items = knob.options.map((o, i) => ({ label: o.label, value: String(i) }));
  return (
    <div className="flex flex-col gap-1.5 py-3">
      <div className="flex items-center justify-between gap-3">
        {name}
        <Select
          items={items}
          value={String(Math.max(selected, 0))}
          onValueChange={(v) => {
            const option = knob.options[Number(v)];
            if (option) onChange(option.value);
          }}
        >
          <SelectTrigger size="sm" className="w-36 shrink-0 font-mono text-xs" aria-label={prop.name}>
            <SelectValue />
          </SelectTrigger>
          <SelectPopup>
            {items.map((it) => (
              <SelectItem key={it.value} value={it.value} className="font-mono text-xs">
                {it.label}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      </div>
      {help}
    </div>
  );
}

const SnippetPre = (props: ComponentProps<"pre">) => <CodeBlock {...(props as CodeBlockProps)} flush title="calendar.tsx" />;
const SNIPPET_OPTIONS = { themes: { light: "github-light", dark: "github-dark" }, components: { pre: SnippetPre } };

/**
 * A live <Kloq> beside a knob panel, with a snippet that rewrites itself.
 * `knobs` names props from the catalog; omit it for every knobbed prop.
 */
export function Playground({
  knobs,
  toolbar = false,
  height = "30rem",
  className,
}: {
  knobs?: string[];
  toolbar?: boolean;
  height?: string;
  className?: string;
}) {
  const props = useMemo(() => propsNamed(knobs), [knobs]);
  const defaults = useMemo(() => Object.fromEntries(props.map((p) => [p.name, p.knob!.defaultValue])), [props]);
  const [values, setValues] = useState<Record<string, KnobValue>>(defaults);
  const live = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== UNSET));
  const dirty = props.some((p) => JSON.stringify(values[p.name]) !== JSON.stringify(p.knob!.defaultValue));
  const code = snippetFor(values, props, toolbar);

  return (
    <LiveFrame data-playground className={className}>
      <StatusBar>
        <StatusText>
          <Live />
          <Dot />
          <span>playground</span>
          <Dot />
          <span>nothing is saved</span>
        </StatusText>
        <StatusText className="max-sm:hidden">flip a knob, copy the snippet</StatusText>
      </StatusBar>
      <div className="grid lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 border-b bg-background lg:border-b-0 lg:border-e" style={{ height }}>
          <Kloq
            persistence={false}
            designMode={{ hint: false }}
            // the pane sits beside the knobs and is often narrower than the collapse threshold
            responsive={false}
            {...(live as unknown as Partial<KloqProps>)}
          >
            {toolbar ? <Kloq.Toolbar /> : null}
          </Kloq>
        </div>
        <div
          data-playground-knobs
          className="flex min-h-0 flex-col lg:max-h-(--knobs-max) lg:overflow-y-auto"
          style={{ "--knobs-max": height } as CSSProperties}
        >
          <div className="sticky top-0 z-10 flex h-9 shrink-0 items-center justify-between border-b bg-card px-4 font-mono text-xs text-muted-foreground">
            <span>props</span>
            <button
              type="button"
              disabled={!dirty}
              onClick={() => setValues(defaults)}
              className={cn(
                "-me-1.5 inline-flex h-6 items-center gap-1.5 rounded-md px-1.5 font-mono text-xs transition-colors",
                dirty ? "text-foreground hover:bg-muted" : "text-muted-foreground/50",
              )}
            >
              <RotateCcw className="size-3" aria-hidden /> Reset
            </button>
          </div>
          <div className="flex flex-col divide-y px-4">
            {props.map((p) => (
              <KnobControl key={p.name} prop={p} value={values[p.name]} onChange={(v) => setValues((s) => ({ ...s, [p.name]: v }))} />
            ))}
          </div>
        </div>
      </div>
      <div className="border-t">
        <DynamicCodeBlock lang="tsx" code={code} options={SNIPPET_OPTIONS} />
      </div>
    </LiveFrame>
  );
}
