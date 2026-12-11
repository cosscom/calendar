"use client";

import { createContext, useContext } from "react";

const DayShadeContext = createContext<ShadeDay | undefined>(undefined);

/** Returns `true` for a day whose whole column is tinted. */
export type ShadeDay = (day: Date) => boolean;

export const DayShadeProvider = DayShadeContext.Provider;

export function useShadeDay(): ShadeDay | undefined {
  return useContext(DayShadeContext);
}
