/**
 * drag-physics — the "picked up" feel of a block mid-move, as a value.
 *
 * A grabbed block lifts (scales up a touch), swells with speed, and tilts
 * into the direction it is being flung — then wobbles back to rest when the
 * pointer stops. Two damped springs, stepped once per rAF from the engine's
 * pointer velocity; the engine composes the result after its `translate()`.
 *
 * Pure so the tuning is testable: no DOM, no clock — the caller passes `dt`.
 */

export interface JiggleState {
  scale: number;
  rotate: number;
  /** spring velocities (units/s) */
  scaleV: number;
  rotateV: number;
}

export interface JiggleInput {
  /** smoothed pointer velocity, px/s */
  vx: number;
  vy: number;
  /** seconds since the previous step */
  dt: number;
  /** false for wide chips, which only lift — a rotated banner reads wrong */
  tilt?: boolean;
}

/** scale at rest while held — the lift */
export const LIFT_SCALE = 1.03;
/** extra scale added at `SPEED_REF` px/s and above */
const SPEED_SCALE = 0.03;
/** degrees of tilt at `SPEED_REF` px/s horizontal — sign follows direction */
const TILT_DEG = 6;
const SPEED_REF = 1400;
const MAX_TILT_DEG = 8;

/* rotate is underdamped (ζ≈0.45) so a stop overshoots and wobbles; scale is
   closer to critical so the lift never visibly pulses */
const ROTATE_K = 320;
const ROTATE_C = 16;
const SCALE_K = 380;
const SCALE_C = 30;

const MIN_DT = 1 / 240;
const MAX_DT = 1 / 30;

export const createJiggle = (): JiggleState => ({
  scale: 1,
  rotate: 0,
  scaleV: 0,
  rotateV: 0,
});

const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v));

/** Where the springs are pulling toward for a given pointer velocity. */
export function jiggleTargets({
  vx,
  vy,
  tilt = true,
}: Pick<JiggleInput, "vx" | "vy" | "tilt">) {
  const speed = Math.hypot(vx, vy);
  return {
    scale: LIFT_SCALE + SPEED_SCALE * clamp(speed / SPEED_REF, 0, 1),
    rotate: tilt
      ? clamp((vx / SPEED_REF) * TILT_DEG, -MAX_TILT_DEG, MAX_TILT_DEG)
      : 0,
  };
}

/** Velocity impulse into the scale spring — the detent tick on a snap change. */
export const DETENT_KICK = 1.4;
export const kickJiggle = (s: JiggleState, amount = DETENT_KICK): void => {
  s.scaleV += amount;
};

/** 0 at rest, 1 at the held lift, above 1 mid-fling — drives the shadow. */
export const liftOf = (s: JiggleState): number =>
  clamp((s.scale - 1) / (LIFT_SCALE - 1), 0, 1.6);

/** Advance one frame; mutates and returns `state`. */
export function stepJiggle(
  state: JiggleState,
  input: JiggleInput,
): JiggleState {
  const dt = clamp(input.dt, MIN_DT, MAX_DT);
  const t = jiggleTargets(input);

  state.scaleV +=
    (SCALE_K * (t.scale - state.scale) - SCALE_C * state.scaleV) * dt;
  state.scale += state.scaleV * dt;

  state.rotateV +=
    (ROTATE_K * (t.rotate - state.rotate) - ROTATE_C * state.rotateV) * dt;
  state.rotate += state.rotateV * dt;
  return state;
}

/** The transform suffix the engine appends after its `translate()`. */
export const jiggleTransform = (s: JiggleState): string =>
  ` rotate(${s.rotate.toFixed(3)}deg) scale(${s.scale.toFixed(4)})`;

/** True once a drop needs no settle animation for the lift itself. */
export const jiggleAtRest = (s: JiggleState): boolean =>
  Math.abs(s.scale - 1) < 0.005 && Math.abs(s.rotate) < 0.1;

/** Identity suffix — the keyframe a drop springs toward. */
export const JIGGLE_REST = " rotate(0deg) scale(1)";
