# December 3 photo RLS correction

[Correction card #1481](https://github.com/SonjaSeferasi/ssu-starter-app-v2/issues/1481) records the ownership rules written before the corrective SQL. The local branch `rls-avatar-photo-faces-public-auth-uid` starts at `3fbd1044`, the merge of [PR #1478](https://github.com/SonjaSeferasi/ssu-starter-app-v2/pull/1478).

The [SQL review candidate](../../../supabase/rls-avatar-photo-faces-public-review.sql) moves the existing table to `public`, preserves existing photo IDs and foreign keys, and compares `owner_auth_id` with `auth.uid()`. The existing photo RPC still performs explicit Save and restore. Only the restricted backend role can select or insert photo rows. Direct browser table access remains disabled. This keeps the assignment's public schema and UUID ownership correction separate from any decision to change the app's API exposure.

The SQL is outside the automatic migration directory. It has been exercised only against generated records in an in-memory PostgreSQL database. No Docker commands were used for this verification. The hosted database was not changed.

Five focused test files passed, with 23 tests passing and one optional local-app smoke test skipped. The new fixture verified migration reapplication, preservation of an existing PNG photo selection, saving a second photo, owner-only reads, and no direct table grants for browser or service roles. The existing route, database, server, and private-table policy tests also ran.

## Hosted Supabase check, December 3

A read-only SQL Editor check on SocialU production reported PostgreSQL 17.6. `socialu.avatar_photo_faces` exists with RLS enabled. The policy inventory lists `avatar_face_read_selected_owned` (SELECT) and `avatar_face_insert_owned` (INSERT). The existing read helper was present. `public.avatar_photo_faces` did not exist at the time of this check. The public-schema correction stays a review candidate because the direct anon-key grading scenario requires a different API exposure model from the current app.

## Submission status

PR #1478 is merged. Use the six original merged SRS PRs and the team Project links from the Sprint 6 report. Include #1379 and merged PR #1450 as the original hosted RLS evidence, and #1481 for the new correction and local regression test. The course's paired anonymous-key API screenshots and exact public-schema hosted requirement remain outstanding. The earlier issue and its screenshots remain historical evidence. GitHub board history should retain its original dates. Personal attendance and the integrated demo remain required.
