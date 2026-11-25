// kloq — public API: the core, every optional piece, and `Kloq` with all of them mounted.

export * from "./core";

export * from "./agenda";
export * from "./calendar-list";
export * from "./command";
export * from "./context-menus";
export * from "./event-panel";
export * from "./month";
export * from "./parts";
export * from "./recurrence";
export * from "./shortcuts";
export * from "./timeline";
export * from "./toolbar";
export * from "./year";

// after the stars on purpose: these replace the core's bare `Kloq`
export { Kloq, ALL_PLUGINS, DEFAULT_COMPONENTS } from "./kloq";
