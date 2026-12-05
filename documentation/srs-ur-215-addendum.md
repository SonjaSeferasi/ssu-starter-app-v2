# Proposed addendum — UR-215, LP: saying something without typing it

**Status: PROPOSED. Not part of the approved SocialU SRS. Every requirement below is NEW.**

Kept as its own file on purpose, exactly as the UR-214 addendum is. `SocialU_SRS_Editable.md` is the
approved requirement set, and writing an unapproved requirement into it would make it look approved. Fold
this in — and add the traceability rows — only once the team accepts it.

## UR-215, LP — Send a voice message

> As a student, I want to record a short spoken message in a conversation and play back the ones I receive,
> so that I can say something quickly without typing it.

---

## Storage and policy

### SRS-215.1, LP — Store a voice recording under a rule of its own
> When a student sends a voice message, the system shall store the recording under a storage rule of its
> own, separate from the image upload policy.

`upload_policies.mime_type` carries `CHECK (mime_type LIKE 'image/%')`, and that table is shared by the
profile, avatar, post, snipe and chat contexts. Audio cannot be added to it without altering a constraint
other features depend on. `20261116053034_dormspace_personal_music.sql` set the precedent of a separate
storage bucket for audio; this clause is worded to allow either answer, but the bucket is the safer one.

### SRS-215.2, LP — Limit a voice message's length and size
> The system shall refuse a recording longer than the permitted duration or larger than the permitted size,
> and shall tell the student which limit was exceeded.

### SRS-215.3, LP — Accept the formats browsers actually produce
> The system shall accept the recording formats produced by the browsers SocialU supports, and shall refuse
> any other.

`MediaRecorder` yields `audio/webm;codecs=opus` in Chrome and `audio/mp4` in Safari. A single accepted type
would work in one browser and fail in the other.

### SRS-215.4, LP — Withhold a recording from anyone who may not read it
> The system shall withhold a voice recording from any student who may not read the message carrying it.

The same rule as a conversation photo, through the same `can_read_message` check and signed links.

---

## Recording

### SRS-215.5, LP — Record inside the conversation
> When a student chooses to record, the system shall capture audio from the device microphone inside Chat,
> without the student leaving the conversation.

### SRS-215.6, LP — Show the elapsed recording time
> While a recording is being made, the system shall show how long it has been running.

### SRS-215.7, LP — Discard a recording without sending it
> The system shall let a student discard a recording without sending it.

### SRS-215.8, LP — Release the microphone
> The system shall release the microphone when a recording ends, is discarded, or the student leaves the
> conversation.

A microphone left open is the same class of trust failure as a camera left on, and less visible.

### SRS-215.9, LP — Say so when no microphone can be opened
> Where a microphone cannot be opened, the system shall say so and shall leave the other ways of sending a
> message unaffected.

---

## Sending and history

### SRS-215.10, LP — Send a recorded voice message
> The system shall send a recorded voice message to the conversation as a message of its own kind.

`messages.kind` is a CHECK constraint re-created each time a kind is added; nine files branch on it.

### SRS-215.11, LP — Return voice messages in the history
> The system shall return voice messages in the conversation history, in the same order and under the same
> access rules as every other message.

### SRS-215.12, LP — Describe a voice message without revealing it
> The system shall describe a voice message in the Messages list and in notifications without revealing its
> contents.

---

## Playback

### SRS-215.13, LP — Play and pause a voice message
> The system shall let a student play a voice message they may read, and pause it.

### SRS-215.14, LP — Show the duration before it is played
> The system shall show a voice message's duration before it is played.

### SRS-215.15, LP — Show the shape of the recording
> The system shall show the shape of the recording and the position reached during playback.

The expensive clause. Drawing it needs peak amplitudes: computed once when the message is recorded and
stored with it, or decoded by every recipient on playback. The first needs somewhere to keep them and gives
both people the same picture; the second needs no schema change and makes every play download and decode
the whole recording first.

### SRS-215.16, LP — Move to a point in a voice message
> The system shall let a student move to a point in a voice message.

### SRS-215.17, LP — Play one at a time
> The system shall play no more than one voice message at a time.

---

## Deletion

### SRS-215.18, LP — Delete a voice message you sent
> The system shall let a sender delete a voice message they sent, on the same terms as a photo.

---

## Not in this addendum

Voice *chat* in a room is UR-531 (Darrin), whose SRS-531.1 to SRS-531.6 exist as proposed text with no
implementation. These are messages, not a live call, and share no code — but both are called "voice", so
the two should be kept distinct when either is folded into the approved SRS.
