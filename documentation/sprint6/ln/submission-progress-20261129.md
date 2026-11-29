# Sprint 6 submission progress - Linh Nguyen

This is an honest progress packet. It is not a claim that unfinished items satisfy the full assignment. Individual attendance and a personal live test demonstration are still required.

## Canvas links

- Team Project: https://github.com/users/SonjaSeferasi/projects/2
- RLS card: https://github.com/SonjaSeferasi/ssu-starter-app-v2/issues/1432
- Merged RLS PR: https://github.com/SonjaSeferasi/ssu-starter-app-v2/pull/1437
- RLS rules/before/catalog/after evidence: https://github.com/SonjaSeferasi/ssu-starter-app-v2/issues/1432#issuecomment-7240592486
- Local app save-and-refresh evidence against the RLS test project: https://github.com/SonjaSeferasi/ssu-starter-app-v2/issues/1432#issuecomment-7252779060
- Login location continuation: https://github.com/SonjaSeferasi/ssu-starter-app-v2/issues/878
- Earlier merged location PR: https://github.com/SonjaSeferasi/ssu-starter-app-v2/pull/1068
- New personal hosted sign-in evidence: https://github.com/SonjaSeferasi/ssu-starter-app-v2/issues/878#issuecomment-7251196815
- Logout confirmation SRS: https://github.com/SonjaSeferasi/ssu-starter-app-v2/issues/1438
- Confirmation branch: https://github.com/SonjaSeferasi/ssu-starter-app-v2/tree/srs-108.1-logout-confirmation
- Confirmation screenshot: https://github.com/SonjaSeferasi/ssu-starter-app-v2/issues/1438#issuecomment-7253062301
- Cancel logout SRS: https://github.com/SonjaSeferasi/ssu-starter-app-v2/issues/1439
- Cancel branch: https://github.com/SonjaSeferasi/ssu-starter-app-v2/tree/srs-108.3-cancel-logout
- Modal screenshot and personal cancellation report: https://github.com/SonjaSeferasi/ssu-starter-app-v2/issues/1439#issuecomment-7253043071
- Logout test provenance and latest compile result: [logout-personal-results.md](logout-personal-results.md)

## What I completed

I secured the instructor-approved real table socialu.student_profiles. I personally ran the same anon-key security tests: 9 failed and 3 passed before applying SQL; all 12 passed afterward. The rules, SQL catalog and test screenshots are attached to #1432. I personally checked biography saving and persistence after refresh in the isolated app connected to that secured disposable project. The server profile routes use privileged access, so the anon-key attack suite remains the evidence of RLS enforcement. SQL was merged through #1437; that does not automatically install it in shared production.

I completed the outstanding hosted acceptance evidence for previously merged SRS-107.5. The screenshot of my new November 29 login shows Boston, MA, US - Approximate and an older unavailable-location entry. Tasks #1048-#1051 and parent #878 were confirmed closed. Earlier location code and validation are not claimed as newly implemented this sprint.

For new SRS-108.1 and SRS-108.3, I created parent cards #1438/#1439 before implementation. The two SRS-named branches were also created before coding. The agent assisted with code and test definitions. I personally ran 8 unit checks and 3 browser regressions, all passing, twice. The browser suite uses controlled API fixtures and does not prove hosted provider-session revocation. I supplied a real confirmation screenshot and reported continued access after Cancel and refresh. The agent separately completed successful static type checking and production compilation; that is not a personal test execution.

## Remaining before these new SRS cards are Done

- Create the actual task sub-issues, assign them to me and attach to their parent cards. Parent descriptions contain planned task lists but those lists are not actual sub-issues. No earlier task-creation history is invented.
- Confirm the new SRS cards/tasks are on the team Project and update current statuses honestly.
- Add the post-Cancel protected-page screenshot and the actual intentional confirmed-logout result; no such screenshot/result is invented.
- Create the confirmation PR against main. Create the Cancel PR against the confirmation branch, then retarget to main after the dependency merges. Add the real task-closing references.
- Review and merge both PRs through GitHub; add both merged PR links to the cards and this submission.
- Attend demo day and personally run/explain the RLS tests from one integrated code base.

GitHub reads and ordinary branch pushes work, but the connector returned 403 Resource not accessible by integration for issue and PR creation. Browser control has a local runtime startup failure. Therefore external task/PR/board actions are not represented as completed. #506/#511 friend-request delivery remains incomplete/deferred and is not counted as Done.
