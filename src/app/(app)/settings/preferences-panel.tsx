"use client";

/**
 * The Preferences pane — how the grid is shaped, and the keyboard.
 *
 * Week shape and the keymap are account preferences (they follow you across
 * devices), so both persist through server actions with the same optimistic
 * contract every other preference here uses: apply now, save behind the
 * paint, roll back with a toast on failure.
 *
 * The keybind editor edits OVERRIDES, not the whole table: an action set
 * back to its default key drops out of the stored keymap entirely, so the
 * database only ever holds what the user actually changed. Resolution —
 * defaults, steals, conflicts — is `resolveKeymap` from the kloq package,
 * the SAME function the keyboard layer dispatches through, which is what
 * keeps this editor incapable of showing a binding the calendar won't honor.
 */

import { useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";

import {
  KEY_ACTIONS,
  bindingFromEvent,
  displayKey,
  isBindableKey,
  resolveKeymap,
  type KeyActionId,
  type Keymap,
} from "kloq";

import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";

import {
  setKeymapAction,
  setViewPreferencesAction,
  type ViewPreferencesDTO,
} from "../calendar/actions";

export interface PreferencesPanelProps {
  value: {
    weekStartsOn: number | null;
    showWeekends: boolean | null;
    showDeclinedEvents: boolean | null;
    /** stored keymap overrides — action id → key, null = unbound */
    keymap: Record<string, string | null>;
  };
  onError: (title: string, description?: string) => void;
}

/** Why a refused key was refused, in the row's own words. */
function reservedReason(key: string): string {
  if (key.startsWith("Arrow")) return "Arrows are fixed";
  return "Reserved";
}

const WEEK_START_ITEMS = [
  { value: "1", label: "Monday" },
  { value: "0", label: "Sunday" },
  { value: "6", label: "Saturday" },
] as const;

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-sm font-medium text-foreground">{title}</h2>
        {description ? (
          <p className="text-xs text-muted-foreground">{description}</p>
        ) : null}
      </div>
      <div className="rounded-xl border bg-card">{children}</div>
    </section>
  );
}

