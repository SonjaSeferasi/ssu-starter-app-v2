# Addendum — three Chat clauses under existing requirements (LP)

**Status: FOLDED IN on 11 December 2026.** The clauses below are now in `SocialU_SRS_Editable.md`, with
their coverage rows in Appendix E and one entry in the Appendix C revision record. The text there is this
text, unchanged. This file is kept because the approved document holds the requirements and this one holds
the reasoning that produced them -- deleting it would lose the argument and keep only the conclusion.

Folded in at the owner's direction (LP). The repository holds no separate record of a team acceptance
decision; the Appendix C entry is the authority for the clauses being in the approved document.

The line below is what this file said until then, kept so that the sequence is legible:

> **Status: PROPOSED. Not part of the approved SocialU SRS. All three clauses below are NEW.**

> Kept as its own file for the same reason the UR-214 and UR-215 addenda are: `SocialU_SRS_Editable.md` is
> the approved requirement set, and writing an unapproved clause into it would make it look approved. Fold
> these in — and extend the traceability rows — only once the team accepts them.

**What makes this file different from the other two addenda.** UR-214 and UR-215 each propose a new user
requirement. These three do not. Each extends a requirement that is already approved — UR-201, UR-211 and
UR-212 — with one clause describing behaviour the approved clauses do not reach. The user requirements
themselves are unchanged, and nothing here contradicts an approved clause.

**Why the file exists at all.** All three were written as proposed clauses on their cards, built, reviewed
and merged, and each is cited by name in the code: `SRS-201.22` in six files, `SRS-211.10` in five,
`SRS-212.10` in two. What never happened is this file. So the codebase has been pointing at three
requirements that are written down nowhere, and `documentation/chat-traceability-enforced-elsewhere.md`
notes in passing that "SRS-211.10 [is a] separate proposed addition, all built, all cited directly" without
saying where it could be read. This collects the text that already existed on the cards; it invents
nothing.

---

## SRS-201.22, LP — Take a photo inside Chat, without leaving for the device's camera app

> When a student chooses to take a photo for a message and the browser can open a camera, the system shall
> show a live camera preview inside Chat with a control to capture a frame, and shall put the captured
> photo in the composer as though it had been chosen from the device.

Traces to: UR-201 (existing).

**Built** — GitHub #1543, PR #1544, merged. `app/messages/message-camera.tsx`, `lib/chat-camera.ts`,
`app/messages/[conversationId]/page.tsx`, `app/messages/messages.module.css`. No migration: a captured
frame is an ordinary photo by the time it reaches the server.

This is not a restatement of SRS-201.19 and SRS-201.20, which are approved and describe opening the
*device's* camera. Those rest on SRS-201.6's `<input type="file" capture="environment">`, and `capture` is
only a hint to mobile browsers to launch the operating system's camera app. A laptop ignores it entirely
and shows a file picker — so on a laptop the "Take a photo" control could not take a photo, only ask for
one that already existed. Opening a camera *in the page* needs `getUserMedia`: a live `<video>`, a shutter,
a frame drawn to a canvas and encoded as a `File`. That is a different mechanism with a different outcome,
which is why it is its own clause rather than a correction to SRS-201.19.

The captured frame is judged by exactly the same rules as a chosen file (`PHOTO_MIME_TYPES`,
`PHOTO_MAX_BYTES`); there is deliberately no second validation path. Where a camera cannot be opened —
permission refused, no camera, an insecure connection, a browser without `getUserMedia` — the student is
told plainly and the file input still works, so the feature degrades rather than dead-ends.

The requirement that mattered most in review is one the clause does not state and the acceptance criteria
do: **the camera stops when it is no longer needed** — after a capture, on cancel, when the composer
unmounts, when the student moves to another conversation, and when a stream arrives after the camera has
already been closed. A camera light left on in a chat app is a trust failure rather than a cosmetic one.

Evidence: `documentation/evidence/srs-201.22-camera-open-in-chat.png`.
Tests: `__tests__/chat-camera-in-page.test.ts`, `__tests__/chat-photo-camera.test.ts`.

Recorded as a decision rather than an accident: `components/snipe/snipe-camera.tsx` (SRS-510.2) and
`components/game-room/photo-face-editor.tsx` (SRS-608/609) already use `getUserMedia`, so Chat's is a
third. Extracting one shared camera would be better code, but it would mean editing two other people's
features, which makes it a coordination point rather than something to do unilaterally.

---

## SRS-211.10, LP — Update a private read receipt without reopening the conversation

> When the recipient of a private message reads it, the system shall tell the sender it has been read while
> the sender has the conversation open, without the sender reloading, leaving or reopening it.

Traces to: UR-211 (existing).

**Built** — GitHub #1531, PR #1532, merged. `20261204120000_chat_live_read_receipt.sql`,
`lib/realtime-client.ts`, `app/messages/[conversationId]/page.tsx`.

SRS-211.8 already gives a private message a read receipt, and SRS-211.6 and SRS-211.7 already mark messages
read at the right moments — the rows are written as soon as the recipient looks. The gap was that nobody
told the sender. `socialu_mark_conversation_read` made no `realtime.send` call at all, and Chat's five
broadcasts (`message_created`, `conversation_updated`, `group_invitation_created`, `reaction_updated`,
`message_deleted`) did not include a read. So the receipt sat on `Sent` until the sender navigated away and
came back, at which point it said `Read`. SRS-211.8 was satisfied only in the sense of "eventually, if you
leave and return", which is not being told.

