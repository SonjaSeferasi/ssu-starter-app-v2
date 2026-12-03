# Sonja publication — December 3, 2026

This isolated branch starts from shared main `0a4e918c`. It contains Sonja's new Game Room, World Explorer, photographic-avatar and appearance changes, plus curated acceptance evidence. Work already merged into main, including the globe, regional models and shared avatar rig, is retained without being attributed as new implementation here. Wordle is excluded.

Teammate functionality is unchanged. Shared-screen edits are CSS/colors; feed TSX edits were verified by normalizing color classes and comparing the remaining lines. Current event invitation/cancellation and message GIF-picker additions are preserved. The SRS document diff changes only Sonja's scope note and removed backdrop requirement. Shared package versions and security test scripts are retained.

## Evidence

- [December 2 implementation and 2,142 recorded automated checks](../ss-completion-2026-12-02/README.md)
- [December 3 live database/account and desktop evidence](../ss-live-acceptance-2026-12-03/README.md)
- [Publication scope audit](scope-audit.json)
- [Publication application type check: passed](typecheck.txt)

Fresh publication verification: **90 tests passed across 13 files**, with zero failures or skips; see [focused-tests.json](focused-tests.json). This covers photo API/database and mask behavior, dashboard/cards/banner, completion save and return recovery, North American scenery, account progress and level completion. Application type checking also passed. Historical results above retain their original scope. The initial unrestricted worker run was stopped for desktop resource pressure; the broad two-worker run was also stopped after excessive runtime. Neither interrupted run is counted as passed. No fresh production build is claimed for this publication snapshot.

Original test reports and screenshots are retained, including historical failed attempts that are superseded by the explicitly named passing reruns. Generated frame dumps, temporary archives, credentials and unrelated coursework are excluded. No app deployment or merge to main is performed. Acceptance remains open for physical camera, two real accounts, boundary observation, physical devices/screen reader, exact proposed NFR profile and all-country human review.

## GitHub publication

- Draft review: [PR #1478](https://github.com/SonjaSeferasi/ssu-starter-app-v2/pull/1478).
- [Acceptance tracker #1475](https://github.com/SonjaSeferasi/ssu-starter-app-v2/issues/1475).
- [Photo backgrounds #1476](https://github.com/SonjaSeferasi/ssu-starter-app-v2/issues/1476).
- [Instructions #1477](https://github.com/SonjaSeferasi/ssu-starter-app-v2/issues/1477).

All three new cards are assigned to Sonja and added to the SocialU project as In review. Existing related SS cards receive linked evidence without modifying their prior acceptance history.
