"use client";

import { Fragment, useMemo, useState, type ReactNode } from "react";
import { Kloq, type KloqProps } from "kloq";
import { RotateCcw } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";

/**
 * Interactive prop playground: a knob panel, a live <Kloq> re-rendering as
 * you flip props, and a code snippet that rewrites itself to match.
 *
 * The knob schema is plain data (no functions) so server-component docs
 * pages can pass it across the boundary. Values are spread onto <Kloq>
 * verbatim — a select option's `value` may be any JSON value, which is how
 * e.g. `workingHours` offers `{ start, end }` objects and `false` from one
 * knob.
 */

export type KnobValue =
  | string
  | number
  | boolean
  | Record<string, number | string | boolean>
  | string[];

export type Knob =
  | {
      kind: "boolean";
      prop: string;
      label?: string;
      hint?: string;
      defaultValue: boolean;
    }
  | {
      kind: "select";
      prop: string;
      label?: string;
      hint?: string;
      options: { label: string; value: KnobValue }[];
      defaultValue: KnobValue;
    }
  | {
      kind: "number";
      prop: string;
      label?: string;
      hint?: string;
      min: number;
      max: number;
      step?: number;
      defaultValue: number;
    };

/* ── snippet rendering — we generate the code, so we color it by hand
      with the same palette as the server-side shiki blocks. ─────────── */

const C = {
  tag: "#7ee787",
  attr: "#79c0ff",
  string: "#a5d6ff",
  constant: "#79c0ff",
  keyword: "#ff7b72",
  punct: "#c9d1d9",
} as const;

function serializeValue(value: KnobValue): ReactNode {
  if (typeof value === "string") {
    return <span style={{ color: C.string }}>&quot;{value}&quot;</span>;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return (
      <>
        <span style={{ color: C.punct }}>{"{"}</span>
        <span style={{ color: C.constant }}>{String(value)}</span>
        <span style={{ color: C.punct }}>{"}"}</span>
      </>
    );
  }
  if (Array.isArray(value)) {
    return (
      <>
        <span style={{ color: C.punct }}>{"{["}</span>
        {value.map((v, i) => (
          <Fragment key={i}>
            {i > 0 && <span style={{ color: C.punct }}>, </span>}
            <span style={{ color: C.string }}>&quot;{v}&quot;</span>
          </Fragment>
        ))}
        <span style={{ color: C.punct }}>{"]}"}</span>
      </>
    );
  }
  return (
    <>
      <span style={{ color: C.punct }}>{"{{ "}</span>
      {Object.entries(value).map(([k, v], i) => (
        <Fragment key={k}>
          {i > 0 && <span style={{ color: C.punct }}>, </span>}
          <span style={{ color: C.punct }}>{k}: </span>
          {typeof v === "string" ? (
            <span style={{ color: C.string }}>&quot;{v}&quot;</span>
          ) : (
            <span style={{ color: C.constant }}>{String(v)}</span>
          )}
        </Fragment>
      ))}
      <span style={{ color: C.punct }}>{" }}"}</span>
    </>
  );
}

function Snippet({
  values,
  knobs,
  toolbar,
}: {
  values: Record<string, KnobValue>;
  knobs: Knob[];
  toolbar: boolean;
}) {
  return (
    <pre className="overflow-x-auto p-4 font-mono text-sm leading-6 text-zinc-100">
      <code>
        <span style={{ color: C.punct }}>&lt;</span>
        <span style={{ color: C.tag }}>Kloq</span>
        {knobs.map((knob) => {
          const value = values[knob.prop];
          if (value === "") return null; // "" = prop unset
          // boolean true renders as the bare attribute, like real JSX
          return (
            <Fragment key={knob.prop}>
              {"\n  "}
              <span style={{ color: C.attr }}>{knob.prop}</span>
              {value === true ? null : <>=<wbr />{serializeValue(value)}</>}
            </Fragment>
          );
        })}
        {toolbar ? (
          <>
            {"\n"}
            <span style={{ color: C.punct }}>&gt;</span>
            {"\n  "}
            <span style={{ color: C.punct }}>&lt;</span>
            <span style={{ color: C.tag }}>Kloq.Toolbar</span>
            <span style={{ color: C.punct }}> /&gt;</span>
            {"\n"}
            <span style={{ color: C.punct }}>&lt;/</span>
            <span style={{ color: C.tag }}>Kloq</span>
            <span style={{ color: C.punct }}>&gt;</span>
          </>
        ) : (
          <>
            {"\n"}
            <span style={{ color: C.punct }}>/&gt;</span>
          </>
        )}
      </code>
    </pre>
  );
}

/* ── knob controls ─────────────────────────────────────────────────── */

