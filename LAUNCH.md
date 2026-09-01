# kloq launch spec

Status as of 2026-08-31 (evening): commercial stack is deployed to kloq.dev and
working end-to-end in Stripe **test mode** — checkout, token gating, webhook all
verified against prod. Remaining: Resend (emails), Stripe live-mode activation,
and the section B decisions. The npm name `kloq` is unclaimed and the package
builds clean.

Goal: paid registry live on kloq.dev first; npm free tier follows.

## A — Ship the site (launch-critical)

- [x] Commit the working tree (commercial stack + GitHub scrub + docs)
- [x] Claim the Stripe sandbox (2026-08-31)
- [x] Provisioning: product/price exist; webhook re-created at
      `https://www.kloq.dev/api/stripe/webhook` (apex URL 308s to www and Stripe
      doesn't follow redirects — old apex endpoint deleted)
- [x] Registry env in prod: `KLOQ_TOKEN_SECRET`, `KLOQ_STRIPE_PRICE_ID`,
      `STRIPE_WEBHOOK_SECRET` (matches `.env.local`)
  - [ ] `RESEND_API_KEY` + `KLOQ_EMAIL_FROM` — blocked on Resend install
- [ ] Install Resend + verify kloq.dev domain (welcome/token emails no-op until then)
- [x] typecheck + 3359 unit tests + registry:check green; deployed 2026-08-31
- [ ] **Go live**: integration still supplies `sk_test_` keys. Activate the Stripe
      account for live mode, then `node scripts/setup-stripe.mjs https://www.kloq.dev`
      with the live key and update `KLOQ_STRIPE_PRICE_ID` + `STRIPE_WEBHOOK_SECRET` in prod
- [ ] Clear the pre-existing e2e failure ("range title opens a month/year picker")
      or explicitly waive it; `npm run test:e2e` otherwise green

Verify after deploy:

- [x] `GET /api/checkout` 307s to a live Stripe Checkout session
- [x] Gated `/r/kloq.json`: 401 + CLI-readable message without token, 200 with a
      valid token (verified against prod with an API-created licensed customer)
- [x] Revocation logic (403) + rotation (401 on stale generation) — code-verified;
      note `licenseState` has a 5-min in-memory cache, cleared by in-app
      rotate/revoke but not by out-of-band Stripe metadata edits
- [ ] Test purchase end-to-end in the browser (test card 4242…):
      checkout → `/registry/welcome` shows token; webhook delivery shows 200 in
      Stripe dashboard
- [ ] `/registry/token` magic link: email arrives, show + rotate work (needs Resend)
- [ ] Refund the test purchase; confirm `charge.refunded` webhook revokes the token

## B — Decisions (before anything irreversible)

- [ ] Cal.com employment IP clause — confirm clear to launch commercially
- [ ] License: pick one story and make it consistent. Currently contradictory:
      commercial model decided, but `packages/kloq/package.json` + `LICENSE` say MIT
      and the site footer/sidebar say "MIT · © 2026 kloq"
      (`src/components/landing/site-chrome.tsx`, `src/components/docs/shell/sidebar.tsx`).
      Options: free tier genuinely MIT (fine, keep, but say "core is MIT" not blanket MIT),
      or proprietary EULA everywhere. Note: the paid `/r/kloq.json` payload ships no
      license/terms text at all (audited 2026-08-31) — buyers get 162 source files with
      no statement of what they may do with them; add a LICENSE/terms file to the payload
      once decided.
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

## Waitlist (Vercel flag `waitlist`)

While the flag is on, every Source CTA reads "Join waitlist", the header/footer
link says Waitlist, and `/pricing` 307s to `/waitlist`. The form posts to
`/api/waitlist`, which rate-limits (5/IP/10 min, 2/email/hour, 300/hour total)
and forwards to a Cal.com routing form server-side — the API key never ships.

- [x] Flag created; on in development + preview, **off in production** —
      `vercel flags enable waitlist production` when ready
- [ ] Cal.com env in prod (and `.env.local` via `vercel env pull`):
      `CAL_API_KEY`, `CAL_ROUTING_FORM_ID`, and `CAL_ORG_ID` (or `CAL_TEAM_ID`
      for a team outside an org). Until set, the API answers 503.
- [ ] Routing form fields must use these identifiers: `email`, `name`,
      `company`, `notes`. A routing rule that ends in a redirect or custom
      message is shown to the submitter after they join.
