# Pilot readiness rollout

This branch prepares the application for a controlled pilot. Merging it or
deploying a preview does **not** apply the database rate-limit migration and
does not change the Vercel production branch.

## What changes in the application

- Next.js and `eslint-config-next` move from 14.2.23 to the latest compatible
  14.2.x security patch available when this branch was prepared.
- CI runs install from the lockfile, tests, typecheck, lint, and build.
- Public forms send a SHA-256 hash of a random first-party device token. The
  token is not derived from hardware, IP address, user agent, or account data.
  The current RPC already accepts this optional parameter, so the application
  remains compatible before the database migration is applied.
- `GET /api/health` returns only `status`, the validated deployment commit,
  its short form, and the deployment environment. Outside Vercel, the commit
  is `null`.

## Blocking database step before selling the pilot

`supabase/016_submission_rate_limit.sql` must be reviewed and applied
separately before the pilot is sold. Until then, anti-flooding is prepared but
not active in the remote database.

The browser calls the Supabase RPC directly, so enforcement belongs in the
database rather than only in Next.js. Migration 016 preserves the validated
RPC as an internal function, revokes client execution of that internal
function, and exposes a same-signature wrapper that enforces:

- 5 accepted distinct submissions per survey + device per hour;
- 20 accepted distinct submissions per survey + device per day;
- 20 accepted distinct submissions per survey per hour when no device hash is
  supplied;
- 120 accepted distinct submissions per survey per 10 minutes;
- 600 accepted distinct submissions per survey per hour.

Idempotent retries of an already stored `submission_key` bypass quota.
Attempt identifiers are hashed again before storage, no IP/user-agent is
stored, and attempts older than seven days are removed opportunistically for
the survey receiving a new submission.

Known limitation: validation failures roll back with the RPC transaction, so
they are not counted. The migration protects stored responses and coupon
issuance from valid-payload flooding; it is not a substitute for platform or
WAF protection against raw HTTP request volume. A survey-wide cap can also
temporarily block legitimate submissions during an attack, which is preferable
to silently accepting polluted metrics/coupons but must be monitored during
the pilot.

## Safe rollout order

1. Review and merge the PR into `hml` only after CI and preview checks pass.
2. Confirm the preview commit through `/api/health` and run the controlled
   QR → response → dashboard → coupon → CSV flow.
3. Back up/confirm the target Supabase project and inspect the current RPC
   definition and grants read-only. Confirm it is the validated implementation
   expected by migration 016.
4. Apply migration 016 in a controlled window with separate approval. Do not
   run the full 001–016 sequence against an existing database.
5. Run the read-only post-checks and a controlled submission/retry/rate-limit
   validation. The pgTAP suite belongs only in a disposable test database.
6. Align the Vercel production tracking branch with the approved source before
   promotion. At the time of preparation, Vercel tracked `main` while the
   public deployment came from `hml`; do not push to `main` until this is
   deliberately resolved.
7. Promote/deploy only after the database and branch decisions above, then
   verify `/api/health` reports the expected commit.

## Rollback

- Application rollback is the previous deployment/commit; the device hash is
  optional and backward-compatible with the existing RPC.
- Database rollback SQL is documented at the end of migration 016. Run it only
  as a separately reviewed database change because it restores direct client
  execution of the preserved RPC and drops the attempts table.
