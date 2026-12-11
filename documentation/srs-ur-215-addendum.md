# Addendum — UR-215, LP: saying something without typing it

**Status: FOLDED IN on 11 December 2026.** The clauses below are now in `SocialU_SRS_Editable.md`, with
their coverage rows in Appendix E and one entry in the Appendix C revision record. The text there is this
text, unchanged. This file is kept because the approved document holds the requirements and this one holds
the reasoning that produced them -- deleting it would lose the argument and keep only the conclusion.

Folded in at the owner's direction (LP). The repository holds no separate record of a team acceptance
decision; the Appendix C entry is the authority for the clauses being in the approved document.

The line below is what this file said until then, kept so that the sequence is legible:

> **Status: PROPOSED. Not part of the approved SocialU SRS. Every requirement below is NEW.**

> Kept as its own file on purpose, exactly as the UR-214 addendum is. `SocialU_SRS_Editable.md` is the
> approved requirement set, and writing an unapproved requirement into it would make it look approved. Fold
> this in — and add the traceability rows — only once the team accepts it.

## UR-215, LP — Send a voice message

> As a student, I want to record a short spoken message in a conversation and play back the ones I receive,
> so that I can say something quickly without typing it.

## A note on the numbering

This started as eighteen clauses. Building the first two showed that six of them could not be built apart
from a neighbour: you cannot open a microphone without choosing a format, or without saying something when
it fails, and you cannot limit a recording's length without timing it. Each SRS item gets one branch and
one pull request, so a clause that cannot stand alone makes that impossible to honour.

Six were therefore combined into the clause they belong to. **The survivors keep their original numbers**
— renumbering would break every reference already written into commits, pull requests and cards. Gaps in
the sequence (215.3, 215.6, 215.9, 215.14, 215.16, 215.17) are deliberate and recorded here.

| absorbed | into | because |
|---|---|---|
| SRS-215.3, formats | **SRS-215.1** | the policy rows *are* the accepted formats |
| SRS-215.6, elapsed time | **SRS-215.2** | a duration limit needs a timer to exist |
| SRS-215.9, no microphone | **SRS-215.5** | you cannot open a device without handling refusal |
| SRS-215.14, duration · SRS-215.17, one at a time | **SRS-215.13** | one player, one card |
| SRS-215.16, seek | **SRS-215.15** | you move along the waveform |

Twelve clauses remain.

---

## Storage and policy

### SRS-215.1, LP — Store a voice recording under a rule of its own, in the formats browsers produce
> When a student sends a voice message, the system shall store the recording under a storage rule of its
> own, separate from the image upload policy, accepting the recording formats produced by the browsers
> SocialU supports and refusing any other.

**Built** — GitHub #1548, merged. `20261207120000_chat_voice_storage_policy.sql`.

`upload_policies.mime_type` carried `CHECK (mime_type LIKE 'image/%')`, and that table is shared by the
profile, avatar, post, snipe and chat contexts. `media_assets` has a foreign key into it, so audio that is
not there cannot be a media asset at all — and voice would then need its own ownership check, its own
signed link and its own deletion, which SRS-215.4 and SRS-215.18 both say not to build. Two CHECKs widened
instead, additively.

The formats are the absorbed SRS-215.3: `audio/webm`, `audio/mp4`, `audio/ogg`. MediaRecorder gives
WebM/Opus in Chrome and Firefox and MP4 in Safari, so naming one would work in one browser and fail in the
other. The client half — refusing to record anything the policy does not hold — landed with SRS-215.5,
which is why the two are now one clause.

The server half landed with SRS-215.10's route, as this note used to say it still would: the upload is
refused unless the bytes actually look like the format they claim (`isVoiceBytes`), which is the check a
client cannot be trusted to make about itself.

### SRS-215.2, LP — Show how long a recording has been running, and refuse one that is too long
> While a recording is being made, the system shall show how long it has been running; and it shall refuse
> a recording longer than the permitted duration or larger than the permitted size, telling the student
> which limit was exceeded.

**Built** — GitHub #1549, merged. `lib/chat-voice.ts`, `app/messages/message-recorder.tsx`.

Absorbs the former SRS-215.6. The elapsed time is not decoration: without it a student cannot judge the
limit until it refuses them, and a microphone with no visible timer is one you can forget is open.

Two limits, enforced two ways, because they fail differently. The duration is refused by never producing
a recording longer than it — at 2:00 the recorder stops itself. The size can only be known after
encoding, so it is judged on the finished blob. Each says which limit it was.