export function PreferencesPanel({ value, onError }: PreferencesPanelProps) {
  /* ── week shape ──────────────────────────────────────────────────── */

  const [view, setView] = useState({
    weekStartsOn: value.weekStartsOn ?? 1,
    showWeekends: value.showWeekends ?? true,
    showDeclinedEvents: value.showDeclinedEvents ?? true,
  });

  const patchView = (patch: ViewPreferencesDTO) => {
    const prev = view;
    setView((v) => ({ ...v, ...(patch as Partial<typeof view>) }));
    void setViewPreferencesAction(patch).then((result) => {
      if (!result.ok) {
        setView(prev);
        onError("Couldn't save", result.error.message);
      }
    });
  };

  /* ── keymap ──────────────────────────────────────────────────────── */

  /* Seeded THROUGH the bindable filter: a stored override the rules no
     longer allow (e.g. a digit bound before digits became palette-only)
     must not show a "reset" link for a binding that doesn't fire — and
     must drop out of the next save rather than being faithfully re-stored. */
  const [overrides, setOverrides] = useState<Keymap>(() =>
    Object.fromEntries(
      Object.entries(value.keymap).filter(
        ([, key]) => key === null || isBindableKey(key),
      ),
    ),
  );
  /** the action currently listening for its next key, if any */
  const [recording, setRecording] = useState<KeyActionId | null>(null);
  /** a reserved/chorded key was pressed while recording — say so, don't just
      keep silently asking */
  const [refused, setRefused] = useState<string | null>(null);
  const resolved = resolveKeymap(overrides);

  const saveOverrides = (next: Keymap) => {
    const prev = overrides;
    setOverrides(next);
    void setKeymapAction(next as Record<string, string | null>).then(
      (result) => {
        if (!result.ok) {
          setOverrides(prev);
          onError("Couldn't save shortcut", result.error.message);
        }
      },
    );
  };

  const setBinding = (id: KeyActionId, key: string | null) => {
    const spec = KEY_ACTIONS.find((a) => a.id === id);
    const next: Keymap = { ...overrides };
    // back at the default = not an override; the row heals to "(default)"
    if (spec && key === spec.defaultKey) delete next[id];
    else next[id] = key;
    saveOverrides(next);
  };

  /* Recording: the next keydown anywhere is the answer. Escape cancels,
     ⌫ unbinds, anything unusable (chords, reserved keys) is refused in
     place — `bindingFromEvent` is the same gate the runtime matcher uses. */
  useEffect(() => {
    if (!recording) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        setRecording(null);
        setRefused(null);
        return;
      }
      if (e.key === "Backspace" || e.key === "Delete") {
        setBinding(recording, null);
        setRecording(null);
        return;
      }
      const binding = bindingFromEvent(e);
      if (binding) {
        setBinding(recording, binding);
        setRecording(null);
        setRefused(null);
        return;
      }
      // an unusable key keeps recording, but SAYS why it was refused
      setRefused(
        e.metaKey || e.ctrlKey || e.altKey
          ? "Single keys only"
          : reservedReason(e.key),
      );
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () =>
      window.removeEventListener("keydown", onKey, { capture: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setBinding reads live state via closure re-created per recording change
  }, [recording, overrides]);

  const hasOverrides = Object.keys(overrides).length > 0;

  return (
    <div className="flex flex-col gap-8">
      <Section
        title="Calendar"
        description="How the week is drawn. Time zones live on the calendar itself — press the zone label in the grid's corner."
      >
        <div className="flex flex-col">
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <p className="text-sm">Start the week on</p>
            <Select
              items={WEEK_START_ITEMS}
              value={String(view.weekStartsOn)}
              onValueChange={(v) => patchView({ weekStartsOn: Number(v) })}
            >
              <SelectTrigger
                className="w-32 shrink-0"
                aria-label="Start the week on"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {WEEK_START_ITEMS.map((it) => (
                  <SelectItem key={it.value} value={it.value}>
                    {it.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </div>
          <Separator />
          <Label className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3">
            <span className="flex flex-col gap-0.5">
              <span className="text-sm">Show weekends</span>
              <span className="text-xs text-muted-foreground">
                Off draws a 5-day week.
              </span>
            </span>
            <Switch
              checked={view.showWeekends}
              onCheckedChange={(on) => patchView({ showWeekends: on === true })}
            />
          </Label>
          <Separator />
          <Label className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3">
            <span className="flex flex-col gap-0.5">
              <span className="text-sm">Show declined events</span>
              <span className="text-xs text-muted-foreground">
                Events you&rsquo;ve declined stay searchable either way.
              </span>
            </span>
            <Switch
              checked={view.showDeclinedEvents}
              onCheckedChange={(on) =>
                patchView({ showDeclinedEvents: on === true })
              }
            />
          </Label>
        </div>
      </Section>

      <Section
        title="Keyboard shortcuts"
        description="Click a shortcut, then press its new key. ⌫ unbinds it, esc cancels. Arrows and ⌘-combos are fixed."
      >
        <div className="flex flex-col">
          {KEY_ACTIONS.map((action, i) => {
            const binding = resolved.byAction[action.id];
            const isDefault = overrides[action.id] === undefined;
            const isRecording = recording === action.id;
            return (
              <div key={action.id}>
                {i > 0 ? <Separator /> : null}
                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <span className="flex min-w-0 items-baseline gap-2">
                    <span className="truncate text-sm">{action.label}</span>
                    {!isDefault ? (
                      <button
                        type="button"
                        className="text-[11px] text-muted-foreground underline-offset-2 hover:underline"
                        onClick={() => {
                          const next = { ...overrides };
                          delete next[action.id];
                          saveOverrides(next);
                        }}
                      >
                        reset
                      </button>
                    ) : null}
                  </span>
                  <Button
                    variant={isRecording ? "default" : "outline"}
                    size="sm"
                    className="min-w-24 justify-center"
                    aria-label={`Change shortcut for “${action.label}”`}
                    onClick={() => {
                      setRecording(isRecording ? null : action.id);
                      setRefused(null);
                    }}
                  >
                    {isRecording ? (
                      refused ? (
                        `${refused} — try another`
                      ) : (
                        "Press a key…"
                      )
                    ) : binding ? (
                      <Kbd>{displayKey(binding)}</Kbd>
                    ) : (
                      <span className="text-muted-foreground">Not set</span>
                    )}
                  </Button>
                </div>
              </div>
            );
          })}
          {hasOverrides ? (
            <>
              <Separator />
              <div className="flex justify-end px-4 py-2.5">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => saveOverrides({})}
                >
                  <RotateCcw />
                  Reset all to defaults
                </Button>
              </div>
            </>
          ) : null}
        </div>
      </Section>
    </div>
  );
}
