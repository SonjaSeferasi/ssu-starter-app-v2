# DP SRS implementation — 8 December 2026

## Implemented on the local completion branch

Baseline: upstream main `508ea72f4cfe2c8f0652dc1abb26ebad1a773a0e`.
Branch: `codex/dp-srs-completion`.

| Feature | Implementation | Requirements / issues |
| --- | --- | --- |
| Own-account points history | `/game-room/points`, linked from the navigation points badge, DormSpace and Game Room reward rules. Authenticated `/api/points/history` calls a service-only bridge, whitelists response fields, and preserves bigint cursor precision. Shows time/category/signed amount/resulting balance/source, newest-first order, older pages, empty/error/retry/loading states. Removed Snipe history contains no photograph or media path. | 521.1; 527.1/.2/.3/.8; #691, #741–#743, #748 |
| Milestone awards | Atomic ledger trigger for 7/14/30 played days; account row serialization and existing unique index prevent duplicates. A missing rate rolls back participation and its daily reward. New streak instances can earn independently; forgiven days do not count. | 526.17–.20; #734–#737 |
| Milestone UI | Server status includes configured rates, current-streak awarded flags and saved participation zone. Game Room explains all thresholds and the next threshold, with no further award after 30 days. | 526.23; 528.5; #740, #753 |
| Earning explanations | Daily qualification, saved-zone midnight boundaries, once-per-day credit, Sunday–Saturday weeks, three forgiven misses, fourth-miss reset, unchanged count on forgiven days, Snipe publication/cooldowns and legacy Jumpyland completion/replay rules. | 528.1/.3/.4; #749, #751, #752 |
| Hall participation | Successful authorized default hall/floor entry records the viewer's shared participation. Door lookups, denied/invalid directory responses and room-access checks do not qualify. Reward outages do not make the room unavailable or falsely announce an award. | 526.1 / shared 613.1; #728 |
| Balance feedback | DormSpace HUD and shop label retained balances “last confirmed” after failed refreshes; shop pending/unknown purchase outcomes are also identified. Account changes clear retained values and invalidate old responses. | 521.4; #694 |
| Documentation | Recorded reward amounts, removed stale rotation/multiplayer exclusions, described Jumpyland as a legacy earning route alongside featured World Explorer, clarified implemented Snipe camera/pagination/withdrawal behavior, and consolidated current audio scope. | #1584 |

## Reward decision and migration

Darrin explicitly selected **50 / 100 / 250 points** for 7 / 14 / 30 qualifying days in this conversation. The daily participation amount remains the existing 10 points.

New migration: `supabase/migrations/20261208000000_points_history_and_milestones.sql`.
Apply after the existing daily-participation migration and the other current-main prerequisites. It adds no new public table/view access. Privileged helpers have empty search paths, and history is executable only by the server service role. The HTTP handler derives the account from the verified session.

Migration application does not award historical bonuses or rewrite committed ledger amounts. The first newly inserted played day that reaches a defined threshold earns that threshold. The migration is rerunnable; old transactions remain unchanged. Review this activation policy before rollout, particularly for accounts already beyond a threshold.

The migration was exercised in disposable PGlite databases using the repository's real schema and declared migration fixtures. The installed Supabase CLI could not start because it attempted to write telemetry outside the writable workspace. No hosted migration was applied and no migration-history entry was created.

## Validation

- **115 unique tests in 17 suites passed.** The main regression run passed 95 tests in 15 suites. A follow-up run passed the affected API tests plus 17 existing DormSpace contract checks and 3 new reward-explanation render checks, bringing unique coverage to 115. Repeated tests are not counted twice.
- New database checks cover all milestone amounts, final-threshold stop, retry delivery, fresh-streak eligibility, forgiven days, rollback on missing configuration, idempotent migration reruns, cursor continuity and stable running balances, removed-Snipe redaction, and milestone-funded purchases.
- History isolation was exercised with 100 reads from another account. PGlite uses a single connection; queued retry requests are not independent simultaneous PostgreSQL connections or proof of the full production NFR campaign.
- API checks cover verified account binding, signed-out access, invalid/overflow bigint cursors, no-store responses, malformed/missing storage, and hall success/lookup/denial paths.
- The changed history/rules client code bundled successfully for a synthetic UI fixture. Actual browser interaction was not verified: the local server could not bind a socket in this environment, and browser policy blocks local `file:` pages. No workaround or security setting change was used.
- Production-source type checking reports the pre-existing missing `@mediapipe/tasks-vision` and `heic2any` modules. The full build also cannot fetch existing Google Fonts because DNS/network access is restricted. Installed local Next.js is 14.2.15, while the project manifest pins 16.4.6; a supported clean dependency install and production build remain required.
- `git diff --check` passed.

## Hosted voice and remaining acceptance

Read-only Vercel metadata confirmed the presence of all four production voice variable names: URL, API key, API secret and sweep secret. Values were not decrypted. This does not establish correct values, installed database migrations, provider recording/egress/retention settings, real playback, microphone cleanup or managed sweep health.