The clock reads `Date.now()` from the start rather than counting ticks: a background tab throttles
`setInterval` to once a second or worse, and a counted clock would under-report the length of exactly
the recording the limit exists to stop.

When the cap stops a recording the panel stays up and offers **Keep it**. Handing the file straight back
would close the recorder, and a message nobody can read does not satisfy *telling* the student which
limit was exceeded.

The size ceiling is already set — SRS-215.1 seeded 10 MB — but that bounds abuse rather than describing a
voice note. Evidence from SRS-215.5 put a few seconds of Opus at 73 KB, so the duration is the limit a
student will actually meet. `VOICE_MAX_BYTES` is asserted against that migration rather than written
twice, so the recorder cannot drift into refusing what the database would accept.

### SRS-215.4, LP — Withhold a recording from anyone who may not read it
> The system shall withhold a voice recording from any student who may not read the message carrying it.

**Built** — GitHub #1551, merged. `20261209160000_chat_voice_access.sql`, `lib/chat-photo-urls.ts`.

The same rule a conversation photo already follows, through the same `can_read_message` check and signed
links. A former group member keeps what they could already hear and gains nothing recorded after they left
(SRS-213.6).

Building it showed the clause is about which path the audio travels, not about adding a refusal. The
refusal already existed and was never voice's: `socialu_conversation_messages` returns only messages this
student may read, so anything absent from that answer is already withheld. What was missing was the other
half — a voice message came back with its asset id and nothing a browser could fetch, because the storage
key never left the database.

So the work was to deliver it down the one path that is already governed. That function builds a `photos`
map from messages it has decided the student may read; `lib/chat-photo-urls.ts` signs those keys with the
service credentials and returns links that expire. A key not in the map is never signed, and a message not
returned has no entry — the access rule and the delivery are the same mechanism. Adding `voice` to the map
gives a recording a signed link under exactly a photograph's rule, rather than opening a second way in
that would have to be kept in step. #1409 made that choice for GIFs for the same reason.

