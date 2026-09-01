"use client";
// TEMPORARY scratch page for eyeballing the timeline while it is built.
// Task 17 replaces this with the real docs example; delete before merge.
import { Kloq, byResourceId, type CalEvent, type Lane } from "kloq";
// eslint-disable-next-line @typescript-eslint/no-restricted-imports -- scratch page, verifying zoom wiring only
import { KloqZoom } from "../../../packages/kloq/src/calendar/chrome";

const LANES: Lane[] = [
  { id: "room-a", label: "Room A", sublabel: "Floor 1 - 8 seats" },
  { id: "room-b", label: "Room B", sublabel: "Floor 2 - 12 seats" },
  { id: "room-c", label: "Room C", sublabel: "Floor 2 - 4 seats" },
  { id: "room-d", label: "Room D", sublabel: "Studio" },
  { id: "room-e", label: "Room E", sublabel: "Basement" },
];

const EVENTS = [
  { id: "e1", title: "Standup", start: "2026-09-01T09:00:00", end: "2026-09-01T09:30:00", resourceId: "room-a", color: "emerald" },
  { id: "e2", title: "Design review", start: "2026-09-01T10:00:00", end: "2026-09-01T12:00:00", resourceId: "room-b", color: "violet" },
  { id: "e3", title: "Interview loop", start: "2026-09-01T13:00:00", end: "2026-09-01T15:00:00", resourceId: "room-c", color: "amber" },
  { id: "e4", title: "Overlaps the loop", start: "2026-09-01T14:00:00", end: "2026-09-01T16:00:00", resourceId: "room-c", color: "amber" },
  { id: "e4b", title: "Third overlap", start: "2026-09-01T14:00:00", end: "2026-09-01T15:30:00", resourceId: "room-c", color: "blue" },
  { id: "e4c", title: "Fourth overlap (hidden)", start: "2026-09-01T14:00:00", end: "2026-09-01T15:00:00", resourceId: "room-c", color: "rose" },
  { id: "e5", title: "All afternoon", start: "2026-09-01T12:30:00", end: "2026-09-01T17:30:00", resourceId: "room-d", color: "blue" },
  { id: "e6", title: "Client call", start: "2026-09-01T08:30:00", end: "2026-09-01T09:15:00", resourceId: "room-e", color: "rose" },
] as unknown as CalEvent[];

export default function TlCheck() {
  return (
    <div style={{ padding: 24, display: "flex", flexDirection: "column", gap: 12 }}>
      <p style={{ marginBottom: 12, fontSize: 13, opacity: 0.6 }}>
        Scratch page. Drag on empty track to create, drag a bar across rows to reassign, drag its edges to resize.
      </p>
      <KloqZoom />
      <div style={{ height: 420, border: "1px solid var(--border, #8883)", borderRadius: 10, overflow: "hidden" }}>
      <Kloq
        view="timeline"
        defaultDate={new Date(2026, 8, 1)}
        lanes={LANES}
        laneAdapter={byResourceId()}
        defaultEvents={EVENTS}
        persistence={false}
        storage={false}
      />
      </div>
    </div>
  );
}
