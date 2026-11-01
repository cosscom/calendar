/**
 * Shrinks every pager to its live page until the returned function runs. Call it just before
 * `startViewTransition`: WebKit's capture of an element ignores clips and takes all of a scroller's
 * content, 1.2 GB for this strip in a 1512×949 window, whatever the element's own size.
 */
export function compactPagers(): () => void {
  const rows = Array.from(document.querySelectorAll<HTMLElement>("[data-pager-row]"));
  for (const row of rows) row.dataset.pagerCompact = "";
  return () => {
    for (const row of rows) delete row.dataset.pagerCompact;
  };
}
