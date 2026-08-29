/**
 * Design-mode annotation pins, keyed by store event id. Empty unless a host
 * (the demo) registers some — the default block ships no sample-data ids.
 */
let pins: Readonly<Record<string, string>> = {};

export function setCraftPins(map: Readonly<Record<string, string>>): void {
  pins = map;
}

export const craftPinFor = (eventId: string): string | undefined => pins[eventId];
