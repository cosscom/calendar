/** DOM snapshots and the FLIP morph / range slide the calendar plays between renders. */
import { SPRING, ms, prefersReducedMotion } from "../lib/springs";
import { masterIdOf } from "../lib/recurrence";
import type { StepDirection } from "../lib/navigation";

export interface Snapshot {
  rects: Map<string, DOMRect>;
  headerRects: DOMRect[];
  /** a commit morph: the blocks around a landed drop make room on a spring */
  commit?: boolean;
  /** master id of the event that landed — it animates itself; only its neighbours morph */
  except?: string;
  at: number;
}

// a commit snapshot older than this (scope dialog left open) would glide from stale rects
const SNAPSHOT_TTL_MS = 1500;
const COMMIT_SPRING_MS = 260;

export function captureSnapshot(
  root: HTMLElement | null,
  commit = false,
  except?: string,
): Snapshot {
  const rects = new Map<string, DOMRect>();
  root
    ?.querySelectorAll<HTMLElement>("[data-cal-event]:not([data-cal-lifted])")
    .forEach((el) =>
      rects.set(el.dataset.calEvent!, el.getBoundingClientRect()),
    );
  const headerRects: DOMRect[] = [];
  root
    ?.querySelectorAll<HTMLElement>("[data-cal-day-header]")
    .forEach((el) => headerRects.push(el.getBoundingClientRect()));
  return { rects, headerRects, commit, except, at: performance.now() };
}

export function playViewMorph(root: HTMLElement | null, before: Snapshot) {
  if (!root || prefersReducedMotion()) return;
  if (before.commit && performance.now() - before.at > SNAPSHOT_TTL_MS) return;
  const EASE = before.commit ? SPRING : "cubic-bezier(0.2, 0.8, 0.2, 1)";
  const MS = ms(before.commit ? COMMIT_SPRING_MS : 220);
  root.querySelectorAll<HTMLElement>("[data-cal-event]").forEach((el) => {
    // after a commit the landed block has already been animated into place
    if (
      before.commit &&
      (masterIdOf(el.dataset.calEvent!) === before.except ||
        el.hasAttribute("data-dragging") ||
        el.hasAttribute("data-resizing") ||
        el.getAnimations().some((a) => a.playState === "running"))
    )
      return;
    const old = before.rects.get(el.dataset.calEvent!);
    const now = el.getBoundingClientRect();
    if (!old) {
      if (before.commit) return;
      el.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: ms(200),
        easing: "ease-out",
      });
      return;
    }
    const dx = old.left - now.left;
    const dy = old.top - now.top;
    const sw = now.width > 0 ? old.width / now.width : 1;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sw - 1) < 0.01) return;
    el.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scaleX(${sw})`, transformOrigin: "left top" },
        { transform: "none", transformOrigin: "left top" },
      ],
      { duration: MS, easing: EASE },
    );
  });
}

// Range step: a slide, not the view morph — a step swaps the whole event set, so blocks don't correspond.
export function playRangeSlide(surface: HTMLElement | null, dir: StepDirection) {
  if (!surface || prefersReducedMotion()) return;
  surface.animate(
    [
      { transform: `translateX(${dir * 12}px)`, opacity: 0.4 },
      { transform: "none", opacity: 1 },
    ],
    { duration: ms(220), easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
  );
}

/** Where a demoted all-day event lands, clamped into the drawn day window. */
