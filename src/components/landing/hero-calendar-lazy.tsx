"use client";

import dynamic from "next/dynamic";
import { HeroFrame } from "./hero-calendar";

/** The calendar bundle loads after first paint; the frame is the LCP element. */
export const HeroCalendarLazy = dynamic(
  () => import("./hero-calendar").then((m) => m.HeroCalendar),
  { ssr: false, loading: () => <HeroFrame /> },
);
