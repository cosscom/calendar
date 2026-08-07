"use client";

import { createContext, useContext } from "react";
import type { KloqStore } from "../lib/calendar-store";

const StoreContext = createContext<KloqStore | null>(null);

export const StoreProvider = StoreContext.Provider;

/** The active event store — slot components mutate through this. */
export function useChronoStore(): KloqStore {
  const store = useContext(StoreContext);
  if (!store)
    throw new Error("useChronoStore must be used inside <Kloq>");
  return store;
}