One honest wrinkle: the signer now sets `voice_url` rather than `photo_url` for a recording. One signer,
two names — calling an audio link `photo_url` would make every reader of the page check the kind to know
what it had, and the route that returns a just-sent recording (#1557) already calls it `voice_url`.

---

## Recording

### SRS-215.5, LP — Record inside the conversation, and say so when no microphone can be opened
> When a student chooses to record, the system shall capture audio from the device microphone inside Chat
> without the student leaving the conversation; and where a microphone cannot be opened it shall say so and
> leave the other ways of sending a message unaffected.

**Built** — GitHub #1552, merged. `app/messages/message-recorder.tsx`, `lib/chat-voice.ts`.

Absorbs the former SRS-215.9. Refused permission, no device, an insecure connection, a browser without
`MediaRecorder` — each says what happened and names typing, because unlike a photo there is no file picker
to fall back to.

The format is chosen before the microphone opens: turning a device on to then discover nothing can be
stored is worse to use and worse for privacy.

### SRS-215.7, LP — Discard a recording without sending it
> The system shall let a student discard a recording without sending it.

**Built** — GitHub #1554, merged. `lib/chat-voice.ts`, `app/messages/message-recorder.tsx`.

A recording that can only be sent is one nobody will start. Discarding must also release the microphone
and leave nothing uploaded.

Stopping used to hand the file straight to the composer, where **Remove** was the only way back — the
recording was attached before the student had decided they wanted it. A voice note is not a photo you can
check at a glance; you only learn what you said by hearing it, so the decision has to come after the
recording ends and before anything reaches the message. Every finished recording now waits in the panel
behind **Keep it** and **Discard**, and `recorderActions` decides which buttons a state offers, so the
guarantee that no state hides Discard while a recording exists is asserted rather than assumed.

This also absorbed the bespoke case SRS-215.2 had left behind: a recording cut off at the duration limit
had its own Keep it button, and is now simply a pending recording carrying a note.

### SRS-215.8, LP — Release the microphone
> The system shall release the microphone when a recording ends, is discarded, or the student leaves the
> conversation.

**Built** — GitHub #1555, merged. `lib/chat-voice.ts`, `app/messages/message-recorder.tsx`.

A microphone left open is the same class of trust failure as a camera left on, and less visible: many
machines show no indicator at all. All three paths release through one function, `releaseMicrophone`,
which takes the recorder's handlers off before stopping it — a discard that left them attached would
hand the composer the recording the student had just thrown away.

Building it turned up a defect in SRS-215.5 rather than a gap in it. The effect that opens the microphone
depended on `onRecorded`, which the composer passes inline, so every re-render of the conversation closed
the microphone and opened it again; typing one character into the message box was enough. Mid-recording
the late `onstop` then handed back a recording the student had never finished. The callbacks now live in
a ref and that effect depends on nothing.

---

## Sending and history

### SRS-215.10, LP — Send a recorded voice message
> The system shall send a recorded voice message to the conversation as a message of its own kind.

**Built** — GitHub #1557, merged. `20261209120000_chat_send_voice.sql`, `app/api/conversations/[id]/voice/route.ts`, `lib/chat-voice.ts`, `app/messages/[conversationId]/page.tsx`.

The first clause in UR-215 that changes the schema. Everything before it worked beside `messages`: #1548
widened `upload_policies` so audio could be a media asset, and #1552, #1549, #1555 and #1554 built the
recorder. None of them could write a message, because `voice` was not a kind `messages` accepted — so a
recording reached the composer and stopped there, with Send disabled behind it.

Both constraints that mention the kind were widened, and `voice` joined the arm that already described a
message carrying an asset and nothing else. That is what makes a voice message textless: a recording and a
caption are two messages, exactly as a photo and a caption are, and the composer honours it by leaving
whatever was typed in the box to be sent next.

The recording is judged three times, and each check exists because the one before it can be lied to: the
recorder refuses what is too long or too large, the route applies those same rules to what actually arrived
and reads the container header, and `socialu_send_voice` refuses a format or size the `chat_voice` policy
does not hold as the row is written. That last one is the server half of SRS-215.1, and the only one that
cannot be skipped by making the request by hand. Storage sits between the second and third, so an upload the
database then refuses is removed rather than left in the bucket.

**The seam this left, now closed by SRS-215.11.** Sending and reading back are two clauses rather than
one because `socialu_conversation_messages` selected `msg.kind IN ('text','emoji','photo')`: a recording
was written and broadcast, and then absent on reload. `gif_upload` went through exactly the same gap
between its send and history migrations, which is why the pair was split here deliberately rather than by
accident.

### SRS-215.11, LP — Return voice messages in the history
> The system shall return voice messages in the conversation history, in the same order and under the same
> access rules as every other message.

**Built** — GitHub #1558, merged. `20261209140000_chat_voice_in_history.sql`.

One line, and no second path. The argument for this clause was that a separate history query for audio
would be a second place to get the former-member window (SRS-213.6) and the participant checks right, and
two places drift. It turned out there was nothing to resist: the former-member window lives *inside*
`socialu_conversation_messages`, as do the read status, the reply quotes, the sender photos and the
deleted-photo flag. Adding `voice` to the kinds that function returns puts voice under all of them at
once, which is what "the same access rules as every other message" means.

The function is patched through `pg_get_functiondef` and `replace` rather than restated, the idiom
SRS-201.15 and SRS-201.11 used before it. It has been redefined by eight migrations and patched by two
more; writing the body out here would freeze today's version into the file and quietly undo whatever
lands between writing it and applying it.

**Deliberately not here:** the signed audio link. A voice message comes back with its kind and its asset
id and does not join the `photos` map, so no URL is signed. Playing a recording is SRS-215.13 and
withholding one from someone who may not read it is SRS-215.4 — both want saying properly rather than
falling out of a line changed here.

**A gap this card did not create and did not close:** `socialu_conversation_list`'s preview and
`socialu_message_notifications` each filter kinds of their own, so a voice message makes no Messages-list
preview and raises no notification. SRS-215.12 closes that.

*(Corrected after the fact, twice. This paragraph first claimed photos were missing from those lists
too. They are not — `20261112120000_chat_photo_in_list_and_notifications` added them. The correction
then said uploaded and library GIFs were the ones still absent; they were, until #1639 added both kinds
to the same two filters. Every kind the schema allows now reaches both surfaces except `request`,
which is out of scope for this project.)*

### SRS-215.12, LP — Describe a voice message without revealing it
> The system shall describe a voice message in the Messages list and in notifications without revealing its
> contents.

**Built** — GitHub #1559, merged. `20261210140000_chat_voice_in_previews.sql`, `lib/chat-preview.ts`.

A voice message has no text to show, so it needs a description — and that description must not be a
transcript, which would put the contents somewhere the recipient never chose to play them.

Two surfaces with the same omission: `socialu_conversation_list` picks the line for the Messages list and
`socialu_message_notifications` picks the bell, and both chose the message with `kind IN ('text', 'emoji',
'photo')`. A conversation whose latest message was a recording therefore read as though the last thing
said was whatever came before it, and the bell stayed silent. The unread *count* never filtered kinds, so
such a conversation could show an unread badge with no preview explaining it.

The second half of the clause is the one that shaped the work. A recording is the only kind of message
whose contents cannot be taken in by accident — you have to choose to play it — so a preview containing
words would undo that for anyone glancing at the screen, and the bell appears on a lock screen. The
database returns the kind and `lib/chat-preview.ts` says "Voice message". Nothing reads the audio, and
nothing could: it is in private storage behind a signed link, and there is no transcription in this
project at all.

**The gap this named, now closed by #1639.** Uploaded and library GIFs appeared in neither list, never
having been added when SRS-201.14 and SRS-201.11 landed, so a conversation whose newest message was a GIF
read as though the last thing said was whatever came before it, and the bell stayed silent. Leaving it to
UR-201 rather than fixing it quietly inside a voice card was the right call twice over: it was a breach of
SRS-212.9 in its own right, and it carried a third symptom that neither surface makes obvious — the sort
order, because `socialu_conversation_list` falls back to `joined_at` when no message passes its filter, so
the conversation sank instead of rising. The word someone had to decide on is `GIF`, named rather than
quoted for the same reason `Voice message` is.

---

## Playback

### SRS-215.13, LP — Play a voice message
> The system shall let a student play a voice message they may read and pause it, shall show its duration
> before it is played, and shall play no more than one at a time.

**Built** — GitHub #1560, merged. `20261210120000_chat_voice_duration.sql`, `app/messages/[conversationId]/page.tsx`, `lib/chat-voice.ts`.

Absorbs the former SRS-215.14 and SRS-215.17. The duration has to travel with the message: reading it from
the file would mean downloading the whole recording first, which defeats the point of showing it. Two
recordings talking over each other is not a preference but unusable, so starting one stops the other.

Playing and pausing needed no schema. The duration did, and the reason is worth recording: MediaRecorder
writes WebM with no duration in its header — the encoder does not know the length until it stops and never
goes back to fill it in — so a browser handed that file reports `Infinity` until the whole recording has
been downloaded and scanned. "Show the duration before it is played" and "read it from the file" are
therefore opposites. The sender already knows the number, because SRS-215.2 timed the recording to draw
the clock, so it travels with the message and is stored on `media_assets` beside `byte_count`.

Nullable on purpose. Every recording sent before this card has none, and that is a fact about them rather
than an error: the player says "Voice message" instead of inventing `0:00` for a message somebody can
hear. The column is a **label, not a limit** — it comes from the sender's own clock and a handwritten
request could lie about it. Nothing is decided by it; the byte ceiling (SRS-215.1) and the recorder
stopping itself (SRS-215.2) are what actually bound a recording, which is why it is allowed to be a claim.

One recording at a time falls out of holding a single answer to *which* is playing, for the whole
conversation, rather than a flag on each message. Starting the second is the same act as stopping the
first, so there is no state in which two are sounding. Pressing the one that is playing pauses it; a
recording that is interrupted returns to its start rather than resuming somewhere nobody chose.

Audio is fetched with `preload="none"`: a conversation can hold many recordings, and none should be
downloaded until somebody asks for one.

### SRS-215.15, LP — Show the shape of the recording, and move along it
> The system shall show the shape of the recording and the position reached during playback, and shall let
> a student move to a point in it.

Absorbs the former SRS-215.16 — you seek along the waveform, so they are one control.

**Built** — GitHub #1562, merged. `20261211120000_chat_voice_waveform.sql`, `lib/chat-voice.ts`,
`app/messages/message-recorder.tsx`.

**The expensive clause of UR-215, and the one to drop first if the sprint is tight.** Built last, for that
reason, once everything else worked.

**The decision the card asked for: stored, not decoded.** Drawing a waveform needs peak amplitudes, and
decoding them on playback would make every play download the whole recording before anything appears —
which is exactly the fetch SRS-215.13's `preload="none"` exists to avoid, and it would happen on every
recipient's device rather than once on the sender's. It would also let two browsers draw the same
recording differently. So the sender computes them while the microphone is already open, and they travel
with the message.

An `AnalyserNode` listens alongside the encoder — connected to the analyser and nothing else, because
wiring it to the destination would play the microphone back through the speakers while the student is
talking into it. It is torn down on all four paths that release the microphone, for the same reason
SRS-215.8 releases it there.

What is stored is up to 64 numbers, 0–100, on `media_assets` beside `duration_ms`. Not the audio: you
cannot reconstruct speech from 64 amplitude buckets any more than you can from the length. The peak of
each slice, not the average — averaging flattens speech into a smudge.

**Storing and drawing are separate, and finding that out cost a bug.** What is stored is each moment
relative to the loudest one: a fact about the recording. How tall to draw it is a display decision, made
at render time against a high percentile rather than the maximum.

The first version scaled by the maximum, when the peaks were computed. The first real recording came back
as **32 bars of 1 and a single 100** — one click or knock against the microphone pinned the top and
crushed the speech to the floor, a flat line with a spike, which is not the shape of anything. Every test
passed, because synthetic samples have no transients. Moving the scale to render time fixed the
recordings already in the database as well, and means the curve can change without a migration.

Like the duration, the numbers come from the sender's device and nothing verifies them. A shape that is
missing, too long or out of range is dropped and the recording is still sent: a wrong picture is a far
smaller harm than a lost message. Recordings from before this card have no shape and cannot be given one
without the download this clause declined, so they draw a plain bar.

**Absorbs the former SRS-215.16.** The waveform is the seek control: pointer to scrub, and `role="slider"`
with arrow keys, Home and End, because a 14-pixel bar is not a reasonable thing to ask everyone to hit.

**One real limit, worth knowing.** Seeking sets the drawn position immediately, but only moves the audio
once the element knows its length. A WebM from `MediaRecorder` carries no duration in its header, so a
browser reports `Infinity` until it holds the whole file — and the stored `duration_ms` cannot stand in,
because it labels the message rather than telling the decoder where the bytes for that moment are. In
practice the file arrives quickly and the limit passes; it is still a limit.

---

## Deletion

### SRS-215.18, LP — Delete a voice message you sent
> The system shall let a sender delete a voice message they sent, on the same terms as a photo.

**Built** — GitHub #1565, merged. `20261210160000_chat_delete_voice.sql`, `socialu_delete_voice`,
`app/api/conversations/[id]/voice/[messageId]/route.ts`, `lib/chat-voice.ts`.

SRS-201.8 already deletes a photo and leaves a tombstone the recipient sees. Audio should follow it rather
than invent its own terms — and a recording is the kind of thing a sender is most likely to want back.

So the terms are SRS-201.8's, unchanged: only the sender, only a message still sent, the row keeps its
place and the stored object goes, deleting twice is not an error, and every current participant is told at
once over the channel the send used. The broadcast is deliberately the *same* event, `message_deleted` —
the page already drops a deleted message's link the moment it arrives, which is what stops a recording
staying playable on a signed link that keeps working for up to an hour (SRS-215.4). A second event would
have meant a second handler that could be forgotten.

**One decision worth recording.** `socialu_delete_photo` refuses anything whose kind is not `photo`, so
voice needed one of: widening it (one copy of the policy, but the name stops being true and the photos
endpoint starts accepting voice ids), extracting the shared policy behind two thin functions (the right
shape eventually, but it rewrites a working security-critical function to add a feature beside it), or a
parallel function. This took the third, so the participant check, the lock and the sender rule now exist
twice. That cost is guarded behaviourally rather than by hoping: `__tests__/database/voice-delete.test.ts`
drives **both** functions through the same refusals and asserts they answer alike, so the two drifting
apart fails the suite. If a third media kind ever wants deleting, the duplication has earned the refactor
and the second option is the one to take.

Two things differ from the photo on purpose: one stored object rather than an original and a `-display`
copy, and error codes of its own (`SCD03`, `SCD04`) — `SCD01` and `SCD02` carry photo wording, and a
student deleting a recording should not be told about a photo.

**Caught in the browser, not by a test.** The confirm was first built as a `<div>` holding a `<p>` and a
`<div>` — inside the message bubble, which is a `<p>`. A paragraph may contain neither, so React reported a
hydration error and the browser silently restructured the DOM to escape the paragraph, moving the dialog
out of the bubble it belongs to. It is spans now, with the layout in CSS, and a test pins that. The photo
confirm has the same shape and therefore the same latent fault; that is **pre-existing and left alone**,
because it belongs to SRS-201.8 rather than here.

`markPhotoDeleted` became `markMediaDeleted` and now clears a voice link as well. The live event names an
id and a conversation, never a kind, so the handler receiving it cannot know which sort of link to drop and
has to drop whichever the message holds. Photo behaviour is unchanged.

---

## Not in this addendum

Voice *chat* in a room is UR-531 (Darrin), whose SRS-531.1 to SRS-531.6 exist as proposed text with no
implementation, tracked on GitHub #1153 and #1156 to #1163. These are messages, not a live call, and share
no code — but both are called "voice", so the two should be kept distinct when either is folded into the
approved SRS.
