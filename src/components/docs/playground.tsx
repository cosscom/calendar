"use client";

import { useMemo, useState } from "react";
import { Kloq, type KloqProps } from "kloq";
import { RotateCcw } from "lucide-react";
import { DynamicCodeBlock } from "fumadocs-ui/components/dynamic-codeblock";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { propsNamed, type KloqPropDef, type KnobValue } from "./kloq-props";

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

function KnobControl({
  prop,
  value,
  onChange,
}: {
  prop: KloqPropDef;
  value: KnobValue;
  onChange: (value: KnobValue) => void;
}) {
  const knob = prop.knob!;
  if (knob.kind === "boolean") {
    return (
      <Label className="flex cursor-pointer flex-col gap-1 py-2.5">
        <span className="flex items-center justify-between gap-3">
          <span className="font-mono text-xs">{prop.name}</span>
          <Switch checked={value === true} onCheckedChange={(on) => onChange(on === true)} />
        </span>
        <span className="text-xs leading-snug text-muted-foreground">{prop.description}</span>
      </Label>
    );
  }
  if (knob.kind === "number") {
    return (
      <div className="flex flex-col gap-1.5 py-2.5">
        <div className="flex items-center justify-between gap-3">
          <span className="font-mono text-xs">{prop.name}</span>
          <span className="font-mono text-xs text-muted-foreground">{String(value)}</span>
        </div>
        <Slider
          value={typeof value === "number" ? value : knob.defaultValue}
          min={knob.min}
          max={knob.max}
          step={knob.step ?? 1}
          onValueChange={(v) => onChange(Array.isArray(v) ? v[0] : v)}
          aria-label={prop.name}
        />
        <span className="text-xs leading-snug text-muted-foreground">{prop.description}</span>
      </div>
    );
  }
  const selected = knob.options.findIndex((o) => JSON.stringify(o.value) === JSON.stringify(value));
  const items = knob.options.map((o, i) => ({ label: o.label, value: String(i) }));
  return (
    <div className="flex flex-col gap-1 py-2.5">
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono text-xs">{prop.name}</span>
        <Select
        items={items}
        value={String(Math.max(selected, 0))}
        onValueChange={(v) => {
          const option = knob.options[Number(v)];
          if (option) onChange(option.value);
        }}
      >
        <SelectTrigger className="w-40 shrink-0" aria-label={prop.name}>
          <SelectValue />
        </SelectTrigger>
        <SelectPopup>
          {items.map((it) => (
            <SelectItem key={it.value} value={it.value}>
              {it.label}
            </SelectItem>
          ))}
        </SelectPopup>
        </Select>
      </div>
      <span className="text-xs leading-snug text-muted-foreground">{prop.description}</span>
    </div>
  );
}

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
  const defaults = useMemo(
    () => Object.fromEntries(props.map((p) => [p.name, p.knob!.defaultValue])),
    [props],
  );
  const [values, setValues] = useState<Record<string, KnobValue>>(defaults);
  const live = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== UNSET));
  const dirty = props.some((p) => JSON.stringify(values[p.name]) !== JSON.stringify(p.knob!.defaultValue));
  const code = snippetFor(values, props, toolbar);

  return (
    <div data-playground className={cn("not-prose overflow-hidden rounded-xl border shadow-lg", className)}>
      <div className="grid lg:grid-cols-[1fr_20rem] xl:grid-cols-[1fr_22rem]">
        <div className="min-w-0 border-b lg:border-b-0 lg:border-r" style={{ height }}>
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
        <div data-playground-knobs className="flex flex-col divide-y overflow-y-auto px-4 py-2" style={{ maxHeight: height }}>
          <div className="flex items-center justify-between py-2">
            <p className="text-xs font-medium text-muted-foreground">Props</p>
            {dirty && (
              <Button size="sm" variant="ghost" className="h-6 gap-1 px-2 text-xs" onClick={() => setValues(defaults)}>
                <RotateCcw className="size-3" aria-hidden /> Reset
              </Button>
            )}
          </div>
          {props.map((p) => (
            <KnobControl
              key={p.name}
              prop={p}
              value={values[p.name]}
              onChange={(v) => setValues((s) => ({ ...s, [p.name]: v }))}
            />
          ))}
        </div>
      </div>
      <div className="border-t [&_figure]:my-0 [&_figure]:rounded-none [&_figure]:border-0">
        <DynamicCodeBlock lang="tsx" code={code} />
      </div>
    </div>
  );
}
