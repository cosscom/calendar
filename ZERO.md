# kloq on Zero

`/demo/zero` is the full kloq calendar with [Zero](https://zero.rocicorp.dev)
(Rocicorp's sync engine) as its data layer, next to `/demo`, which keeps
events in localStorage. Same component, same props; what changes is where
`events` come from and where a commit goes.

```
<Kloq events={rows.map(rowToEvent)} onCommit={change => zero.mutate(...)} />
         ▲ useQuery(queries.events.all())            │
         │ local replica (IndexedDB)                 ▼ optimistic, then pushed
   zero-cache ◀── logical replication ── Postgres ◀── /api/zero/mutate
```

- **Reads** come from Zero's local replica through `useQuery`; the first paint
  after the first visit never waits on the network.
- **Writes** are mutators (`src/zero/mutators.ts`). They run on the client
  first, so the drag engine sees the new row next frame, then again on the
  server inside a Postgres transaction. A server throw rolls the client back
  and rejects kloq's `onCommit`, which plays the existing revert spring.
- **Every tab is live**: a change in one browser reaches the others through
  zero-cache without a reload or any code in the component.

Everything Zero-specific lives in consumer-land; `packages/kloq` is untouched.

| Piece | File |
|---|---|
| Postgres table | `src/zero/schema.sql` |
| Zero schema (column mapping, `json()` columns) | `src/zero/schema.ts` |
| Wire contract for mutator args (zod) | `src/zero/rows.ts` |
| `CalEvent` ⇄ row conversion | `src/zero/convert.ts` |
| Synced queries (`events.all`, `events.inRange`) | `src/zero/queries.ts` |
| Mutators (`create` / `update` / `remove` / `batch` / `reset`) | `src/zero/mutators.ts` |
| Query + mutate endpoints zero-cache calls | `src/app/api/zero/{query,mutate}/route.ts` |
| Harness-only read/seed/wipe of the upstream table (dev only) | `src/app/api/zero/events/route.ts` |
| The demo | `src/demo/zero-calendar.tsx`, `src/app/demo/zero/page.tsx` |
| Browser spec | `e2e/zero.spec.ts` (skips itself when zero-cache is down) |
| Benchmark | `scripts/bench-sync.mjs` |

## Run it

Postgres 15+ with logical replication, once:

```bash
brew install postgresql@17 && brew services start postgresql@17
psql -d postgres -c "ALTER SYSTEM SET wal_level = 'logical';"
brew services restart postgresql@17
createdb kloq_zero
```

Then, in the repo:

```bash
cp .env.example .env            # uncomment the ZERO_* block; defaults fit the setup above
npm run zero:db                 # creates the event table
npm run dev                     # :3000
npm run zero                    # zero-cache on :4848, replica in .zero/
open http://localhost:3000/demo/zero
```

The first visit seeds an empty table with the demo's events, through the same
`reset` mutator the toolbar button uses. Set a title to exactly `fail` to watch
the server refuse a write and the client roll it back.

```bash
npx playwright test e2e/zero.spec.ts   # seed, drag → Postgres → reload, cross-tab, server refusal
npm run bench:sync                     # the table below
```

## Benchmark

Real Chromium via Playwright against the dev server on an M-series laptop,
median of 7, `npm run bench:sync --n 7`. "Before" is `/demo` as shipped on
`main` (localStorage adapter). Clocks start at mouse-up of a one-hour drag on
*Deep work*; kloq commits after its settle spring (~200 ms) on both paths.

| metric | localStorage (before) | Zero |
|---|---:|---:|
| cold load, seed set (12 events) | 244 ms | 338 ms |
| warm load, seed set | 148 ms | 212 ms |
| drop → block repainted at the new time | 227 ms | 228 ms |
| durable: medium holds the change | 514 ms¹ | 243 ms² |
| durable: row readable from Postgres over HTTP | n/a | 246 ms |
| change visible in a second tab | n/a³ | 256 ms |
| cold load @ 2,000 events | 284 ms⁴ | 388 ms |
| cold load @ 10,000 events | 368 ms⁴ | 647 ms |

¹ kloq batches localStorage writes 300 ms after a commit.
² Server ack of the mutation, as the page sees it (`window.__kloqSync`).
³ The localStorage path has no cross-tab propagation at all.
⁴ `/demo?events=N` keeps the stress set in memory with persistence off, so
  this is the in-memory floor, not a localStorage read of N events.

What it says:

- **Interaction latency is unchanged.** Drop-to-paint is identical to the
  millisecond; the optimistic local write is well inside kloq's settle spring.
- **Durability gets faster, and it's real.** The change is in Postgres, on a
  server, in less time than the old path took to reach localStorage — and it
  reaches other tabs in about the same time.
- **Load pays ~90 ms** for the WebSocket, the IndexedDB replica open (~80 ms
  of it, per Zero's own log line) and the initial sync. At 10k events the
  whole table syncs on first visit (~650 ms); a range query
  (`queries.events.inRange`, already defined) would bound that for a real
  host, the way `onRangeChange` does on the paged demo.

The pure-layer benchmarks in `packages/kloq` (`npm run bench -w kloq`) are
unaffected: the sync layer sits entirely outside the package.

## What a real host changes

- `userID: null` in both route handlers is the demo's anonymity; derive it
  from the session and pass it to `ZeroProvider` too, or Zero refuses the
  connection (`Connection userID does not match validated server userID`).
- `queries.events.all` syncs the whole calendar. Swap to `inRange` from
  `onRangeChange` once a calendar outgrows a few thousand events.
- The `/api/zero/events` harness route is `404` in production; delete it
  outright if you don't run the spec or the bench.
- Recurrence, attendees, reminders and exdates ride along as `jsonb` columns.
  The mutators validate them with the zod contract in `rows.ts`; Zero's
  `json()` columns are untyped by design.
