/**
 * craft-bus — the live wire between the drag engine and everything that
 * watches it (shader layer, design-mode inspector).
 *
 * The drag engine publishes at rAF cadence with zero React involvement;
 * subscribers read imperatively. React components that need these values
 * subscribe in an effect and write to refs / DOM directly — never setState
 * per frame.
 */

export type DragKind = "create" | "move" | "resize-start" | "resize-end";

export interface DragFrame {
  kind: DragKind;
  /** event id being manipulated ("draft" while creating) */
  id: string;
  /** pointer velocity in px/s, smoothed (EMA) */
  velocity: number;
  /** current block rect in calendar-content coordinates (px) */
  rect: { x: number; y: number; width: number; height: number };
  /** snapped start/end minutes from midnight */
  startMin: number;
  endMin: number;
  /** day index within the visible range (0 = first column) */
  dayIndex: number;
  /** inclusive last day — present on all-day lane drags (rect is in lane coords) */
  endDayIndex?: number;
  /** raw pointer position in viewport coords */
  pointer: { x: number; y: number };
}

export type CraftEvent =
  | { type: "drag:start"; frame: DragFrame }
  | { type: "drag:frame"; frame: DragFrame }
  | { type: "drag:end"; frame: DragFrame; cancelled: boolean }
  | { type: "design-mode"; enabled: boolean };

type Listener = (e: CraftEvent) => void;

const listeners = new Set<Listener>();

let lastFrame: DragFrame | null = null;
let designMode = false;

export const craftBus = {
  emit(e: CraftEvent) {
    if (e.type === "drag:frame" || e.type === "drag:start") lastFrame = e.frame;
    if (e.type === "drag:end") lastFrame = null;
    if (e.type === "design-mode") designMode = e.enabled;
    for (const l of listeners) l(e);
  },
  subscribe(l: Listener): () => void {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  /** last published drag frame, or null when idle */
  get frame() {
    return lastFrame;
  },
  get designMode() {
    return designMode;
  },
};
