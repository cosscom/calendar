/** logical-arrow — ← and → as they read along the inline axis, for the grids that lay days out in a row. */

/** The arrow key as it reads in the inline direction: right to left, ← steps to the next day. */
export function logicalArrow(key: string, rtl: boolean): string {
  if (!rtl) return key;
  if (key === "ArrowLeft") return "ArrowRight";
  if (key === "ArrowRight") return "ArrowLeft";
  return key;
}
