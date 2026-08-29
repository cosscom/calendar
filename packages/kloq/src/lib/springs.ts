/** Damped spring sampled into a CSS linear() easing so WAAPI can play it. */
export function springLinear(stiffness = 380, damping = 30, samples = 40): string {
  const stops: string[] = [];
  let x = 0;
  let v = 0;
  const dt = 1 / 60;
  const frames: number[] = [];
  for (let i = 0; i < 120; i++) {
    const a = stiffness * (1 - x) - damping * v;
    v += a * dt;
    x += v * dt;
    frames.push(x);
    if (Math.abs(1 - x) < 0.001 && Math.abs(v) < 0.001) break;
  }
  const step = Math.max(1, Math.floor(frames.length / samples));
  for (let i = 0; i < frames.length; i += step) stops.push(frames[i].toFixed(4));
  stops.push("1");
  return `linear(0, ${stops.join(", ")})`;
}

export const SPRING = springLinear();
export const SPRING_MS = 320;

/** A resize edge overshoots its snap and comes back — ζ≈0.55. */
export const RESIZE_SPRING = springLinear(300, 19);

/** Keyboard motion has no momentum to honor, so it settles faster. */
export const KEYBOARD_SPRING = springLinear(700, 36);
export const KEYBOARD_SPRING_MS = 180;

export function prefersReducedMotion(): boolean {
  return (
    typeof matchMedia === "function" &&
    matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}
