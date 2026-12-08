# Sonja SS desktop and hosted acceptance — December 3, 2026

Scope: Sonja's SS requirements; Wordle excluded. Sonja authorized the hosted photo update and desktop camera testing, then clarified that teammates' functionality must remain unchanged. App-wide dark-mode work is styling only. No commit, push or app deployment had been performed when these tests were recorded. Publication is tracked separately in the linked GitHub pull request.

## Hosted photo saving

- Applied the PNG compatibility change to the existing `public.socialu_avatar_photo(uuid,text,bigint,jsonb)` in the verified SocialU Supabase project `sfrpokisjlwgknxlzllu` through its SQL Editor.
- Inspected the live function first. It contains newer `insert_owned_avatar_face` and `read_selected_avatar_face` helpers; both were preserved. Only the extension validation and recorded MIME expression changed. The local migration now patches the installed definition and is safe to repeat, instead of overwriting newer ownership logic.
- Live read-only verification returned true for PNG support, PNG MIME handling, preservation of both ownership helpers, denial of function execution to anon/authenticated, and service_role execution. The media bucket was observed private. These checks do not substitute for a two-account browser authorization test.
- In Sonja's signed-in local UI, selected the existing public test portrait, enabled background removal, explicitly saved, observed Photograph saved, reloaded, and visually verified the restored portrait. No camera photograph was uploaded. Selected Natural afterward; observed Avatar saved, and later reloads showed the original Cream knit / Natural avatar.
- The public test image's private stored asset remains in the account's photo history; it is no longer selected. No permanent cleanup was attempted.
- Focused photo/API/database regression: 18 tests passed across three files in the preceding execution, including JPEG compatibility, PNG ownership checks, restricted execution, and migration idempotence.

## Camera and keyboard acceptance

- `camera-regression/results.json`: 13 scenarios passed with no browser errors. This uses isolated API fixtures and a synthetic camera; it verifies capture/cropping, explicit saving, failure/retry, discard, pending-permission cancellation, 15-second timeout, late-stream termination, and successful retry.
- Retried the actual desktop browser. The pending-permission editor showed Cancel Camera; waiting recovered with the expected timeout message. Located the native localhost camera prompt and selected Allow this time under Sonja's authorization. Retrying produced Camera access is unavailable or was denied, and file selection remained available.
- Physical capture is NOT passed. Windows device inventory exposed Camera AI Effect Opt-in, but this check did not identify an actual capture device. The separate Windows Camera attempt did not produce a verifiable camera feed. Closed that app and retried SocialU with no competing Camera window; access remained unavailable and the fallback remained usable. Do not treat the synthetic capture as hardware acceptance.
- World Explorer Instructions received focus on Close dialog, Tab remained within the dialog, Escape closed it, and focus returned to Instructions. This is actual keyboard/accessible-tree evidence, not an audible screen-reader test.

## Live account and participation checks

- Light appearance saved and remained selected after full reload; restored Dark afterward.
- DormSpace authenticated, joined the hall as sonjasef, and opened the account's existing room. This was an observation through existing functionality; no DormSpace implementation was edited.
- Entering the room qualified today's participation: shared balance changed 60 -> 70, shared streak 3 -> 4 days, calendar December 3 became Played, and the UI reported +10 points earned today. A later full reload retained 70 points / 4 days / Qualified today. This is a real daily reward, not a fabricated result or timestamp.
- World Explorer restored the interactive globe, account passport, 40 of 193 countries explored, and latest France stamp. No synthetic country completion was submitted to the live account.
- These observations establish this account's persistence, not two-account isolation or a continuously observed midnight/week boundary.

## App-wide dark-mode styling

The two dark reports cover 14 valid screens: Home, Events, Messages, Profile, Friends, Game Room, Customize Screen, Edit Profile, Create Event, Notifications, Account Security, Login Activity, Profile Settings and Decorate Profile. They reported no page errors or failing checked solid-surface text contrast. The initial report also includes `/events/new`; exclude that extra entry from acceptance because the actual creation route is `/events/create`, separately verified. Corrected the harness default to use the real creation route.

Visual inspection found a faint default-avatar icon on a pale background in the profile decorator. Added one Dark-only CSS rule in `profile-decorator.module.css` pairing a dark green placeholder background with a light icon. No component logic, event handler, form behavior, data operation or teammate game functionality changed during this pass. Theme artwork and actual uploaded photos retain their colors. The Light comparison exposed six pre-existing low-contrast descriptions/tab labels in the same preview; a separate Light-only CSS color rule corrects them. Dark and Light final retests both passed with no checked contrast failures or page errors. Screenshots were visually inspected. The initial failing Light report is retained as historical evidence.

Application type checking (`npx tsc -p tsconfig.build.json --noEmit`) passed after the camera changes. Automated contrast checks intentionally exclude gradients, images, translucent composites and disabled controls; screenshot inspection is additional evidence, not a full accessibility certification.

## Remaining acceptance limits

| Check | Current boundary |
|---|---|
| Real physical-camera capture | Access was allowed, but no working capture stream was available in this desktop session. |
| Two real test accounts | Test usernames/sign-ins have not been supplied. Accepted-friend/block visibility, cross-account restoration/isolation and unread arrival/read remain unverified live. No messages were sent to other people. |
| Midnight/week transition | New-day qualification and persistence passed; continuous boundary/weekly forgiveness acceptance remains open. Existing isolated date-transition tests remain valid separately. |
| Screen reader / physical phones | Keyboard focus passed; audible screen reader and physical iPhone/Android checks were not performed. Sonja requested desktop testing. |
| Exact proposed NFR profile | Prior production Edge measurements passed; the exact Chrome/device/network/live-account profile was not performed. |
| All-country human sign-off | Existing automated country route/scenery evidence is retained. No claim of manual completion/visual approval of all 193 countries. |

Do not mark every SRS fully Done from this report. The implementation, database compatibility and several real-account acceptance gaps are closed; the explicit limits above remain.
