"use client";

import { useSyncExternalStore } from "react";

/**
 * `false` during SSR and on the very first client render, `true` after.
 *
 * Why this exists: the calendar's geometry is derived from *today*. The seeds
 * are built from `new Date()` at module load, `resolveView` reads `new Date()`
 * for `todayIndex` and for its default anchor, and a persistence adapter reads
 * `localStorage` — none of which the server can agree with the browser about.
 * A server rendering in UTC at 23:40 and a browser in UTC+2 are on different
 * days, so they lay events out in different columns.
 *
 * React does not treat that as cosmetic: a mismatch on hydration makes it
 * discard the server tree and re-render from scratch, which reads as the
 * calendar flashing and then going blank.
 *
 * So the event layer waits one render. The existing entrance stagger covers
 * the gap, and the chrome, gutter and hour rules — none of which depend on
 * today — still render on the server, so the page is never structurally empty.
 *
 * `useSyncExternalStore` rather than `useState` + `useEffect`: it is the
 * supported way to return a different value on the server, costs no extra
 * render after hydration, and never subscribes to anything.
 */

const subscribe = () => () => {};
const getSnapshot = () => true;
const getServerSnapshot = () => false;

export function useIsClient(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
