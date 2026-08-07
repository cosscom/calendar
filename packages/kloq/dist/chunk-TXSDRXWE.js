"use client";
import {
  THEMES,
  getScheme,
  getTheme,
  setScheme,
  setTheme
} from "./chunk-THQGQGJQ.js";

// src/design-mode/design-mode-provider.tsx
import * as React from "react";

// src/lib/craft-bus.ts
var listeners = /* @__PURE__ */ new Set();
var lastFrame = null;
var designMode = false;
var craftBus = {
  emit(e) {
    if (e.type === "drag:frame" || e.type === "drag:start") lastFrame = e.frame;
    if (e.type === "drag:end") lastFrame = null;
    if (e.type === "design-mode") designMode = e.enabled;
    for (const l of listeners) l(e);
  },
  subscribe(l) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  /** last published drag frame, or null when idle */
  get frame() {
    return lastFrame;
  },
  get designMode() {
    return designMode;
  }
};

// src/lib/keyboard-scope.ts
var TEXT_ENTRY_SELECTOR = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';
var WIDGET_ROLES = [
  // text entry expressed via ARIA rather than a real input
  "textbox",
  "searchbox",
  "spinbutton",
  // composite widgets that consume arrows / typeahead themselves
  "combobox",
  "listbox",
  "option",
  "menu",
  "menubar",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "grid",
  "gridcell",
  "treegrid",
  "tree",
  "treeitem",
  "tablist",
  "tab",
  "slider",
  // an author explicitly claiming all keys
  "application"
];
var INTERACTIVE_WIDGET_SELECTOR = [
  TEXT_ENTRY_SELECTOR,
  ...WIDGET_ROLES.map((r) => `[role="${r}"]`)
].join(", ");
function asClosestLike(target) {
  return typeof target === "object" && target !== null && typeof target.closest === "function" ? target : null;
}
function isTypingTarget(target) {
  const el = asClosestLike(target);
  return el !== null && el.closest(INTERACTIVE_WIDGET_SELECTOR) !== null;
}
function isTypingEvent(e) {
  return e.isComposing === true || isTypingTarget(e.target);
}
function scopeFocusState(root, active, body, documentElement) {
  if (!root) return "outside";
  if (active == null || body !== void 0 && active === body || documentElement !== void 0 && active === documentElement)
    return "unowned";
  return root.contains(active) ? "inside" : "outside";
}
function ownsKeyboard(state, pointerInside) {
  if (state === "inside") return true;
  if (state === "unowned") return pointerInside;
  return false;
}
function watchKeyboardScope(getRoot) {
  let pointerInside = false;
  const onPointerDown = (e) => {
    const root = getRoot();
    pointerInside = !!root && root.contains(e.target);
  };
  document.addEventListener("pointerdown", onPointerDown, true);
  return {
    owns: () => {
      const root = getRoot();
      const state = scopeFocusState(
        root,
        document.activeElement,
        document.body,
        document.documentElement
      );
      return ownsKeyboard(state, pointerInside);
    },
    dispose: () => document.removeEventListener("pointerdown", onPointerDown, true)
  };
}

// src/design-mode/design-mode-provider.tsx
import { jsx } from "react/jsx-runtime";
var DesignModeContext = React.createContext(
  null
);
function useDesignMode() {
  const ctx = React.useContext(DesignModeContext);
  if (!ctx)
    throw new Error("useDesignMode must be used within <DesignModeProvider>");
  return ctx;
}
function DesignModeProvider({
  children,
  scopeRef,
  globalToggle
}) {
  const [enabled, setEnabledState] = React.useState(false);
  const setEnabled = React.useCallback((on) => {
    setEnabledState((prev) => {
      if (prev === on) return prev;
      return on;
    });
  }, []);
  const toggle = React.useCallback(() => {
    setEnabledState((prev) => !prev);
  }, []);
  React.useEffect(() => {
    const root = document.documentElement;
    if (enabled) root.setAttribute("data-design-mode", "true");
    else root.removeAttribute("data-design-mode");
    craftBus.emit({ type: "design-mode", enabled });
  }, [enabled]);
  const isGlobal = globalToggle ?? !scopeRef;
  React.useEffect(() => {
    const scope = watchKeyboardScope(() => scopeRef?.current ?? null);
    const onKeyDown = (e) => {
      if (e.defaultPrevented) return;
      if (!(e.code === "KeyD" && e.altKey && !e.metaKey && !e.ctrlKey)) return;
      if (isTypingEvent(e)) return;
      if (!isGlobal && !scope.owns()) return;
      e.preventDefault();
      toggle();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      scope.dispose();
    };
  }, [toggle, scopeRef, isGlobal]);
  const value = React.useMemo(
    () => ({ enabled, setEnabled, toggle }),
    [enabled, setEnabled, toggle]
  );
  return /* @__PURE__ */ jsx(DesignModeContext.Provider, { value, children });
}

// src/design-mode/design-mode-overlay.tsx
import * as React3 from "react";

// src/ui/card.tsx
import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";

// src/lib/utils.ts
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";
function cn(...inputs) {
  return twMerge(clsx(inputs));
}

// src/ui/card.tsx
function Card({
  className,
  render,
  ...props
}) {
  const defaultProps = {
    className: cn(
      "relative flex flex-col rounded-2xl border bg-card not-dark:bg-clip-padding text-card-foreground shadow-xs/5 before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-2xl)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)] dark:before:shadow-[0_-1px_--theme(--color-white/6%)]",
      className
    ),
    "data-slot": "card"
  };
  return useRender({
    defaultTagName: "div",
    props: mergeProps(defaultProps, props),
    render
  });
}

// src/ui/label.tsx
import { mergeProps as mergeProps2 } from "@base-ui/react/merge-props";
import { useRender as useRender2 } from "@base-ui/react/use-render";
function Label({
  className,
  render,
  ...props
}) {
  const defaultProps = {
    className: cn(
      "inline-flex items-center gap-2 font-medium text-base/4.5 text-foreground sm:text-sm/4",
      className
    ),
    "data-slot": "label"
  };
  return useRender2({
    defaultTagName: "label",
    props: mergeProps2(defaultProps, props),
    render
  });
}

