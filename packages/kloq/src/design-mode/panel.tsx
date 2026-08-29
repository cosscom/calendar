"use client";

import * as React from "react";
import { ChevronDown, ChevronsDownUp, ChevronsUpDown, GripHorizontal, X } from "lucide-react";
import { cn } from "../lib/utils";
import type { Corner, PanelState } from "./panel-state";

/* ── frame ───────────────────────────────────────────────────────── */

interface PanelContextValue {
  open: Record<string, boolean>;
  toggle: (id: string) => void;
}
const PanelContext = React.createContext<PanelContextValue | null>(null);

const CORNER_CLASS: Record<Corner, string> = {
  tl: "top-4 left-4",
  tr: "top-4 right-4",
  bl: "bottom-4 left-4",
  br: "bottom-4 right-4",
};

interface PanelProps {
  state: PanelState;
  patch: (p: Partial<PanelState>) => void;
  onClose: () => void;
  children: React.ReactNode;
}

export const Panel = React.forwardRef<HTMLDivElement, PanelProps>(function Panel(
  { state, patch, onClose, children },
  ref,
) {
  const innerRef = React.useRef<HTMLDivElement>(null);
  React.useImperativeHandle(ref, () => innerRef.current!);
  const [drag, setDrag] = React.useState<{ dx: number; dy: number } | null>(null);

  const onHandleDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = innerRef.current!;
    const start = { x: e.clientX, y: e.clientY };
    const rect = el.getBoundingClientRect();
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) =>
      setDrag({ dx: ev.clientX - start.x, dy: ev.clientY - start.y });
    const up = (ev: PointerEvent) => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      const cx = rect.left + rect.width / 2 + (ev.clientX - start.x);
      const cy = rect.top + rect.height / 2 + (ev.clientY - start.y);
      const corner: Corner = `${cy < innerHeight / 2 ? "t" : "b"}${cx < innerWidth / 2 ? "l" : "r"}` as Corner;
      setDrag(null);
      patch({ corner });
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
  };

  const ctx = React.useMemo<PanelContextValue>(
    () => ({
      open: state.open,
      toggle: (id) => patch({ open: { ...state.open, [id]: !state.open[id] } }),
    }),
    [state.open, patch],
  );
  const allOpen = Object.values(state.open).every(Boolean);

  return (
    <PanelContext.Provider value={ctx}>
      <div
        ref={innerRef}
        data-dm-panel
        className={cn(
          "pointer-events-auto fixed z-[3] flex w-72 max-h-[calc(100dvh-2rem)] flex-col overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-(--shadow-lg)",
          CORNER_CLASS[state.corner],
          drag ? "transition-none" : "transition-[top,left,right,bottom] duration-200",
        )}
        style={drag ? { transform: `translate(${drag.dx}px, ${drag.dy}px)` } : undefined}
      >
        <div
          className="flex shrink-0 cursor-grab select-none items-center gap-1 border-b px-2 py-1.5 active:cursor-grabbing"
          onPointerDown={onHandleDown}
        >
          <GripHorizontal className="size-3.5 text-muted-foreground" aria-hidden />
          <span className="ml-1 flex-1 font-sans text-[0.8125rem] font-semibold">Design</span>
          <IconButton
            label={allOpen ? "Collapse all sections" : "Expand all sections"}
            onClick={() =>
              patch({
                open: Object.fromEntries(Object.keys(state.open).map((k) => [k, !allOpen])),
              })
            }
          >
            {allOpen ? <ChevronsDownUp className="size-3.5" /> : <ChevronsUpDown className="size-3.5" />}
          </IconButton>
          <IconButton
            label={state.collapsed ? "Expand panel" : "Collapse panel"}
            onClick={() => patch({ collapsed: !state.collapsed })}
          >
            <ChevronDown className={cn("size-3.5 transition-transform", state.collapsed && "-rotate-90")} />
          </IconButton>
          <IconButton label="Close design mode (⌥D)" onClick={onClose}>
            <X className="size-3.5" />
          </IconButton>
        </div>
        {state.collapsed ? null : (
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain font-mono text-xs">
            {children}
          </div>
        )}
      </div>
    </PanelContext.Provider>
  );
});

function IconButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      onPointerDown={(e) => e.stopPropagation()}
      className="flex size-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
    >
      {children}
    </button>
  );
}

/* ── sections ────────────────────────────────────────────────────── */

export function Section({
  id,
  title,
  summary,
  children,
}: {
  id: string;
  title: string;
  /** shown in the header while closed */
  summary?: React.ReactNode;
  children: React.ReactNode;
}) {
  const ctx = React.useContext(PanelContext)!;
  const open = ctx.open[id] ?? false;
  return (
    <section className="border-b last:border-b-0">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => ctx.toggle(id)}
        className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left hover:bg-accent/50"
      >
        <ChevronDown
          className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", !open && "-rotate-90")}
          aria-hidden
        />
        <span className="font-sans text-xs font-semibold">{title}</span>
        {!open && summary ? (
          <span className="ml-auto truncate text-muted-foreground tabular-nums">{summary}</span>
        ) : null}
      </button>
      {open ? <div className="flex flex-col gap-2 px-3 pb-3">{children}</div> : null}
    </section>
  );
}

export function Row({
  label,
  children,
  className,
}: {
  label: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 items-baseline justify-between gap-3", className)}>
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 truncate text-right tabular-nums">{children}</span>
    </div>
  );
}

export function Toggle({
  id,
  label,
  checked,
  onChange,
}: {
  id: string;
  label: React.ReactNode;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-center justify-between gap-3">
      <span className="font-sans text-xs">{label}</span>
      <input
        id={id}
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="dm-switch"
      />
    </label>
  );
}

export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex items-center rounded-md border p-0.5">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "flex-1 cursor-pointer rounded-[5px] px-1.5 py-0.5 font-sans text-[11px] text-muted-foreground transition-colors",
            value === o.value && "bg-accent text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Range({
  label,
  value,
  min,
  max,
  step = 1,
  unit = "",
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="flex items-center gap-2">
      <span className="w-14 shrink-0 text-muted-foreground">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="dm-range min-w-0 flex-1"
      />
      <span className="w-12 shrink-0 text-right tabular-nums">
        {value}
        {unit}
      </span>
    </label>
  );
}
