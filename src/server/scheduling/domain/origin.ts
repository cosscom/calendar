/**
 * Where an event came from.
 *
 * `local` is an event the user authored in kloq. `synced` is an event mirrored
 * from a provider — the shape exists now (milestone 2) so the storage, the
 * guards and the tests are already written when milestone 3 starts producing
 * them; nothing in this milestone constructs one.
 */

export interface LocalOrigin {
  readonly type: "local";
}

export interface SyncedOrigin {
  readonly type: "synced";
  /**
   * Free text (`"google"`, `"microsoft"`), deliberately not a union: the
   * domain never branches on which provider an event came from — only on
   * whether it came from one. Provider-specific behaviour lives in `sync`'s
   * adapters.
   */
  readonly provider: string;
  /** The provider's id for this event. Unique per `(provider, externalId)`. */
  readonly externalId: string;
  /** The provider's version stamp, used for echo suppression on inbound delta. */
  readonly etag: string | null;
}

export type EventOrigin = LocalOrigin | SyncedOrigin;

/** The only origin constructible in milestone 2. */
export const localOrigin = (): LocalOrigin => ({ type: "local" });

export const isLocalOrigin = (o: EventOrigin): o is LocalOrigin =>
  o.type === "local";

export const isSyncedOrigin = (o: EventOrigin): o is SyncedOrigin =>
  o.type === "synced";
