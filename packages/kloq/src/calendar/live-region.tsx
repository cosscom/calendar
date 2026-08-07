"use client";

/**
 * live-region — the two nodes the calendar speaks through, and the `announce()`
 * every commit path funnels into.
 *
 * There were none. A drag committed, an event was deleted, the view switched,
 * an optimistic commit failed and shook a block — all of it silent. This is
 * the fix, and it is deliberately ONE seam: two regions, one function, wired
 * once in `calendar-app`. Scattering `aria-live` nodes through the tree is how
 * you end up with four of them talking over each other.
 *
 * ## Why the text is written imperatively
 *
 * The obvious shape is `useState` + render. It's wrong here for two reasons:
 *
 *  - **Cost.** Announcements ride the commit path, and a commit path that also
 *    re-renders the whole calendar to update a hidden `<div>` is a re-render
 *    that buys nothing. `textContent` on a ref costs a property write.
 *  - **Repeats.** Nudging an event twice produces the same sentence twice, and
 *    a live region whose text does not *change* announces nothing the second
 *    time. Clearing the node and writing on the next frame forces the change.
 *
 * ## polite vs assertive
 *
 * Everything is polite — a calendar interrupting whatever you were reading to
 * say "moved to Tuesday" would be worse than saying nothing. The single
 * exception is a failed optimistic commit: the visual signal for that is a
 * shake, `prefers-reduced-motion` removes the shake, and the change has
 * already been rolled back under the user. That one interrupts.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  type RefObject,
} from "react";

export type Politeness = "polite" | "assertive";

/** Say something. Empty strings are ignored, so a builder may return "". */
export type Announce = (message: string, politeness?: Politeness) => void;

const noop: Announce = () => {};

const AnnounceContext = createContext<Announce>(noop);

export const AnnounceProvider = AnnounceContext.Provider;

/**
 * The calendar's announcer.
 *
 * Returns `noop` outside a provider — a slot override rendered standalone, or
 * a test mounting one panel, should not throw for want of a live region.
 */
export function useAnnounce(): Announce {
  return useContext(AnnounceContext);
}

export interface Announcer {
  announce: Announce;
  politeRef: RefObject<HTMLDivElement | null>;
  assertiveRef: RefObject<HTMLDivElement | null>;
}

export function useAnnouncer(): Announcer {
  const politeRef = useRef<HTMLDivElement | null>(null);
  const assertiveRef = useRef<HTMLDivElement | null>(null);
  const frame = useRef(0);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const announce = useCallback<Announce>((message, politeness = "polite") => {
    const text = message.trim();
    if (!text) return;
    const node =
      politeness === "assertive" ? assertiveRef.current : politeRef.current;
    if (!node) return;
    /* Clear, then write on the next frame. Assistive technology announces a
       live region when its CONTENT CHANGES; writing the same string twice is
       not a change, and two identical nudges would be announced once. */
    node.textContent = "";
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      node.textContent = text;
    });
  }, []);

  return { announce, politeRef, assertiveRef };
}

/**
 * Visually hidden without being hidden from assistive tech: `display: none`
 * and `visibility: hidden` both remove a live region from the accessibility
 * tree, and `hidden` does the same. This is the clip-rect idiom, written
 * inline so it survives a host that never loads the stylesheet.
 */
const SR_ONLY = {
  position: "absolute",
  width: "1px",
  height: "1px",
  margin: "-1px",
  padding: 0,
  border: 0,
  overflow: "hidden",
  clip: "rect(0 0 0 0)",
  clipPath: "inset(50%)",
  whiteSpace: "nowrap",
} as const;

/**
 * The regions themselves. Rendered once, inside the calendar root, and never
 * unmounted — a live region created at the same moment its text arrives is a
 * live region most screen readers do not announce.
 */
export function LiveRegions({ politeRef, assertiveRef }: Omit<Announcer, "announce">) {
  return (
    <>
      <div
        ref={politeRef}
        data-kloq-live="polite"
        role="status"
        aria-live="polite"
        aria-atomic="true"
        style={SR_ONLY}
      />
      <div
        ref={assertiveRef}
        data-kloq-live="assertive"
        role="alert"
        aria-live="assertive"
        aria-atomic="true"
        style={SR_ONLY}
      />
    </>
  );
}