// src/ui/switch.tsx
import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { jsx as jsx2 } from "react/jsx-runtime";
function Switch({
  className,
  ...props
}) {
  return /* @__PURE__ */ jsx2(
    SwitchPrimitive.Root,
    {
      className: cn(
        "inline-flex h-[calc(var(--thumb-size)+2px)] w-[calc(var(--thumb-size)*2-2px)] shrink-0 items-center rounded-full p-px outline-none transition-[background-color,box-shadow] duration-200 [--thumb-size:--spacing(5)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background data-disabled:cursor-not-allowed data-checked:bg-primary data-unchecked:bg-input data-disabled:opacity-64 sm:[--thumb-size:--spacing(4)]",
        className
      ),
      "data-slot": "switch",
      ...props,
      children: /* @__PURE__ */ jsx2(
        SwitchPrimitive.Thumb,
        {
          className: cn(
            "pointer-events-none block aspect-square h-full origin-left in-[[role=switch]:active,[data-slot=label]:active,[data-slot=field-label]:active]:not-data-disabled:scale-x-110 in-[[role=switch]:active,[data-slot=label]:active,[data-slot=field-label]:active]:rounded-[var(--thumb-size)/calc(var(--thumb-size)*1.1)] rounded-(--thumb-size) bg-background shadow-sm/5 will-change-transform [transition:translate_.15s,border-radius_.15s,scale_.1s_.1s,transform-origin_.15s] data-checked:origin-[var(--thumb-size)_50%] data-checked:translate-x-[calc(var(--thumb-size)-4px)]"
          ),
          "data-slot": "switch-thumb"
        }
      )
    }
  );
}

// src/ui/slider.tsx
import { Slider as SliderPrimitive } from "@base-ui/react/slider";
import * as React2 from "react";
import { jsx as jsx3, jsxs } from "react/jsx-runtime";
function Slider({
  className,
  children,
  defaultValue,
  value,
  min = 0,
  max = 100,
  ...props
}) {
  const _values = React2.useMemo(() => {
    if (value !== void 0) {
      return Array.isArray(value) ? value : [value];
    }
    if (defaultValue !== void 0) {
      return Array.isArray(defaultValue) ? defaultValue : [defaultValue];
    }
    return [min];
  }, [value, defaultValue, min]);
  return /* @__PURE__ */ jsxs(
    SliderPrimitive.Root,
    {
      className: cn("data-[orientation=horizontal]:w-full", className),
      defaultValue,
      max,
      min,
      thumbAlignment: "edge",
      value,
      ...props,
      children: [
        children,
        /* @__PURE__ */ jsx3(
          SliderPrimitive.Control,
          {
            className: "flex touch-none select-none data-disabled:pointer-events-none data-[orientation=vertical]:h-full data-[orientation=vertical]:min-h-44 data-[orientation=horizontal]:w-full data-[orientation=horizontal]:min-w-44 data-[orientation=vertical]:flex-col data-disabled:opacity-64",
            "data-slot": "slider-control",
            children: /* @__PURE__ */ jsxs(
              SliderPrimitive.Track,
              {
                className: "relative grow select-none before:absolute before:rounded-full before:bg-input data-[orientation=horizontal]:h-1 data-[orientation=vertical]:h-full data-[orientation=horizontal]:w-full data-[orientation=vertical]:w-1 data-[orientation=horizontal]:before:inset-x-0.5 data-[orientation=vertical]:before:inset-x-0 data-[orientation=horizontal]:before:inset-y-0 data-[orientation=vertical]:before:inset-y-0.5",
                "data-slot": "slider-track",
                children: [
                  /* @__PURE__ */ jsx3(
                    SliderPrimitive.Indicator,
                    {
                      className: "select-none rounded-full bg-primary data-[orientation=horizontal]:ms-0.5 data-[orientation=vertical]:mb-0.5",
                      "data-slot": "slider-indicator"
                    }
                  ),
                  Array.from({ length: _values.length }, (_, index) => /* @__PURE__ */ jsx3(
                    SliderPrimitive.Thumb,
                    {
                      className: "block size-5 shrink-0 select-none rounded-full border border-input bg-white not-dark:bg-clip-padding shadow-xs/5 outline-none transition-[box-shadow,scale] before:absolute before:inset-0 before:rounded-full before:shadow-[0_1px_--theme(--color-black/4%)] has-focus-visible:ring-[3px] has-focus-visible:ring-ring/24 data-dragging:scale-120 sm:size-4 dark:border-background dark:has-focus-visible:ring-ring/48 [:has(*:focus-visible),[data-dragging]]:shadow-none",
                      "data-slot": "slider-thumb",
                      index
                    },
                    String(index)
                  ))
                ]
              }
            )
          }
        )
      ]
    }
  );
}

// src/design-mode/network-sim.ts
var current = null;
var registryListeners = /* @__PURE__ */ new Set();
function registerNetworkSim(handle) {
  current = handle;
  for (const l of registryListeners) l();
}
function getNetworkSim() {
  return current;
}
function subscribeNetworkSim(listener) {
  registryListeners.add(listener);
  return () => registryListeners.delete(listener);
}

