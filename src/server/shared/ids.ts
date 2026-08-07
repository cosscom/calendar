/**
 * Branded id types. A `UserId` is a string at runtime but not assignable to a
 * `CalendarId` at compile time, so ids can't be swapped by accident.
 */

declare const brand: unique symbol;

type Brand<T, B extends string> = T & { readonly [brand]: B };

export type UserId = Brand<string, "UserId">;
export type CalendarId = Brand<string, "CalendarId">;
export type EventId = Brand<string, "EventId">;
export type ConnectionId = Brand<string, "ConnectionId">;
/**
 * An app install. Same brand as `ConnectionId` on purpose: installs ARE the
 * rows connections were, and a distinct brand would force casts through the
 * whole calendar engine for zero safety gain.
 */
export type InstallId = ConnectionId;

/** Cast a raw string coming out of the database or a request into a branded id. */
export const asUserId = (value: string): UserId => value as UserId;
export const asCalendarId = (value: string): CalendarId => value as CalendarId;
export const asEventId = (value: string): EventId => value as EventId;
export const asConnectionId = (value: string): ConnectionId =>
  value as ConnectionId;
export const asInstallId = (value: string): InstallId => value as InstallId;

/** Fresh opaque id. `crypto.randomUUID` is available in Node 18+ and the edge runtime. */
export const newId = (): string => crypto.randomUUID();
