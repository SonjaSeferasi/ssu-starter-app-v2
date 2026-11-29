# SRS-108.3 - cancel logout

Parent #1439, traces to UR-108. Branch `srs-108.3-cancel-logout` was created before changes, then advanced to the shared SRS-108.1 implementation. It adds the explicit Cancel action with initial focus and an Escape handler. Both dismiss without touching tokens, remembered state, the API or the current URL. A confirmed request in flight cannot be cancelled, because server revocation might already be committed; both actions are disabled and a ref also prevents double submission. Server-side local-session revocation and database storage are reused; cancellation needs no SQL change.

This branch depends on `srs-108.1-logout-confirmation` (#1438). Review its PR against that branch first; after the dependency merges, retarget this PR to main. Only close #1439 and its actual task issues when personal acceptance is recorded.

Prepared browser regressions exercise the real Profile Settings page with mocked API/session fixtures, not live users or provider sessions. They cover Cancel, Escape, focus, storage preservation, reload, failed requests and pending confirmed requests. No test or browser execution by the agent is claimed. Linh must personally run, with the local app already started:

```sh
npx vitest run __tests__/profile-logout.test.ts
npx playwright test --config playwright.logout.config.ts
```

For genuine running-app evidence, use the disposable account at http://127.0.0.1:3116/profile/settings. Open Log out, capture the modal with Cancel and Log out. Choose Cancel, then refresh and open another protected page to confirm the session remains active. Record the actual result on #1439. Test Escape as well. Confirm logout only when ready to sign in again. Attach the actual confirmation screenshot to #1438 and the post-cancel protected-page screenshot to #1439. Do not substitute mock-test screenshots for live acceptance.

Status: code and test definitions prepared; personal runs, genuine screenshots, actual GitHub task sub-issues, board placement, review and merges still pending.

## Preparation checks

The agent ran whitespace/static type checks only, not tests or a production build. `git diff --check` passed. Full `tsc --noEmit --incremental false` remains blocked by six diagnostics in the unchanged database tests `open-event-invitations.test.ts` and `participation-calendar.test.ts`; no diagnostic remains in the new logout implementation or prepared tests. The locally missing declared Playwright/HEIC packages were installed in an isolated dependency overlay, and Chromium was downloaded without launching a test. These local setup changes are not committed dependencies or acceptance evidence.

Both implementation branches were published. GitHub rejected draft PR creation with `403 Resource not accessible by integration`. A local helper in Downloads/Sprint6-LN/logout-next-steps.html provides prefilled actual task-issue and draft PR forms. It does not create issues automatically, establish sub-issue relationships or claim completion. The parent issues were present before implementation; their planned task lists still need actual sub-issues.
