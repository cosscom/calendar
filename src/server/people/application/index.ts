/**
 * The people use cases and their ports. Depends on `domain` + these ports and
 * nothing else. The app layer imports `@/server/people`, which pre-binds them.
 */
export * from "./ports";
export * from "./projection";
export * from "./queries";
export * from "./import";
export * from "./contacts-sync";
