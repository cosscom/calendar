/**
 * Overlap layout — the geometry half of rendering a day column.
 *
 * Extracted verbatim from `calendar/week-grid.tsx` so it can be reasoned
 * about (and tested) without rendering a React tree. Pure: no DOM, no React,
 * no mutation of the input array.
 *
 * The algorithm is two passes:
 *
 *  1. **Cluster** — sort by start (ties: longer event first), then sweep,
 *     breaking a cluster whenever an event starts at or after the running
 *     max end of the cluster so far. Because the sweep is start-ordered, this
 *     is an exact connected-components decomposition of the interval overlap
 *     graph: a chain A–B–C where A and C are disjoint still lands in one
 *     cluster. Intervals are half-open — `end === start` does *not* overlap.
 *
 *  2. **Assign columns** — greedy first-fit within each cluster: reuse the
 *     first column whose last event has already ended, else open a new one.
 *     Every event in the cluster is then reported with `cols` = the total
 *     column count of the cluster, so all blocks in a cluster share a width.
 *
 * Step 2 is an *approximation*, not an optimal interval-graph colouring of
 * widths: `cols` is the cluster-wide column count rather than the local max
 * clique, so an event can render narrower than it strictly needs to (see the
 * "cluster-wide width" tests). Column assignment itself is sound — two events
 * in the same column never overlap.
 */

/**
 * Split a week's placements into one bucket per visible column.
 *
 * `week-grid` needs each column's events three times over — to lay out the
 * overlap, to count for the column's accessible name, and to render — and used
 * to recompute `events.filter(e => e.dayIndex === day)` for each, which is
 * `2 × dayCount` full passes over every placed event (fifteen, for a week).
 * One pass, `dayCount` arrays, same order.
 *
 * Out-of-range `dayIndex` values are dropped rather than clamped: a placement
 * outside the view is not in any column, and clamping would pile a week's
 * worth of off-screen events onto column 0.
 */
export function bucketByDay<T extends { dayIndex: number }>(
  events: readonly T[],
  dayCount: number,
): T[][] {
  const buckets: T[][] = Array.from({ length: Math.max(0, dayCount) }, () => []);
  for (const e of events) {
    const bucket = buckets[e.dayIndex];
    if (bucket) bucket.push(e);
  }
  return buckets;
}

/** Placement of one event inside its overlap cluster. */
export interface OverlapLayout {
  /** column within an overlap cluster */
  col: number;
  /** total columns in that cluster — all members share this */
  cols: number;
}

/** The only fields the layout cares about. */
export interface OverlapInput {
  id: string;
  /** minutes from midnight */
  startMin: number;
  endMin: number;
}

/**
 * Cluster events that overlap in time, then greedily assign columns within
 * each cluster. Returns a layout per event id.
 */
export function layoutDay(
  dayEvents: readonly OverlapInput[],
): Map<string, OverlapLayout> {
  const out = new Map<string, OverlapLayout>();
  const sorted = [...dayEvents].sort(
    (a, b) => a.startMin - b.startMin || b.endMin - a.endMin,
  );
  let cluster: OverlapInput[] = [];
  let clusterEnd = -1;

  const flush = () => {
    if (!cluster.length) return;
    const colEnds: number[] = [];
    const cols = new Map<string, number>();
    for (const e of cluster) {
      let col = colEnds.findIndex((end) => end <= e.startMin);
      if (col === -1) {
        col = colEnds.length;
        colEnds.push(e.endMin);
      } else {
        colEnds[col] = e.endMin;
      }
      cols.set(e.id, col);
    }
    for (const e of cluster) {
      out.set(e.id, { col: cols.get(e.id)!, cols: colEnds.length });
    }
    cluster = [];
    clusterEnd = -1;
  };

  for (const e of sorted) {
    if (cluster.length && e.startMin >= clusterEnd) flush();
    cluster.push(e);
    clusterEnd = Math.max(clusterEnd, e.endMin);
  }
  flush();
  return out;
}