The connected Supabase project-discovery call returned an internal error. No hosted database state was inferred from local fixtures. Hosted voice remains under #1585 / #1163, and the full agreed NFR/device/latency/accessibility campaigns remain under #762–#772. These tickets must not be marked Done from the local implementation tests.

## Publication and rollout

The GitHub connector denied branch creation with HTTP 403, “Resource not accessible by integration.” Shell network access could not resolve GitHub. The branch is local; no remote branch/PR, merge, production deployment or production database change is claimed.

For rollout from a writable checkout of current main:

1. Review and apply the implementation patch, preserving unrelated changes.
2. Install the lockfile dependencies with the project's supported Node 24 toolchain.
3. Run the focused suites and clean production build; perform actual desktop/mobile/keyboard and account-switch UI checks.
4. Apply the forward migration to the intended database with the normal migration workflow, then verify RPC privileges, current reward rules, history isolation and threshold behavior.
5. Publish/deploy through the team's normal workflow and record hosted acceptance. Keep #1585 and unperformed NFR campaigns open until their real evidence exists.

Existing checkouts and synced reference files were not edited. The local source snapshot was reconstructed from matching GitHub blob hashes and available copies; unrelated binary assets may be absent. The patch contains only the listed source, tests and documentation changes against the immutable upstream baseline.

## Rollout follow-up — 8 December 2026

- Remote `codex/dp-srs-completion` currently starts at current main `de0a155d2d5337a758ef59a20b802bb574855c40`. The five commits since the implementation baseline touch separate files, so the completion files can be layered on current main without replacing those changes.
- Re-ran 72 focused checks in 11 suites with `--no-cache`: all passed, exit 0. This avoids the shared dependency cache outside the writable checkout.
- The GitHub connector still returns HTTP 403 for source writes. Publication is being attempted through the signed-in GitHub UI.
- Production Supabase `sfrpokisjlwgknxlzllu` is reachable. Direct schema inspection confirms the daily-participation function, trigger, calendar tables and Explorer activity already exist, although their migration-history entries are missing. Do not replay the non-idempotent participation migration based only on the history list.
- Before milestone activation: no milestone transactions existed, and the largest recorded played-day count was six. The approved forward-only activation therefore does not skip any already-reached milestone in the observed data.
- Production still lacks `socialu_points_history` and the milestone trigger. No hosted mutation has been made during this preflight.
- The Vercel production project is `socialu` (`prj_ucWzXbCq63TU2iY1ee4K6MB70BOZ`) in `social-u-449ecc53`, Node 24. Its current READY deployment still points at `85a0097`, so a redeploy of that existing deployment would not publish this branch.
- Clean dependency installation remains blocked locally by DNS; the shared installed Next.js version differs from the lockfile. Require a remote build of the published completion commit before production release.

## Hosted rollout result — 8 December 2026

- Published all 23 implementation files through the signed-in GitHub UI. Verified every published blob hash against the local source. PR: https://github.com/SonjaSeferasi/ssu-starter-app-v2/pull/1590 (draft; no merge).
- Preview deployment `dpl_BRcDPf8NnHoyPzzLn66a2eRSj6vA`, commit `1cd8e19098c81a140c476d50948a8d921192e539`, is READY: https://socialu-1w0iexs30-social-u-449ecc53.vercel.app/game-room/points . Vercel ran `npm ci`, Next.js 16.4.6 compilation, TypeScript checks and static generation successfully. Build log reports 58 seconds for `vercel build`; total clone/build/deploy duration was approximately 84 seconds.
- Rehearsed the exact migration in production inside BEGIN/ROLLBACK. Rate checks, service-only permissions and two-account history calls passed. Verified the transaction rolled back before applying.
- Applied the exact migration to production `sfrpokisjlwgknxlzllu`. The platform initially generated history version `20261208170432`; after verifying the stored SQL MD5 exactly matched the repository migration (`59740b94fe8fb0245691032b29f8a27d`), corrected only that metadata row to repository version `20261208000000`. No migration SQL was replayed.
- Post-apply: history exists; anon and authenticated EXECUTE are false; service_role EXECUTE is true; milestone trigger is enabled; current rates are 7→50, 14→100, 30→250. Ledger remains 15 entries totaling 180 points, with zero historical milestone transactions. The security-advisor check has no new findings compared with the pre-apply baseline.
- An additional live account-history verification was blocked by automatic approval review because it could expose other users' points data. It was not retried or bypassed.
- The preview browser reaches Vercel's login screen. Signed-in interactive desktop/mobile/keyboard/account-switch checks remain pending. The production application was not redeployed or promoted; it still serves the prior deployment. Keep the PR draft until this gate is satisfied.
- Documentation committed after the preview does not change application source. Preview validation refers to the exact implementation commit above. Hosted voice and full NFR acceptance remain open.
