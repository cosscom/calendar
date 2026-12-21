/** inline-direction — which way a grid lays its days out, and ← and → as they read along it. */

/** Whether `el` lays out right to left, from its computed `direction`. */
export const isRtl = (el: Element): boolean => getComputedStyle(el).direction === "rtl";

/** The arrow key as it reads in the inline direction: right to left, ← steps to the next day. */
export function logicalArrow(key: string, rtl: boolean): string {
  if (!rtl) return key;
  if (key === "ArrowLeft") return "ArrowRight";
  if (key === "ArrowRight") return "ArrowLeft";
  return key;
}
