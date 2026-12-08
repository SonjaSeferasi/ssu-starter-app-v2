# Presence and World Explorer RLS evidence

The migration covers `game_presence_preferences`, `game_presence_sessions`, `world_explorer_destinations`, `world_explorer_progress`, and `world_explorer_runs`. The public RPC signatures and server-only grants stay in place. The existing RPCs resolve the verified account, and the presence RPC also determines the eligible friends. Two private helpers receive that server-derived context and perform the five tables' SQL under restricted `NOLOGIN`, `NOBYPASSRLS` roles. The migration does not change other tables or their grants.

The [isolated PostgreSQL fixture output](fixture-results.txt) records 13 installed policies, two restricted helper owners, presence filtering and expiry, and account-scoped World Explorer persistence and replay handling. Rolling back the removal of each feature's INSERT policy demonstrated that the existing service RPC actually reaches RLS-controlled writes in the fixture. This is fixture evidence. It does not demonstrate production installation, a live two-account retest, or an anon-key before-and-after run.

Run `node __tests__/security/presence-explorer-rls.fixture.mjs` from the repository root with `@electric-sql/pglite` available. Set `SOCIALU_PGLITE_MODULE` to its JavaScript module's absolute path if using an existing installation outside the repository.
