# DormSpace audio

## Current scope — 8 December 2026
Room owners can upload, replace or remove one private MP3 up to 20 MiB. Listeners explicitly opt in, loop the track locally and control their own volume. Access is rechecked every five seconds. The soundtrack stops on exit, session change or failed access checks. Synchronized playheads and a built-in music catalog are deferred.

Room and same-university DormHall voice have admission, listen-only joining, explicit microphone enable, mute/roster, renewable leases and managed cleanup in source. The four production Vercel voice variable names were present during the December 8 metadata check; values were not decrypted. This establishes variable presence only, not correct values, deployed migrations, actual provider privacy or working hosted audio.

Hosted integration evidence remains open in #1585, linked to release parent #1249. Provider transport/retention acceptance stays in #1163. Follow the deployment and verification notes below; do not mark hosted acceptance complete from source or variable presence alone.

## Voice deployment

1. Apply the DormSpace 3D directory and `20261106075900_dormspace_voice.sql` migrations to the environment's database.
2. Set `DORMSPACE_VOICE_URL`, `DORMSPACE_VOICE_API_KEY`, `DORMSPACE_VOICE_API_SECRET` and a separate random `DORMSPACE_VOICE_SWEEP_SECRET` of at least 32 characters on the app server. Production uses a dedicated LiveKit Cloud project at its `wss://…livekit.cloud` endpoint so participant removal also revokes media tokens. Loopback LiveKit development servers are supported in development.
3. Keep recording, egress and agent integrations off in the provider project. The app requests microphone-only publish permission and uses encrypted WebRTC transport. Neither the app nor the configured project records or transcribes voice.
4. Apply `20261116054535_dormspace_voice_managed_cleanup.sql`. Store the same sweep secret in Supabase Vault under `dormspace_voice_sweep_secret`. The managed five-second Cron job calls the app only while voice leases exist; successful sweeps acknowledge expired leases, and the health row records queue and success times. Monitor job failures and health. No laptop worker is required for production. The old worker script is a manual development fallback only. Keep both secrets out of browser-exposed settings.

Joining reserves one voice seat against the current authenticated DormSpace presence. The browser checks access about every five seconds while joined. Each successful check renews a 15-second lease. The worker removes expired, unauthorized and blocked sessions from the provider, including when a browser disappears without sending Leave. Media admission tokens expire after 20 seconds. There is no background microphone capture on entry, reconnect or location change. Sign-out, leave, denied access and a disconnected transport release capture and playback.

The implementation includes separate SRS review branches under `impl/srs-531.*`. These are stacked on the 3D block-style branch and audio SRS. Existing Product Backlog links above remain the source of task tracking.

For local integration tests, use a loopback LiveKit server in development mode, set the same four development variables, and run the existing DormSpace browser harness with `DORMSPACE_VOICE_TEST=1` and the test name `streams voice`. The test uses a disposable database, synthetic students and a browser-generated test tone.

## Voice verification

- The disposable database test verified same-school hall sharing, different-school isolation, server-derived room scope, current friendship, blocked users, mismatched connection IDs and expiry.
- API tests verified room-scoped microphone-only grants, session-bound control tickets, and provider eviction during checks and sweeps.
- Two Chromium clients using the production media adapter and a local LiveKit server verified real audio playback after explicit enable, local mute, microphone track release and roster departure.
- The full signed-in 3D browser scenario timed out during local route and scene startup before reaching voice. Hosted configuration and acceptance are pending.

## Personal soundtrack release update — 16 November 2026
Each room owner can upload, replace or remove one MP3 up to 20 MiB. Tracks live in the private `dormspace-music` Storage bucket. The server checks the actual MP3 header and verifies current room presence and access before issuing a 30-second playback link. The listener explicitly fetches the track, loops it locally, controls volume, and revalidates access every five seconds. Audio is released on exit, session changes, changed tracks or failed checks. No music is forced on visitors. A shared synchronized playhead and built-in catalog are deferred by DP’s decision.

Issues #1247–#1253 record the integrated default, legacy routes, hosted voice, level rewards and soundtrack work. Do not report hosted voice acceptance complete until LiveKit configuration and the managed sweep have been verified.
