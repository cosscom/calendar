# `src/server` — bounded contexts

Backend code for kloq.dev, organised as DDD-lite / hexagonal contexts. See
`PLAN.app.md` for the full design; this file states the rules that matter when
you are adding a file here.

## Contexts

| Directory | Owns |
| --- | --- |
| `shared/` | The kernel: branded ids, `Result`, time primitives. Deliberately tiny — if it grows past a file or two, something is misplaced. |
| `identity/` | Users, sessions, accounts. **The only place that imports `better-auth`.** Exposes the current user and (for `sync`) an `AccessTokenPort`. |
| `scheduling/` | The core domain: kloq-native calendars and events, and the invariants over them. |
| `sync/` | Provider connections and the machinery that mirrors external events into `scheduling`. Empty until milestone 3. |

No context reaches into another context's tables. Cross-context communication
goes through application services and domain events.

## Dependency rule

```
domain      → nothing            (pure; no I/O, no imports outside domain + shared)
application → domain + ports     (ports are interfaces it declares; impls arrive by injection)
infra       → anything           (Drizzle repositories, provider adapters, Better Auth)
src/app/    → application only   (routes and server actions never touch Drizzle or domain directly)
```

Enforced by review for now; `eslint-plugin-boundaries` later.
