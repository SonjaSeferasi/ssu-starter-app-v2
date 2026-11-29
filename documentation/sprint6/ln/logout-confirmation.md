# SRS-108.1 - logout confirmation

Parent: #1438. Traces to UR-108. Branch `srs-108.1-logout-confirmation` was created before code changes on November 29, 2026. This uses the existing logout API and Supabase local-session revocation; no new table or SQL is needed. The trigger opens a native, labelled modal before any logout request. Only confirmation invokes the endpoint. Local session data is cleared after acknowledgement, and failed requests remain retryable instead of silently claiming successful logout.

The next SRS-108.3 increment on its own pre-created branch adds an explicit Cancel control and safe Escape cancellation. Until that increment is present the native dialog can be dismissed with Escape.

Prepared automated checks cover initial closed rendering, endpoint acknowledgement, delayed response, malformed responses, network failure and stale local credentials. They mock transport/session storage; they are not hosted acceptance or an RLS execution. The agent has NOT run these tests, a build, or browser acceptance. Linh must personally execute:

```sh
npx vitest run __tests__/profile-logout.test.ts
```

In the running app, open Profile Settings, select Log out, and verify a confirmation appears while the session remains active. Capture a genuine screenshot before confirming. Confirm only on a disposable session, then verify the login page and denial of authenticated access. Check failure feedback with the browser offline. Do not claim the check passed until performed.

The parent card contains planned task titles; actual GitHub task sub-issues and board placement are still required. They have not been created by the agent because GitHub writes return 403. PR and acceptance remain pending; do not mark Done or merge until those requirements are complete.