// src/ui/tooltip.tsx
import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";
import { jsx as jsx4 } from "react/jsx-runtime";
var TooltipCreateHandle = TooltipPrimitive.createHandle;
var TooltipProvider = TooltipPrimitive.Provider;
var Tooltip = TooltipPrimitive.Root;
function TooltipTrigger(props) {
  return /* @__PURE__ */ jsx4(TooltipPrimitive.Trigger, { "data-slot": "tooltip-trigger", ...props });
}
function TooltipPopup({
  className,
  align = "center",
  sideOffset = 4,
  side = "top",
  anchor,
  children,
  portalProps,
  ...props
}) {
  return /* @__PURE__ */ jsx4(TooltipPrimitive.Portal, { ...portalProps, children: /* @__PURE__ */ jsx4(
    TooltipPrimitive.Positioner,
    {
      align,
      anchor,
      className: "z-50 h-(--positioner-height) w-(--positioner-width) max-w-(--available-width) transition-[top,left,right,bottom,transform] data-instant:transition-none",
      "data-slot": "tooltip-positioner",
      side,
      sideOffset,
      children: /* @__PURE__ */ jsx4(
        TooltipPrimitive.Popup,
        {
          className: cn(
            "relative flex h-(--popup-height,auto) w-(--popup-width,auto) origin-(--transform-origin) text-balance rounded-md border bg-popover not-dark:bg-clip-padding text-popover-foreground text-xs shadow-md/5 transition-[width,height,scale,opacity] before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-md)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)] data-ending-style:scale-98 data-starting-style:scale-98 data-ending-style:opacity-0 data-starting-style:opacity-0 data-instant:duration-0 dark:before:shadow-[0_-1px_--theme(--color-white/6%)]",
            className
          ),
          "data-slot": "tooltip-popup",
          ...props,
          children: /* @__PURE__ */ jsx4(
            TooltipPrimitive.Viewport,
            {
              className: "relative size-full overflow-clip px-(--viewport-inline-padding) py-1 [--viewport-inline-padding:--spacing(2)] data-instant:transition-none **:data-current:data-ending-style:opacity-0 **:data-current:data-starting-style:opacity-0 **:data-previous:data-ending-style:opacity-0 **:data-previous:data-starting-style:opacity-0 **:data-current:w-[calc(var(--popup-width)-2*var(--viewport-inline-padding)-2px)] **:data-previous:w-[calc(var(--popup-width)-2*var(--viewport-inline-padding)-2px)] **:data-previous:truncate **:data-current:opacity-100 **:data-previous:opacity-100 **:data-current:transition-opacity **:data-previous:transition-opacity",
              "data-slot": "tooltip-viewport",
              children
            }
          )
        }
      )
    }
  ) });
}