`lib/realtime-client.ts` had even written down the reasoning that left the gap: a live event never carries
a read, "because a message that has only just arrived has not been read yet and the sender is told by the
next load". That is correct for a message that has just arrived and was never extended to the other
moment — a message read later, while its sender is still sitting in the conversation.

Three limits are part of the clause rather than details of it. **No group conversation ever broadcasts a
read**, because SRS-211.9 refuses per-recipient group receipts and a live event must not leak what the
history withholds. A sender is told only about **their own** messages. And the receipt still says *whether*,
never *when* — `read_at` stays unexposed, as SRS-211.8 requires.

Worth recording because it was found only by using the app: the first implementation broadcast to a topic
nobody was listening on. `20261117010000_realtime_session_revocation.sql` (SRS-107.8) routes every
student-topic producer through `socialu.send_to_active_sessions`, which fans `student:<uid>` out to the
`session:<uid>:<session_id>` topics a browser actually subscribes to. It rewrote the producers that existed
when it ran; anything written afterwards has to call that wrapper itself. This one did not, so the event
was produced and delivered to nobody — fixed in `45e17c9`.

Evidence: `documentation/evidence/srs-211.10-receipt-updates-live.png`.
Tests: `__tests__/chat-live-read-receipt.test.ts`, `__tests__/chat-mark-read-while-viewing.test.ts`,
`__tests__/database/live-read-receipt.test.ts`.

---

## SRS-212.10, LP — Recover live updates when the channel's token expires

> When the live-update channel stops because the access token it opened with is no longer valid, the system
> shall re-authenticate with a current token and resubscribe, without the student reloading or leaving Chat.

Traces to: UR-212 (existing).

**Built** — GitHub #1538, PR #1539, merged. `lib/realtime-client.ts`. No migration and no schema change:
the fault was entirely in how the client held its token.

Found by using the app: the conversation header read "Live updates paused" after a long session, and never
cleared on its own. The label itself is deliberate — the header is meant to show when live updates are not
arriving rather than pretend they are — but what it reported should not happen during ordinary use.

The two halves of the app used different tokens. Ordinary requests go through `accessToken()`, which renews
within sixty seconds of `expires_at`. The live channel went through `storedAccessToken()`, which reads
storage and returns what it finds. `supabase.realtime.setAuth(token)` was called exactly once, when the
channel opened: no refresh, no `onAuthStateChange`, no `TOKEN_REFRESHED` handler. So the channel stayed
pinned to the token it started with while every fetch quietly rolled onto newer ones, and when that token
expired the server dropped the connection.

Nothing recovered it. There was no reconnect on error, and moving between conversations did not help
because `subscribeToChat` reuses an existing channel whenever the user id matches — so it reported the dead
channel's stale status. Only leaving Chat entirely or reloading fixed it.

What stops that becoming a different bug: retries back off, so a browser that is genuinely offline does not
spin; a successful resubscribe resets the backoff; a genuinely gone session stops and says `signed-out`
rather than retrying forever; the student keeps seeing the warning while retrying rather than a false
`live`; and a superseded channel never resurrects itself.

This clause is the reason SRS-211.10 can be relied on. Everything riding the channel stops when it dies —
messages arriving live, reactions, group renames, invitations, and the read receipt — and a dead channel
makes SRS-211.10 look like exactly the bug it fixed, with a different cause.

Tests: `__tests__/chat-live-channel-reconnect.test.ts`.

**No screenshot.** Unlike the other two clauses here, this one has no evidence image. Its symptom is a
header that stops saying "Live updates paused" after an hours-long session, which is awkward to photograph
honestly — a staged one would prove nothing that the test does not. Recorded as a gap rather than left to
be noticed.

---

## Folding these in

**Done on 11 December 2026.** Three things changed in `SocialU_SRS_Editable.md`, exactly as written here:
each clause was added under its existing requirement, the coverage rows moved to `SRS-201.22`,
`SRS-211.10` and `SRS-212.10`, and the revision log gained an entry. No user requirement text changed and
no approved clause was edited.

> If the team accepts them, three things change in `SocialU_SRS_Editable.md`: each clause is added under
> its existing requirement, the traceability rows move to `SRS-201.22`, `SRS-211.10` and `SRS-212.10`, and
> the revision log gains an entry. No user requirement text changes, and no approved clause is edited.

The lesson worth keeping either way is how all three came to be written down nowhere: each clause was
authored on its card, and the card was closed by a PR that shipped the code. Nothing in that sequence ever
produces the document. SRS-201.21 drifted the same way — added by a feature commit that updated neither the
traceability row nor the revision log, which is what #1643 had to repair.

**Two more, found while writing this and not fixed here.** `srs-ur-214-addendum.md` carries SRS-214.1 to
SRS-214.3, but SRS-214.4 (#1510, "Set presence visibility from Chat") and SRS-214.5 (#1516, "Show a
friend's status under their name in the conversation header") are closed, merged and cited in code while
appearing in no document — `documentation/chat-traceability-enforced-elsewhere.md` already refers to
"UR-214 (SRS-214.1 to 214.5)" as though all five were written down. They belong in the UR-214 addendum
rather than this file, so they were recorded here and left alone.

*(Closed on 2026-12-11: both clauses were written into `srs-ur-214-addendum.md`, which carries SRS-214.1
to SRS-214.5, and later the same day all five were folded into `SocialU_SRS_Editable.md` under a new
UR-214. The line quoted above is accurate for the first time. This note is kept because how the two came
to be missing is the part worth remembering.)*
