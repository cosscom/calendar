# kloq launch spec

Status as of 2026-08-31: kloq.dev is live but prod predates the commercial stack —
`/api/checkout` 404s in prod, and the Stripe/registry/token code (~70 files) is
uncommitted. The npm name `kloq` is unclaimed and the package builds clean.

Goal: paid registry live on kloq.dev first; npm free tier follows.

## A — Ship the site (launch-critical)

- [ ] Commit the working tree (commercial stack + GitHub scrub + docs)
- [ ] Claim the Stripe sandbox → live mode (Vercel Marketplace integration)
- [ ] Re-run provisioning against live Stripe: `node scripts/setup-stripe.mjs`
      (idempotent; prints `KLOQ_STRIPE_PRICE_ID` + `STRIPE_WEBHOOK_SECRET`)
- [ ] Push registry env to prod — currently absent there, so `/r/*` 503s and
      checkout falls back to docs:
  - [ ] `KLOQ_TOKEN_SECRET` (`openssl rand -hex 32` — rotating it revokes every issued token)
  - [ ] `KLOQ_STRIPE_PRICE_ID`
  - [ ] `STRIPE_WEBHOOK_SECRET`
  - [ ] `RESEND_API_KEY` + `KLOQ_EMAIL_FROM`
- [ ] Install Resend + verify kloq.dev domain (welcome/token emails no-op until then)
- [ ] `npm run registry:check` and `npm run typecheck` green, then deploy prod
- [ ] Clear the pre-existing e2e failure ("range title opens a month/year picker")
      or explicitly waive it; `npm run test:e2e` otherwise green

Verify after deploy:

- [ ] `POST https://www.kloq.dev/api/checkout` redirects to Stripe Checkout (not 404/503)
- [ ] Test purchase end-to-end: checkout → `/registry/welcome` shows token → email arrives
- [ ] `shadcn add` against a gated `/r/*` item: 401 without token (message readable
      in the CLI), 200 with token
- [ ] `/registry/token` magic link: email arrives, show + rotate both work
- [ ] Refund the test purchase; confirm `charge.refunded` webhook revokes the token

## B — Decisions (before anything irreversible)

- [ ] Cal.com employment IP clause — confirm clear to launch commercially
- [ ] License: pick one story and make it consistent. Currently contradictory:
      commercial model decided, but `packages/kloq/package.json` + `LICENSE` say MIT
      and the site footer/sidebar say "MIT · © 2026 kloq"
      (`src/components/landing/site-chrome.tsx`, `src/components/docs/shell/sidebar.tsx`).
      Options: free tier genuinely MIT (fine, keep, but say "core is MIT" not blanket MIT),
      or proprietary EULA everywhere.
- [ ] Support channel: `repository`/`bugs` in `packages/kloq/package.json` point at
      the GitHub repo, which is going private and is scrubbed from the site.
      Replace with a kloq.dev page or support email before npm publish.

## C — npm publish (can lag the site)

- [ ] Resolve B first (license + support URLs)
- [ ] Flip `"private": true` in `packages/kloq/package.json`
- [ ] README pass: install, quickstart, honest notes on known sharp edges
- [ ] `npm publish --dry-run -w kloq` — inspect the tarball (dist, README, LICENSE only)
- [ ] `npm publish -w kloq` as 0.1.0
- [ ] Post-publish smoke test: fresh Vite/Next app, install from the registry, render `<Kloq />`

## D — Post-launch (not blockers)

- [ ] Library sharp-edges pass (first-hour integrator hits): seed events when
      `defaultEvents` omitted, module-level `configureStorage`, uncaught
      `InternalStore.reset()`, `onEventClick` grid-only, tz gutter dupes,
      responsive collapse <900px in narrow embeds
- [ ] Bulk ops bypass constraints (multi-select nudge, ⌘V, ⌘D) — pick a refusal
      policy (all-or-nothing vs partial)
- [ ] Audit phases 2–4: controllability (`features`/`constraints`/per-event `can`),
      theming + i18n, slots/fields/id remap
- [ ] Launch video: main cut still missing logo, spring-trace, quick-add segments
- [ ] Prune dead Vercel env (Inngest/Better Auth/Neon/Google vars from the old stack)