// src/lib/calendar-types.ts
var isBusy = (e) => e.busy !== false;
var DAY_NAMES_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
function formatDaySpan(startDay, endDay, names = DAY_NAMES_SHORT) {
  const a = names[startDay] ?? `Day ${startDay + 1}`;
  const b = names[endDay] ?? `Day ${endDay + 1}`;
  return startDay === endDay ? a : `${a} \u2013 ${b}`;
}
var MIN_N_DAY_VIEW = 2;
var MAX_N_DAY_VIEW = 14;
var MONTH_WEEKS = 6;
var MONTH_DAYS = MONTH_WEEKS * 7;
var AGENDA_DAYS = 30;
function viewKind(view) {
  if (view === "week" || view === "day" || view === "month" || view === "agenda")
    return view;
  return "days";
}
function isTimeGridView(view) {
  const kind = view === "days" ? "days" : viewKind(view);
  return kind === "day" || kind === "days" || kind === "week";
}
var sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
function startOfWeek(d, weekStartsOn = 1) {
  const out = startOfLocalDay(d);
  out.setDate(out.getDate() - (out.getDay() - weekStartsOn + 7) % 7);
  return out;
}
function resolveView(view = "week", weekStartsOn = 1, date = /* @__PURE__ */ new Date()) {
  const anchor = startOfLocalDay(date);
  const kind = viewKind(view);
  let start;
  let count;
  let month;
  if (kind === "week") {
    start = startOfWeek(anchor, weekStartsOn);
    count = 7;
  } else if (kind === "day") {
    start = anchor;
    count = 1;
  } else if (kind === "month") {
    month = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    start = startOfWeek(month, weekStartsOn);
    count = MONTH_DAYS;
  } else if (kind === "agenda") {
    start = anchor;
    count = AGENDA_DAYS;
  } else {
    start = anchor;
    count = Math.max(
      MIN_N_DAY_VIEW,
      Math.min(MAX_N_DAY_VIEW, Math.round(view))
    );
  }
  const days = Array.from({ length: count }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return d;
  });
  const today = /* @__PURE__ */ new Date();
  return {
    kind,
    dayCount: count,
    days,
    month,
    todayIndex: days.findIndex((d) => sameDay(d, today)),
    namesShort: days.map(
      (d) => d.toLocaleDateString("en-US", { weekday: "short" })
    ),
    namesLong: days.map(
      (d) => d.toLocaleDateString("en-US", { weekday: "long" })
    )
  };
}
var DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
function isDateOnly(s) {
  return DATE_ONLY.test(s);
}
function parseInstant(s) {
  const m = DATE_ONLY.exec(s);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  return Date.parse(s);
}
var pad2 = (n) => String(n).padStart(2, "0");
function toDateOnlyString(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
function startOfLocalDay(d) {
  const out = new Date(d);
  out.setHours(0, 0, 0, 0);
  return out;
}
function addDays(d, n) {
  const out = new Date(d);
  out.setDate(out.getDate() + n);
  return out;
}
function minutesOfDate(d) {
  return d.getHours() * 60 + d.getMinutes();
}
var MS_PER_DAY = 864e5;
function daysBetween(a, b) {
  return Math.round(
    (startOfLocalDay(b).getTime() - startOfLocalDay(a).getTime()) / MS_PER_DAY
  );
}
function wallMinutesBetween(start, end) {
  const a = parseInstant(start);
  const b = parseInstant(end);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  const da = new Date(a);
  const db = new Date(b);
  return daysBetween(da, db) * 1440 + minutesOfDate(db) - minutesOfDate(da);
}
var clampColumn = (view, col) => Math.max(0, Math.min(view.days.length - 1, col));
function instantAt(view, col, minutes) {
  const d = startOfLocalDay(view.days[clampColumn(view, col)]);
  d.setMinutes(d.getMinutes() + Math.round(minutes));
  return formatInstant(d);
}
function formatInstant(d) {
  const off = -d.getTimezoneOffset();
  const zone = off === 0 ? "Z" : `${off < 0 ? "-" : "+"}${pad2(Math.floor(Math.abs(off) / 60))}:${pad2(Math.abs(off) % 60)}`;
  return `${toDateOnlyString(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}` + zone;
}
function instantPlus(start, minutes) {
  const ms = parseInstant(start);
  if (Number.isNaN(ms)) return start;
  const d = new Date(ms);
  d.setMinutes(d.getMinutes() + Math.round(minutes));
  return formatInstant(d);
}
function dateOnlyAt(view, col) {
  return toDateOnlyString(view.days[clampColumn(view, col)]);
}
function dateOnlyAfter(view, col) {
  return toDateOnlyString(addDays(view.days[clampColumn(view, col)], 1));
}
var HOUR_HEIGHT = 64;
var DAY_START_HOUR = 0;
var DAY_END_HOUR = 24;
var SNAP_MIN = 15;
var SNAP_FINE_MIN = 5;
var MIN_EVENT_MIN = 15;
var DRAG_THRESHOLD_PX = 4;
var minutesToPx = (min) => min / 60 * HOUR_HEIGHT;
var pxToMinutes = (px2) => px2 / HOUR_HEIGHT * 60;
var snapMinutes = (min, step) => Math.round(min / step) * step;
var clampMinutes = (min) => Math.max(DAY_START_HOUR * 60, Math.min(DAY_END_HOUR * 60, min));
var hour12Cache = /* @__PURE__ */ new Map();
function localeIsHour12(locale) {
  const key = locale ?? "";
  const hit = hour12Cache.get(key);
  if (hit !== void 0) return hit;
  let is12 = true;
  try {
    is12 = new Intl.DateTimeFormat(locale, { hour: "numeric" }).resolvedOptions().hour12 ?? false;
  } catch {
    is12 = true;
  }
  hour12Cache.set(key, is12);
  return is12;
}
var atMinutes = (min) => {
  const d = new Date(2e3, 0, 1);
  d.setMinutes(Math.round(min));
  return d;
};
function formatMinutes(min, opts) {
  const h = Math.floor(min / 60) % 24;
  const m = Math.round(min % 60);
  if (!opts || opts.locale === void 0 && opts.hour12 === void 0) {
    const period = h < 12 ? "AM" : "PM";
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return m === 0 ? `${h12} ${period}` : `${h12}:${String(m).padStart(2, "0")} ${period}`;
  }
  const use12 = opts.hour12 ?? localeIsHour12(opts.locale);
  const d = atMinutes(h * 60 + m);
  try {
    return d.toLocaleTimeString(
      opts.locale,
      use12 ? m === 0 ? { hour: "numeric", hour12: true } : { hour: "numeric", minute: "2-digit", hour12: true } : { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }
    );
  } catch {
    return formatMinutes(min);
  }
}
function formatRange(startMin, endMin, opts) {
  return `${formatMinutes(startMin, opts)} \u2013 ${formatMinutes(endMin, opts)}`;
}

// src/design-mode/pins.ts
var PINS = {
  "intent-threshold": {
    title: "4px of intent",
    note: "Nothing exists until the pointer travels 4px. A click is a click \u2014 a stray tap on empty grid never spawns a phantom event."
  },
  "snap-ease": {
    title: "Visible magnetism",
    note: "The block eases into each 15-minute snap instead of teleporting. You can watch the magnet pull \u2014 hold \u2325 for 5-minute steps."
  },
  weld: {
    title: "The weld",
    note: "The exact point you grabbed stays under the pointer for the entire drag. If the cursor ever drifts off the edge it picked up, the whole illusion dies \u2014 so it never does."
  },
  ghost: {
    title: "Origin ghost",
    note: "The event's original slot stays behind at 40% opacity while you drag. You always know where it came from \u2014 and where Escape will send it back."
  },
  "edge-scroll": {
    title: "Ramped auto-scroll",
    note: "Near the edge, the grid scrolls with velocity ramped by pointer proximity \u2014 not a binary on/off grab. The calendar never snatches the page away from you."
  },
  "allday-promote": {
    title: "Mid-gesture promotion",
    note: "Drag a timed draft across a day boundary and it morphs up into the all-day lane without releasing \u2014 the FLIP transform composes over the live weld, so the pointer never lets go."
  },
  "resize-handle": {
    title: "Forgiving handles",
    note: "The resize hit zone is 8px tall and extends past the block's edge \u2014 the target is bigger than the pixels you see. Fitts's law, honored quietly."
  },
  "optimistic-revert": {
    title: "Failure has physics",
    note: "Commits are optimistic; when the server rejects one, the event doesn't snap back \u2014 it springs back the way Escape does. The same physics that placed it un-places it."
  },
  "align-guides": {
    title: "Magnetic alignment",
    note: "When a dragged edge comes within 4px of another event's edge \u2014 any column \u2014 a hairline flashes across the grid and the snap bends toward the alignment. The grid suggests; other events insist."
  },
  "keyboard-spring": {
    title: "The keyboard spring",
    note: "\u2325-arrow nudges settle on a shorter spring than pointer drags \u2014 180ms, stiffer. A keypress carries no momentum, so the motion doesn't pretend it does."
  },
  "menu-color-preview": {
    title: "Preview on the real thing",
    note: "Hovering a colour in the context menu repaints the actual block, not a swatch \u2014 the same live-DOM discipline the drag engine uses. Leaving the row restores it; clicking commits to the store. You judge the colour where it will live."
  },
  "menu-origin": {
    title: "Menus grow from the pointer",
    note: "The context menu is anchored to a zero-size rect at the click point, so its transform-origin is exactly where you pressed. It scales out of your cursor instead of fading in from nowhere."
  },
  "ghost-fields": {
    title: "Chrome on demand",
    note: "Panel fields are plain icon + text rows until you hover or focus them, then they materialise a border. Six bordered boxes make every field look equally important \u2014 and an empty placeholder shout as loud as the title."
  },
  "live-duration": {
    title: "Duration that keeps up",
    note: "Resize an event and the duration readout re-derives per frame alongside the time range. A stale '1h' sitting next to a range that says otherwise reads as broken, so it never gets the chance."
  },
  "keyboard-scope": {
    title: "Keys you don't own",
    note: "The keyboard layer listens on the document but only acts when the calendar actually has focus \u2014 including the case where a click left focus on <body>. An embedded calendar that eats the host page's arrow keys is a bug, not a feature."
  }
};
var PIN_ORDER = Object.keys(PINS);

// src/design-mode/design-mode-overlay.tsx
import { Fragment, jsx as jsx5, jsxs as jsxs2 } from "react/jsx-runtime";
function scanPins() {
  const placed = [];
  for (const id of PIN_ORDER) {
    const el = document.querySelector(`[data-craft="${id}"]`);
    if (!el) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;
    placed.push({
      id,
      num: placed.length + 1,
      // anchor: top-right corner, nudged inward
      x: rect.right - 4,
      y: rect.top + 4,
      label: el.dataset.craftLabel
    });
  }
  return placed;
}
function Pins() {
  const [pins, setPins] = React3.useState([]);
  const [hovered, setHovered] = React3.useState(null);
  const containerRef = React3.useRef(null);
  const didAnimate = React3.useRef(false);
  React3.useEffect(() => {
    let raf = 0;
    let dragging = false;
    const rescan = () => {
      if (dragging) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setPins(scanPins()));
    };
    rescan();
    const unsub = craftBus.subscribe((e) => {
      if (e.type === "drag:start") {
        dragging = true;
        containerRef.current?.setAttribute("data-dragging", "true");
      } else if (e.type === "drag:end") {
        dragging = false;
        setTimeout(() => {
          containerRef.current?.removeAttribute("data-dragging");
          rescan();
        }, 250);
      }
    });
    const mo = new MutationObserver(rescan);
    mo.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-craft", "data-craft-label", "style", "class"]
    });
    window.addEventListener("scroll", rescan, { capture: true, passive: true });
    window.addEventListener("resize", rescan, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      unsub();
      mo.disconnect();
      window.removeEventListener("scroll", rescan, { capture: true });
      window.removeEventListener("resize", rescan);
    };
  }, []);
  React3.useEffect(() => {
    if (didAnimate.current || pins.length === 0 || !containerRef.current)
      return;
    didAnimate.current = true;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const dots = containerRef.current.querySelectorAll("[data-dm-pin]");
    dots.forEach((dot, i) => {
      dot.animate(
        [
          { opacity: 0, transform: "scale(0.4)" },
          { opacity: 1, transform: "scale(1)" }
        ],
        {
          duration: 240,
          delay: i * 60,
          easing: "cubic-bezier(0.2, 0.9, 0.3, 1.3)",
          fill: "backwards"
        }
      );
    });
  }, [pins]);
  const hoveredPin = pins.find((p) => p.id === hovered);
  const hoveredNote = hoveredPin ? PINS[hoveredPin.id] : null;
  return /* @__PURE__ */ jsxs2("div", { ref: containerRef, children: [
    pins.map((pin) => /* @__PURE__ */ jsx5(
      "div",
      {
        className: "dm-pin",
        "data-dm-pin": true,
        style: { left: pin.x, top: pin.y },
        onMouseEnter: () => setHovered(pin.id),
        onMouseLeave: () => setHovered((h) => h === pin.id ? null : h),
        children: pin.num
      },
      pin.id
    )),
    hoveredPin && hoveredNote ? /* @__PURE__ */ jsxs2(
      Card,
      {
        className: "dm-pin-card gap-1 px-3.5 py-3",
        style: {
          left: Math.min(hoveredPin.x + 14, window.innerWidth - 288),
          top: Math.min(hoveredPin.y - 6, window.innerHeight - 160)
        },
        children: [
          /* @__PURE__ */ jsxs2("div", { className: "font-semibold text-sm", children: [
            /* @__PURE__ */ jsx5("span", { className: "mr-1.5 text-red-500 tabular-nums", children: hoveredPin.num }),
            hoveredNote.title
          ] }),
          /* @__PURE__ */ jsx5("div", { className: "text-muted-foreground text-xs leading-relaxed", children: hoveredNote.note })
        ]
      }
    ) : null
  ] });
}
var px = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? String(Math.round(n * 10) / 10) : "0";
};
function shorthand(t, r, b, l) {
  const [T, R, B, L] = [px(t), px(r), px(b), px(l)];
  if (T === R && R === B && B === L) return T;
  if (T === B && R === L) return `${T} ${R}`;
  return `${T} ${R} ${B} ${L}`;
}
function describeElement(target, rect) {
  const cs = getComputedStyle(target);
  const lines = [`${Math.round(rect.width)} \xD7 ${Math.round(rect.height)}`];
  const radius = shorthand(
    cs.borderTopLeftRadius,
    cs.borderTopRightRadius,
    cs.borderBottomRightRadius,
    cs.borderBottomLeftRadius
  );
  if (radius !== "0") lines.push(`r ${radius}`);
  const pad = shorthand(
    cs.paddingTop,
    cs.paddingRight,
    cs.paddingBottom,
    cs.paddingLeft
  );
  if (pad !== "0") lines.push(`p ${pad}`);
  if (target.textContent?.trim())
    lines.push(`${px(cs.fontSize)}/${px(cs.lineHeight)} \xB7 ${cs.fontWeight}`);
  if (/^(flex|grid|inline-flex|inline-grid)$/.test(cs.display)) {
    const gap = cs.columnGap === cs.rowGap ? px(cs.rowGap) : `${px(cs.rowGap)} ${px(cs.columnGap)}`;
    lines.push(`${cs.display}${gap !== "0" ? ` \xB7 gap ${gap}` : ""}`);
  }
  const bw = px(cs.borderTopWidth);
  if (bw !== "0") lines.push(`border ${bw}`);
  return lines.join("\n");
}
function HoverInspect() {
  const outlineRef = React3.useRef(null);
  const badgeRef = React3.useRef(null);
  React3.useEffect(() => {
    const outline = outlineRef.current;
    const badge = badgeRef.current;
    if (!outline || !badge) return;
    let raf = 0;
    const onMove = (e) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const hit = document.elementFromPoint(e.clientX, e.clientY);
        const target = hit && !hit.closest("[data-design-overlay]") ? hit : null;
        if (!target || target === document.documentElement || target === document.body) {
          outline.style.visibility = "hidden";
          return;
        }
        const rect = target.getBoundingClientRect();
        outline.style.visibility = "visible";
        outline.style.transform = `translate(${rect.left}px, ${rect.top}px)`;
        outline.style.width = `${rect.width}px`;
        outline.style.height = `${rect.height}px`;
        badge.textContent = describeElement(target, rect);
      });
    };
    const onLeave = () => {
      outline.style.visibility = "hidden";
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    document.documentElement.addEventListener("mouseleave", onLeave);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("mousemove", onMove);
      document.documentElement.removeEventListener("mouseleave", onLeave);
    };
  }, []);
  return /* @__PURE__ */ jsx5("div", { ref: outlineRef, className: "dm-inspect-outline left-0 top-0", children: /* @__PURE__ */ jsx5("div", { ref: badgeRef, className: "dm-inspect-badge" }) });
}
var velNorm = (velocity) => Math.min(Math.max(velocity / 1500, 0), 1);
function InspectorPanel({
  dim,
  onDimChange
}) {
  const kindRef = React3.useRef(null);
  const rangeRef = React3.useRef(null);
  const velRef = React3.useRef(null);
  const velBarRef = React3.useRef(null);
  const [showGrid, setShowGrid] = React3.useState(false);
  React3.useEffect(() => {
    const idle = () => {
      if (kindRef.current) kindRef.current.textContent = "idle \u2014 drag something";
      if (rangeRef.current) rangeRef.current.textContent = "\u2014";
      if (velRef.current) velRef.current.textContent = "0 px/s";
      if (velBarRef.current) velBarRef.current.style.transform = "scaleX(0)";
    };
    idle();
    const unsub = craftBus.subscribe((e) => {
      if (e.type === "design-mode") return;
      if (e.type === "drag:end") {
        idle();
        return;
      }
      const f = e.frame;
      if (kindRef.current) kindRef.current.textContent = f.kind;
      if (rangeRef.current)
        rangeRef.current.textContent = f.endDayIndex != null ? `${formatDaySpan(f.dayIndex, f.endDayIndex)} \xB7 all day` : formatRange(f.startMin, f.endMin);
      if (velRef.current)
        velRef.current.textContent = `${Math.round(f.velocity)} px/s`;
      if (velBarRef.current)
        velBarRef.current.style.transform = `scaleX(${velNorm(f.velocity)})`;
    });
    return unsub;
  }, []);
  return /* @__PURE__ */ jsxs2(Fragment, { children: [
    showGrid ? /* @__PURE__ */ jsx5("div", { className: "dm-grid" }) : null,
    /* @__PURE__ */ jsxs2(Card, { className: "pointer-events-auto fixed right-4 bottom-4 w-64 gap-2.5 px-3.5 py-3 font-mono text-xs", children: [
      /* @__PURE__ */ jsxs2("div", { className: "flex items-center justify-between", children: [
        /* @__PURE__ */ jsx5("span", { className: "font-sans font-semibold text-[0.8125rem]", children: "Inspector" }),
        /* @__PURE__ */ jsx5("span", { className: "text-muted-foreground", children: "craft-bus" })
      ] }),
      /* @__PURE__ */ jsx5(Row, { label: "state", children: /* @__PURE__ */ jsx5("span", { ref: kindRef }) }),
      /* @__PURE__ */ jsx5(Row, { label: "time", children: /* @__PURE__ */ jsx5("span", { ref: rangeRef, className: "tabular-nums" }) }),
      /* @__PURE__ */ jsx5(Row, { label: "velocity", children: /* @__PURE__ */ jsx5("span", { ref: velRef, className: "tabular-nums" }) }),
      /* @__PURE__ */ jsx5("div", { className: "h-1 overflow-hidden rounded-full bg-muted", children: /* @__PURE__ */ jsx5(
        "div",
        {
          ref: velBarRef,
          className: "h-full w-full origin-left rounded-full bg-red-500",
          style: { transform: "scaleX(0)" }
        }
      ) }),
      /* @__PURE__ */ jsxs2("div", { className: "mt-1 flex items-center justify-between border-t pt-2.5", children: [
        /* @__PURE__ */ jsx5(Label, { className: "font-sans text-xs", htmlFor: "dm-8pt", children: "8pt grid" }),
        /* @__PURE__ */ jsx5(
          Switch,
          {
            id: "dm-8pt",
            checked: showGrid,
            onCheckedChange: (checked) => setShowGrid(checked === true)
          }
        )
      ] }),
      /* @__PURE__ */ jsxs2("div", { className: "flex items-center justify-between", children: [
        /* @__PURE__ */ jsx5(Label, { className: "font-sans text-xs", htmlFor: "dm-dim", children: "Dim page" }),
        /* @__PURE__ */ jsx5(
          Switch,
          {
            id: "dm-dim",
            checked: dim,
            onCheckedChange: (checked) => onDimChange(checked === true)
          }
        )
      ] }),
      /* @__PURE__ */ jsx5(NetworkSection, {}),
      /* @__PURE__ */ jsx5(ThemeSection, {})
    ] })
  ] });
}
var FAILURE_STEPS = [0, 0.25, 0.5];
function NetworkSection() {
  const [, force] = React3.useReducer((n) => n + 1, 0);
  const sim = getNetworkSim();
  const inFlightRef = React3.useRef(null);
  const lastRef = React3.useRef(null);
  React3.useEffect(() => {
    const wire = () => {
      const s = getNetworkSim();
      if (!s) return void 0;
      return s.subscribe(() => {
        if (inFlightRef.current)
          inFlightRef.current.textContent = String(s.getInFlight());
        if (lastRef.current) {
          const last = s.getLastResult();
          lastRef.current.textContent = last ?? "\u2014";
          lastRef.current.style.color = last === "fail" ? "var(--color-red-500)" : "";
        }
        force();
      });
    };
    let unsubStats = wire();
    const unsubReg = subscribeNetworkSim(() => {
      unsubStats?.();
      unsubStats = wire();
      force();
    });
    return () => {
      unsubReg();
      unsubStats?.();
    };
  }, []);
  if (!sim) return null;
  return /* @__PURE__ */ jsxs2("div", { className: "mt-1 flex flex-col gap-2 border-t pt-2.5", children: [
    /* @__PURE__ */ jsxs2("div", { className: "flex items-center justify-between", children: [
      /* @__PURE__ */ jsx5("span", { className: "font-sans text-xs font-semibold", children: "Network" }),
      /* @__PURE__ */ jsxs2("span", { className: "text-muted-foreground", children: [
        /* @__PURE__ */ jsx5("span", { ref: inFlightRef, children: sim.getInFlight() }),
        " in flight \xB7",
        " ",
        /* @__PURE__ */ jsx5("span", { ref: lastRef, children: sim.getLastResult() ?? "\u2014" })
      ] })
    ] }),
    /* @__PURE__ */ jsxs2("div", { className: "flex items-center gap-2", children: [
      /* @__PURE__ */ jsx5("span", { className: "w-14 shrink-0 font-sans text-[11px] text-muted-foreground", children: "latency" }),
      /* @__PURE__ */ jsx5(
        Slider,
        {
          min: 0,
          max: 2e3,
          step: 50,
          value: sim.getLatency(),
          onValueChange: (v) => sim.setLatency(Array.isArray(v) ? v[0] : v),
          "aria-label": "Simulated latency"
        }
      ),
      /* @__PURE__ */ jsxs2("span", { className: "w-12 shrink-0 text-right tabular-nums", children: [
        sim.getLatency(),
        "ms"
      ] })
    ] }),
    /* @__PURE__ */ jsxs2("div", { className: "flex items-center gap-2", children: [
      /* @__PURE__ */ jsx5("span", { className: "w-14 shrink-0 font-sans text-[11px] text-muted-foreground", children: "failure" }),
      /* @__PURE__ */ jsx5("div", { className: "flex items-center gap-1", children: FAILURE_STEPS.map((rate) => /* @__PURE__ */ jsxs2(
        "button",
        {
          type: "button",
          "data-active": sim.getFailureRate() === rate || void 0,
          onClick: () => sim.setFailureRate(rate),
          className: cn(
            "rounded px-1.5 py-0.5 text-[11px] tabular-nums text-muted-foreground",
            "hover:bg-accent data-active:bg-accent data-active:text-foreground"
          ),
          children: [
            rate * 100,
            "%"
          ]
        },
        rate
      )) })
    ] })
  ] });
}
var SCHEMES = [
  { key: "light", label: "Light" },
  { key: "dark", label: "Dark" },
  { key: "system", label: "Auto" }
];
function ThemeSection() {
  const [active, setActive] = React3.useState("coss");
  const [scheme, setSchemeState] = React3.useState("system");
  React3.useEffect(() => {
    setActive(getTheme());
    setSchemeState(getScheme());
  }, []);
  return /* @__PURE__ */ jsxs2("div", { className: "mt-1 border-t pt-2.5", children: [
    /* @__PURE__ */ jsxs2("div", { className: "flex items-center justify-between gap-2", children: [
      /* @__PURE__ */ jsx5("span", { className: "font-sans text-xs text-muted-foreground", children: "Appearance" }),
      /* @__PURE__ */ jsx5(
        "div",
        {
          role: "radiogroup",
          "aria-label": "Colour scheme",
          className: "flex items-center rounded-md border p-0.5",
          children: SCHEMES.map((s) => /* @__PURE__ */ jsx5(
            "button",
            {
              type: "button",
              role: "radio",
              "aria-checked": scheme === s.key,
              onClick: () => {
                setScheme(s.key);
                setSchemeState(s.key);
              },
              className: cn(
                "cursor-pointer rounded-[5px] px-1.5 py-0.5 font-sans text-[11px] text-muted-foreground transition-colors",
                scheme === s.key && "bg-accent text-foreground"
              ),
              children: s.label
            },
            s.key
          ))
        }
      )
    ] }),
    /* @__PURE__ */ jsx5("span", { className: "mt-2.5 block font-sans text-xs text-muted-foreground", children: "Theme" }),
    /* @__PURE__ */ jsx5(
      ThemeRow,
      {
        label: "coss",
        themes: THEMES.filter((t) => t.family === "coss"),
        active,
        onPick: setActive
      }
    ),
    /* @__PURE__ */ jsx5(
      ThemeRow,
      {
        label: "editor",
        themes: THEMES.filter((t) => t.family === "editor"),
        active,
        onPick: setActive
      }
    )
  ] });
}
function ThemeRow({
  label,
  themes,
  active,
  onPick
}) {
  return /* @__PURE__ */ jsxs2("div", { className: "mt-2", children: [
    /* @__PURE__ */ jsx5("span", { className: "font-sans text-[10px] uppercase tracking-wide text-muted-foreground/70", children: label }),
    /* @__PURE__ */ jsx5("div", { className: "mt-1.5 flex flex-wrap gap-1.5", children: themes.map((t) => /* @__PURE__ */ jsxs2(Tooltip, { children: [
      /* @__PURE__ */ jsx5(
        TooltipTrigger,
        {
          render: /* @__PURE__ */ jsxs2(
            "button",
            {
              type: "button",
              "aria-label": `${t.name} theme`,
              "aria-pressed": active === t.id,
              onClick: () => {
                setTheme(t.id);
                onPick(t.id);
              },
              className: cn(
                "relative size-6 shrink-0 cursor-pointer overflow-hidden rounded-full border border-border transition-transform hover:scale-110",
                active === t.id && "ring-2 ring-ring ring-offset-2 ring-offset-popover"
              ),
              style: { background: t.swatch[0] },
              children: [
                /* @__PURE__ */ jsx5(
                  "span",
                  {
                    className: "absolute inset-y-0 right-0 w-1/2",
                    style: { background: t.swatch[1] }
                  }
                ),
                /* @__PURE__ */ jsx5(
                  "span",
                  {
                    className: "absolute bottom-0 right-0 h-1/2 w-1/4",
                    style: { background: t.swatch[2] }
                  }
                )
              ]
            }
          )
        }
      ),
      /* @__PURE__ */ jsx5(TooltipPopup, { children: t.credit ?? t.name })
    ] }, t.id)) })
  ] });
}
function Row({
  label,
  children,
  className
}) {
  return /* @__PURE__ */ jsxs2("div", { className: cn("flex items-baseline justify-between gap-2", className), children: [
    /* @__PURE__ */ jsx5("span", { className: "text-muted-foreground", children: label }),
    /* @__PURE__ */ jsx5("span", { className: "text-right", children })
  ] });
}
function DesignModeOverlay() {
  const { enabled } = useDesignMode();
  const [dim, setDim] = React3.useState(false);
  if (!enabled) return null;
  return (
    // NOT aria-hidden: this subtree holds real controls (switches, sliders,
    // theme buttons). Hiding it while leaving it focusable is a WCAG 4.1.2
    // failure — the decorative children below opt out individually instead.
    /* @__PURE__ */ jsxs2("div", { "data-design-overlay": true, className: "pointer-events-none fixed inset-0 z-50", children: [
      dim ? /* @__PURE__ */ jsx5("div", { className: "dm-backdrop", "aria-hidden": true }) : null,
      /* @__PURE__ */ jsx5(HoverInspect, {}),
      /* @__PURE__ */ jsx5(Pins, {}),
      /* @__PURE__ */ jsx5(InspectorPanel, { dim, onDimChange: setDim })
    ] })
  );
}

