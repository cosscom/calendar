/** Moves focus to a result that replaced the control which produced it, clear of the sticky header (pair with `scroll-mt-20`). */
export function focusResult(el: HTMLElement | null) {
  if (!el) return;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: "nearest" });
}
