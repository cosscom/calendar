"use client";

import { createContext, useContext } from "react";
import type { ChronoStore } from "../lib/calendar-store";

const StoreContext = createContext<ChronoStore | null>(null);

export const StoreProvider = StoreContext.Provider;

/** The active event store — slot components mutate through this. */
export function useChronoStore(): ChronoStore {
  const store = useContext(StoreContext);
  if (!store)
    throw new Error("useChronoStore must be used inside <Chrono>");
  return store;
}
