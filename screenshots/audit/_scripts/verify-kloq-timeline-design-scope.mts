// Round-2 re-audit: is the lane conflict scope (lib/conflicts.ts) per store, or page-global?
//   npx tsx screenshots/audit/_scripts/verify-kloq-timeline-design-scope.mts
// Pure module test: no DOM, no server. Mirrors what timeline-app.tsx:157-163 registers on mount.
import { conflictsFor, setConflictScope, conflictScopeOf } from "../../../packages/kloq/src/lib/conflicts";
import { byResourceId, laneIndexOf } from "../../../packages/kloq/src/lib/lane";
import { configureStorage, storageKey, storageEnabled } from "../../../packages/kloq/src/lib/storage";

const at = (h: number) => `2026-10-13T${String(h).padStart(2, "0")}:00:00+00:00`;
const ev = (id: string, s: number, e: number, extra: Record<string, unknown> = {}) => ({ id, title: id, start: at(s), end: at(e), ...extra }) as never;
const opts = { requireSharedAttendee: true }; // exactly what use-conflicts.ts:49 passes
const names = (xs: { id: string }[]) => xs.map((x) => x.id);

// Calendar B: a plain week view. Two overlapping meetings for the same (implicit) person, held in two rooms.
const b1 = ev("b-standup", 9, 10, { resourceId: "sunroom" });
const b2 = ev("b-review", 9, 11, { resourceId: "boardroom" });
const storeB = {};
const before = names(conflictsFor(b1, [b1, b2], opts));

// Timeline A mounts elsewhere on the page, on its OWN store, and registers its lane rule.
const storeA = {};
const rooms = [{ id: "sunroom", label: "Sunroom" }, { id: "boardroom", label: "Boardroom" }];
const roomAdapter = byResourceId();
setConflictScope(storeA, (a, b) => laneIndexOf(roomAdapter, rooms, a) === laneIndexOf(roomAdapter, rooms, b));
const during = names(conflictsFor(b1, [b1, b2], opts));

// A second timeline (people) on a third store: both rules now apply to everything.
const storeC = {};
const people = [{ id: "ada", label: "Ada" }, { id: "ben", label: "Ben" }];
const staffAdapter = byResourceId("staffId");
setConflictScope(storeC, (a, b) => laneIndexOf(staffAdapter, people, a) === laneIndexOf(staffAdapter, people, b));
const c1 = ev("c-open", 9, 12, { resourceId: "sunroom", staffId: "ada" });
const c2 = ev("c-train", 10, 11, { resourceId: "sunroom", staffId: "ben" }); // same ROOM, different person
const roomsTimelineSeesDoubleBookedRoom = names(conflictsFor(c1, [c1, c2], opts));

setConflictScope(storeA, null);
setConflictScope(storeC, null);
const after = names(conflictsFor(b1, [b1, b2], opts));

configureStorage({ prefix: "embed-a" });
const keyA = storageKey("design-panel");
configureStorage(false); // a second <Kloq storage={false}> renders
const afterSecond = { key: storageKey("design-panel"), enabled: storageEnabled() };

console.log(JSON.stringify({
  conflictScope: {
    calendarB_conflicts_before_timeline_mounts: before,
    calendarB_conflicts_while_unrelated_timeline_A_is_mounted: during,
    calendarB_conflicts_after_timeline_unmounts: after,
    scopeRegisteredForStoreB: conflictScopeOf(storeB) ?? null,
    roomsTimeline_sameRoom_overlap_while_a_people_timeline_is_also_mounted: roomsTimelineSeesDoubleBookedRoom,
  },
  storage: { instanceA_key: keyA, after_second_instance_renders: afterSecond },
}, null, 1));