// src/ui/kbd.tsx
import { jsx as jsx6 } from "react/jsx-runtime";
function Kbd({
  className,
  ...props
}) {
  return /* @__PURE__ */ jsx6(
    "kbd",
    {
      className: cn(
        "pointer-events-none inline-flex h-5 min-w-5 select-none items-center justify-center gap-1 rounded-[.25rem] bg-muted px-1 font-medium font-sans text-muted-foreground text-xs [&_svg:not([class*='size-'])]:size-3",
        className
      ),
      "data-slot": "kbd",
      ...props
    }
  );
}
function KbdGroup({
  className,
  ...props
}) {
  return /* @__PURE__ */ jsx6(
    "kbd",
    {
      className: cn("inline-flex items-center gap-1", className),
      "data-slot": "kbd-group",
      ...props
    }
  );
}

// src/design-mode/design-mode-hint.tsx
import { jsx as jsx7, jsxs as jsxs3 } from "react/jsx-runtime";
function DesignModeHint() {
  const { enabled, toggle } = useDesignMode();
  return /* @__PURE__ */ jsxs3(
    "button",
    {
      type: "button",
      onClick: toggle,
      className: "fixed bottom-4 left-4 z-50 inline-flex items-center gap-1.5 rounded-full border bg-background/80 py-1.5 pr-3 pl-2 text-muted-foreground text-xs shadow-xs backdrop-blur transition-colors hover:text-foreground",
      "aria-pressed": enabled,
      children: [
        /* @__PURE__ */ jsxs3(KbdGroup, { children: [
          /* @__PURE__ */ jsx7(Kbd, { children: "\u2325" }),
          /* @__PURE__ */ jsx7(Kbd, { children: "D" })
        ] }),
        "design mode",
        enabled ? /* @__PURE__ */ jsx7("span", { className: "size-1.5 rounded-full bg-red-500", "aria-hidden": true }) : null
      ]
    }
  );
}

