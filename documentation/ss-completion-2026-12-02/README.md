# Sonja SS requirements: implementation and acceptance

> December 3 follow-up: Sonja subsequently authorized hosted database and desktop tests. The photo update and actual save/reload test are complete. See [current acceptance results](../ss-live-acceptance-2026-12-03/README.md). The local-only exclusions below describe the earlier pass.

Date: December 2, 2026. Scope: SS only; Wordle excluded. Sonja explicitly requested desktop testing and then **Finish local work only**. Hosted schema changes, hosted acceptance and physical phones are outside this completion pass. Local implementation changes, not a release declaration.

Local app: [Game Room](http://127.0.0.1:3000/game-room). The development server was restarted after the configuration change and the route returned HTTP 200. The separately tested production preview is available on port 3040.

## Completed implementation

- Integrated the relevant merged Game Room/World Explorer work from main `1ce48af9` into the running checkout, including saved-avatar models, regional sketch stops and Antarctica. Kept the current inclusive dashboard, globe, North American scenery and local theme fixes. No branch reset, commit, push or deployment.
- SRS-615.1/615.2: shared instructions before and during play explain keyboard/touch controls, platforms, hearts, falls/hazards, checkpoints, optional collectibles, finish, retry, pause and saving. Opening pauses play; closing remains paused until explicit resume.
- SRS-619.7–619.9: retain the completed result; distinguish account confirmation from device fallback; disable Replay and next destination until confirmation; Retry Saving resubmits the same run ID and result without recording another attempt.
- SRS-622.6–622.10: protect return during unresolved saving; offer Stay/Stay and Retry and Leave Without Saving; automatically finish a pending return after confirmation. A nine-second deadline includes token refresh; repeated return actions do not reset it. Account switch/unmount aborts the old request, and an expired refresh cannot send a result later.
- SRS-627.6 and responsive accessibility: light/dark game-menu styling; scrollable instructions with larger body text, keyboard focus containment, and narrow-screen recovery choices. Scene artwork is not recolored by menu appearance.
- Requirements reconciled with the removed backdrop selector and replaced platform game. The original historical criteria are not misreported as passed.

- SRS-609.14–609.16: opt-in background removal uses a pinned local MediaPipe worker/model. Crop changes cancel stale processing; Save waits for the current result; failures offer Retry Processing, Choose Another Photograph, and Use Default Face. JPEG compatibility remains; transparent PNG storage is validated and owner-scoped. The new database migration passed local PostgreSQL tests and was not applied to the hosted project, as requested.
- Production build now uses `tsconfig.build.json` to type-check the application without archived previews or generated test tapes. This resolves the observed heap exhaustion; application type checking remains enabled.

## Verification

Desktop/local-only scope confirmed by Sonja. **2,142 distinct unit/API/database tests passed across 102 files** using the latest executed result per test, **74 browser scenarios passed**, and **6 solid-surface contrast page checks passed**. The production build and application type checks passed. The historical Melanesia-only snapshot audit is opt-in and was not marked passed. Full World Explorer coverage includes all 193 countries and Antarctica; this is automated evidence, not human release sign-off. See `verification-summary.json` for exact sources and the performance report. Earlier failed reports remain historical; passing targeted regressions supersede outdated assertions.

- Unit/API/database reports: see the exact source list in `verification-summary.json`. PGlite and HTTP mocks are isolated local evidence. `world-explorer-full.json` records the expanded run, followed by targeted current-requirement regressions.
- `browser-results.json`: production WorldExplorer/CountryRun React UI, simulated scene and HTTP failure adapters. Covers ambiguous saves, retry identity, malformed success, deadlines, pause and mobile/keyboard controls.
- `navigation/results.json`: real Next UI with isolated accounts; placement, unread totals, Create actions, focus restoration and mobile checks.
- `presence/results.json`: visibility persistence/retry, account switching, expiry, stale-data recovery and route cleanup with isolated account fixtures.
- `appearance/results.json`: automatic theme save/retry, navigation and fresh-context restoration, account switching and removed chooser.
- `participation/results.json`: calendar, account/day dismissal, simulated date change, forgiveness display, retry, game suppression and confirmed reward presentation.
- `avatar/results.json`: local image/camera fixtures, explicit photo save/retry, crop retention, restoration and denied-camera fallback.
- `contrast-dark/contrast.json` and `contrast-light/contrast.json`: visible text on resolvable solid backgrounds. This intentionally does not claim gradient/image-background contrast or complete assistive-technology acceptance.
- Signed-in local browser observed: account passport retained 40 explored countries; France started with the saved Cream knit avatar; instructions paused the actual scene at 0:13 and closing stayed paused; confirmed exit returned to the globe without changing completed-country count. No simulated finish was submitted to the hosted account.

## Outside the requested local-only completion scope

| Check | Why it is still open |
|---|---|
| Two separate real accounts: accepted-friend/block presence, unread arrival/read, avatar/preferences/passport isolation and restoration | Fixture accounts and database tests cannot establish hosted end-to-end behavior. No test messages were sent to other people. |
| Physical iPhone Safari and Android Chrome, real camera and screen-reader keyboard workflow | Desktop responsive emulation is not physical-device or assistive-technology evidence. |
| Actual account timezone midnight/week rollover, live at-risk dismissal and new daily reward | Simulated date changes cover logic, not an actual hosted rollover. |
| Formal SRS-NFR-63/64 acceptance | Local production measurements are in `performance/results.json`. Edge/headless/fixture measurements do not establish the proposed exact Chrome/live-account acceptance profile. |
| Full-country human visual/release acceptance | Automated route/scenery checks and six delayed-media checks are recorded. Keep country records TESTING until separate human/device/release gates are met. |
| Hosted transparent-photo migration | Local implementation and PostgreSQL tests are complete. `supabase/migrations/20261203010000_avatar_photo_transparency.sql` is ready but intentionally not applied to hosted data. |

Existing merged photo/RLS evidence is not replaced by this local pass. In particular, a schema rejection is not proof of row-level authorization. No hosted schema or security policy was changed.
