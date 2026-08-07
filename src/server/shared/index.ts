/**
 * The shared kernel. Tiny by design: branded ids, `Result`, time primitives.
 * Anything bigger belongs to a context.
 */
export * from "./ids";
export * from "./result";
export * from "./time";
