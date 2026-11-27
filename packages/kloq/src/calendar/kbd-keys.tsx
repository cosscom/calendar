import { useSyncExternalStore } from "react";
import { Kbd, KbdGroup } from "../ui/kbd";
import type { KloqMessageKey } from "../lib/i18n";
import { cn } from "../lib/utils";
import { useKloqSettings } from "./settings-context";

// gestures and joiners are words, not keys
const WORDS = new Set(["drag", "click", "dbl-click", "arrows", "–", "/", "or"]);
// the entries that are English words, by the key each is printed from
const NAMED: Partial<Record<string, Extract<KloqMessageKey, `shortcuts_word_${string}`>>> = {
  drag: "shortcuts_word_drag",
  click: "shortcuts_word_click",
  "dbl-click": "shortcuts_word_double_click",
  arrows: "shortcuts_word_arrows",
  edges: "shortcuts_word_edges",
  or: "shortcuts_word_or",
};
const OFF_APPLE: Record<string, string> = { "⌘": "Ctrl", "⌥": "Alt" };

const subscribe = () => () => {};
const isApple = () => /Mac|iPhone|iPad|iPod/.test(navigator.platform);

/**
 * One chip per key, modifiers first in ⌃ ⌥ ⇧ ⌘ order; gestures read as plain text.
 * ⌘ and ⌥ become Ctrl and Alt off Apple platforms, resolved after mount so hydration matches.
 */
export function KbdKeys({
  keys,
  className,
}: {
  keys: readonly string[];
  className?: string;
}) {
  const g = useKloqSettings();
  const apple = useSyncExternalStore(subscribe, isApple, () => true);
  return (
    <KbdGroup className={cn("shrink-0", className)}>
      {keys.map((k, i) => {
        const named = NAMED[k];
        const text = named ? g.t(named) : k;
        return WORDS.has(k) ? (
          <span key={i} data-slot="kbd-word" className="font-sans text-muted-foreground text-xs">
            {text}
          </span>
        ) : (
          <Kbd key={i}>{apple ? text : (OFF_APPLE[k] ?? text)}</Kbd>
        );
      })}
    </KbdGroup>
  );
}
