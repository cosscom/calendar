"use client";

/**
 * Appointment book: the day as React state, and the four props that hand it to `<Kloq>`.
 * The appointments are controlled (`events` / `onEventsChange`); the rules run in `onCommit`,
 * where a thrown error makes kloq spring the bar back.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { CalEvent, KloqChange } from "@kloq/kloq/core";
import {
  asAppointment,
  openHours,
  refusal,
  sampleDay,
  type Appointment,
  type Chair,
  type Search,
} from "./salon";

export interface Book {
  start: Date;
  end: Date;
  /** the clock, to the half minute */
  now: number;
  appointments: Appointment[];
  byId: ReadonlyMap<string, Appointment>;
  selected: Appointment | null;
  /** the chair under the pointer, so its row can light up */
  hot: string | null;
  setHot: (chair: string | null) => void;
  /** the last thing the chart had to tell the person: a refusal, or what was just booked */
  notice: string | null;
  say: (notice: string | null) => void;
  patch: (id: string, patch: Partial<Appointment>) => void;
  add: (appointment: Omit<Appointment, "id" | "color">) => string;
  remove: (id: string) => void;
  /** spread onto `<Kloq>` */
  kloq: {
    events: CalEvent[];
    onEventsChange: (next: CalEvent[]) => void;
    onCommit: (change: KloqChange) => Promise<void>;
    onSelectionChange: (events: CalEvent[]) => void;
  };
}

const BookContext = createContext<Book | null>(null);
export const BookProvider = BookContext.Provider;

export function useBook(): Book {
  const book = useContext(BookContext);
  if (!book) throw new Error("useBook must be used inside <BookProvider>");
  return book;
}

/** A slot search in progress: what taking one of its openings does, and how to leave it. */
export type ActiveSearch = Search & {
  take: (chair: Chair) => void;
  close: () => void;
};

/** null while nobody is looking for a slot: every bar and row then draws as usual. */
export const SearchContext = createContext<ActiveSearch | null>(null);

const TICK = 30_000;
function subscribeClock(tick: () => void) {
  const id = setInterval(tick, TICK);
  return () => clearInterval(id);
}
const clockNow = () => Math.floor(Date.now() / TICK) * TICK;
const clockOnServer = () => 0;

let walkIns = 0;

export function useBookState(): Book {
  const [opened] = useState(() => new Date());
  const [{ start, end }] = useState(() => openHours(opened));
  const [appointments, setAppointments] = useState(() => sampleDay(opened));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hot, setHot] = useState<string | null>(null);
  const [notice, say] = useState<string | null>(null);
  const now = useSyncExternalStore(subscribeClock, clockNow, clockOnServer);

  // onCommit must see the day as it is, not as it was when the callback was made
  const latest = useRef(appointments);
  useEffect(() => {
    latest.current = appointments;
  }, [appointments]);

  const onEventsChange = useCallback((next: CalEvent[]) => {
    const at = Date.now();
    setAppointments(next.map((e) => asAppointment(e, at)));
  }, []);
  // kloq lands the change first and asks second: a rejection springs the bar back where it was
  const onCommit = useCallback(async (change: KloqChange) => {
    const why = refusal(change, latest.current);
    say(why);
    if (why) throw new Error(why);
  }, []);
  // a refusal is about the bar that was just dropped: picking another one retires it
  const lastSelected = useRef<string | null>(null);
  const onSelectionChange = useCallback((events: CalEvent[]) => {
    const id = events[0]?.id ?? null;
    if (lastSelected.current !== id) say(null);
    lastSelected.current = id;
    setSelectedId(id);
  }, []);

  const patch = useCallback((id: string, p: Partial<Appointment>) => {
    setAppointments((all) =>
      all.map((a) => (a.id === id ? { ...a, ...p } : a)),
    );
  }, []);
  const add = useCallback((a: Omit<Appointment, "id" | "color">) => {
    const id = `walk-in-${(walkIns += 1)}`;
    setAppointments((all) => [
      ...all,
      { ...a, id, color: "blue" } as Appointment,
    ]);
    return id;
  }, []);
  const remove = useCallback((id: string) => {
    setAppointments((all) => all.filter((a) => a.id !== id));
    setSelectedId((current) => (current === id ? null : current));
  }, []);

  const byId = useMemo(
    () => new Map(appointments.map((a) => [a.id, a])),
    [appointments],
  );
  const kloq = useMemo(
    () => ({
      events: appointments as CalEvent[],
      onEventsChange,
      onCommit,
      onSelectionChange,
    }),
    [appointments, onEventsChange, onCommit, onSelectionChange],
  );

  return {
    start,
    end,
    now,
    appointments,
    byId,
    selected: (selectedId && byId.get(selectedId)) || null,
    hot,
    setHot,
    notice,
    say,
    patch,
    add,
    remove,
    kloq,
  };
}