function KnobControl({
  knob,
  value,
  onChange,
}: {
  knob: Knob;
  value: KnobValue;
  onChange: (value: KnobValue) => void;
}) {
  const label = knob.label ?? knob.prop;

  if (knob.kind === "boolean") {
    return (
      <Label className="flex cursor-pointer items-center justify-between gap-3 py-2">
        <span className="flex flex-col gap-0.5">
          <span className="font-mono text-xs">{label}</span>
          {knob.hint && (
            <span className="text-xs text-muted-foreground">{knob.hint}</span>
          )}
        </span>
        <Switch
          checked={value === true}
          onCheckedChange={(on) => onChange(on === true)}
        />
      </Label>
    );
  }

  if (knob.kind === "number") {
    return (
      <div className="flex flex-col gap-1.5 py-2">
        <div className="flex items-center justify-between gap-3">
          <span className="font-mono text-xs">{label}</span>
          <span className="font-mono text-xs text-muted-foreground">
            {String(value)}
          </span>
        </div>
        <Slider
          value={typeof value === "number" ? value : knob.defaultValue}
          min={knob.min}
          max={knob.max}
          step={knob.step ?? 1}
          onValueChange={(v) => onChange(Array.isArray(v) ? v[0] : v)}
          aria-label={label}
        />
        {knob.hint && (
          <span className="text-xs text-muted-foreground">{knob.hint}</span>
        )}
      </div>
    );
  }

  const selected = knob.options.findIndex(
    (o) => JSON.stringify(o.value) === JSON.stringify(value),
  );
  const items = knob.options.map((o, i) => ({
    label: o.label,
    value: String(i),
  }));
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <span className="flex flex-col gap-0.5">
        <span className="font-mono text-xs">{label}</span>
        {knob.hint && (
          <span className="text-xs text-muted-foreground">{knob.hint}</span>
        )}
      </span>
      <Select
        items={items}
        value={String(Math.max(selected, 0))}
        onValueChange={(v) => {
          const option = knob.options[Number(v)];
          if (option) onChange(option.value);
        }}
      >
        <SelectTrigger className="w-36 shrink-0" aria-label={label}>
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
  );
}

/* ── the playground ────────────────────────────────────────────────── */

export function KloqPlayground({
  knobs,
  toolbar = false,
  height = "30rem",
  className,
}: {
  knobs: Knob[];
  /** render <Kloq.Toolbar /> inside the demo (and in the snippet) */
  toolbar?: boolean;
  height?: string;
  className?: string;
}) {
  const defaults = useMemo(
    () => Object.fromEntries(knobs.map((k) => [k.prop, k.defaultValue])),
    [knobs],
  );
  const [values, setValues] = useState<Record<string, KnobValue>>(defaults);
  // "" is the playground's "prop unset" marker — dropped before the spread
  const liveProps = Object.fromEntries(
    Object.entries(values).filter(([, v]) => v !== ""),
  );
  const dirty = knobs.some(
    (k) => JSON.stringify(values[k.prop]) !== JSON.stringify(k.defaultValue),
  );

  return (
    <div className={cn("overflow-hidden rounded-xl border shadow-lg", className)}>
      <div className="grid lg:grid-cols-[1fr_15rem]">
        <div className="min-w-0 border-b lg:border-b-0 lg:border-r" style={{ height }}>
          <Kloq
            persistence={false}
            designMode={{ hint: false }}
            /* the demo pane sits beside the knob panel and is often narrower
               than the responsive collapse threshold — the knobs must stay
               authoritative, so the collapse is off here */
            responsive={false}
            {...(liveProps as unknown as Partial<KloqProps>)}
          >
            {toolbar ? <Kloq.Toolbar /> : null}
          </Kloq>
        </div>
        <div className="flex flex-col gap-1 overflow-y-auto p-4" style={{ maxHeight: height }}>
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-muted-foreground">Props</p>
            {dirty && (
              <Button
                size="sm"
                variant="ghost"
                className="h-6 gap-1 px-2 text-xs"
                onClick={() => setValues(defaults)}
              >
                <RotateCcw className="size-3" aria-hidden /> Reset
              </Button>
            )}
          </div>
          {knobs.map((knob) => (
            <KnobControl
              key={knob.prop}
              knob={knob}
              value={values[knob.prop]}
              onChange={(v) => setValues((s) => ({ ...s, [knob.prop]: v }))}
            />
          ))}
        </div>
      </div>
      <div className="border-t bg-zinc-950">
        <div className="border-b border-zinc-800 px-4 py-2.5 font-mono text-xs text-zinc-500">
          live snippet — edits itself as you flip the knobs
        </div>
        <Snippet values={values} knobs={knobs} toolbar={toolbar} />
      </div>
    </div>
  );
}