// src/design-mode/kloq-design-mode.tsx
import { jsx as jsx8, jsxs as jsxs4 } from "react/jsx-runtime";
function KloqDesignMode({
  children,
  hint = true
}) {
  return /* @__PURE__ */ jsxs4(DesignModeProvider, { children: [
    children,
    /* @__PURE__ */ jsx8(DesignModeOverlay, {}),
    hint ? /* @__PURE__ */ jsx8(DesignModeHint, {}) : null
  ] });
}

export {
  cn,
  Tooltip,
  TooltipTrigger,
  TooltipPopup,
  craftBus,
  isTypingEvent,
  watchKeyboardScope,
  useDesignMode,
  DesignModeProvider,
  Card,
  registerNetworkSim,
  getNetworkSim,
  subscribeNetworkSim,
  isBusy,
  formatDaySpan,
  MIN_N_DAY_VIEW,
  MAX_N_DAY_VIEW,
  MONTH_WEEKS,
  MONTH_DAYS,
  AGENDA_DAYS,
  viewKind,
  isTimeGridView,
  startOfWeek,
  resolveView,
  isDateOnly,
  parseInstant,
  toDateOnlyString,
  startOfLocalDay,
  addDays,
  minutesOfDate,
  daysBetween,
  wallMinutesBetween,
  instantAt,
  formatInstant,
  instantPlus,
  dateOnlyAt,
  dateOnlyAfter,
  HOUR_HEIGHT,
  DAY_END_HOUR,
  SNAP_MIN,
  SNAP_FINE_MIN,
  MIN_EVENT_MIN,
  DRAG_THRESHOLD_PX,
  minutesToPx,
  pxToMinutes,
  snapMinutes,
  clampMinutes,
  formatMinutes,
  formatRange,
  PINS,
  PIN_ORDER,
  DesignModeOverlay,
  Kbd,
  DesignModeHint,
  KloqDesignMode
};
//# sourceMappingURL=chunk-TXSDRXWE.js.map