/**
 * Every string the calendar prints, in English. This is the source of the keys:
 * `KloqMessages` and the `t()` every component calls are typed from it, so a
 * mistyped key or a missing placeholder is a compile error at the call.
 *
 * Split by where the strings are read, one file per area, and flattened here
 * into the one dictionary a host overrides.
 */
import { app } from "./en/app";
import { chrome } from "./en/chrome";
import { command } from "./en/command";
import { core } from "./en/core";
import { grid } from "./en/grid";
import { panel } from "./en/panel";
import { timeline } from "./en/timeline";
import { views } from "./en/views";

export const EN = {
  ...core,
  ...app,
  ...grid,
  ...views,
  ...panel,
  ...command,
  ...chrome,
  ...timeline,
} as const;
