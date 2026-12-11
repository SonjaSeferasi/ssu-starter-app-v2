# Proposed addendum — UR-216 and UR-217, LP: the Chat surface

**Status: PROPOSED. Not part of the approved SocialU SRS. Every requirement below is NEW.**

Kept as its own file for the reason the UR-214 and UR-215 addenda were: `SocialU_SRS_Editable.md` is the
approved requirement set, and writing an unapproved requirement into it would make it look approved. Fold
these in — and add the coverage rows — only once the team accepts them.

Written from the mockups of 11 December 2026, which are on the design canvas rather than in this repository.
Cards exist for SRS-216.1, SRS-216.2 and SRS-216.3 only; the rest are written down so the shape of the whole
is visible before a third of it is built.

## Why this is two user requirements

UR-216 is the **surface**: where the list sits, how a conversation opens, what the student can set from
inside it. It needs no new stored data — the list, the presence switch and the student search either exist
or are a query away.

UR-217 is the **wallpaper**: a stored choice per conversation, and an uploaded image with a storage rule, a
size limit and a format list of its own. That is the same shape of work SRS-201.3 to SRS-201.7 needed for
photo messages, and it has no business being inside a layout requirement.

---

## UR-216, LP — Read and answer messages without leaving the list

> As a student, I want the conversation list and the conversation I am reading to be on screen together,
> so that I can move between people without losing my place.

### SRS-216.1, LP — Show the conversation list in one panel beside the conversation

> When a signed-in student opens Chat on a window at least 900 pixels wide, the system shall show the
> conversation list in a single panel beside the area that holds an opened conversation, and shall keep that
> panel visible while a conversation is open.

Traces to: UR-216. The panel is drawn as a phone — a dark header carrying the student's own state, then the
tabs, the search and the rows. That is a visual treatment of a requirement about **one list, always there**;
the requirement does not oblige any particular ornament.

### SRS-216.2, LP — Open a conversation without a page of its own

> When a student chooses a conversation from the list, the system shall show that conversation beside the
> list without navigating away from Chat, and shall mark the chosen row as the open one.

Traces to: UR-216. Today `/messages/[conversationId]` is a page of its own and the list is left behind. The
address must still name the conversation, so that a link to it keeps working and the browser's back button
returns to the previous conversation rather than to the feed.

### SRS-216.3, LP — Carry the conversation's name and picture into the header

> When a conversation opens, the system shall move the name and picture shown in its row into the heading of
> the opened conversation rather than drawing them again, and shall complete that movement within 400
> milliseconds; and when the student's device asks for reduced motion, the system shall show the opened
> conversation without any movement.

Traces to: UR-216. The second half is not a nicety: a student who has set reduced motion has usually set it
because movement makes them ill, and an animation that ignores it is a defect, not a flourish.

### SRS-216.4, LP — Show one of the two on a narrow window

> When the window is narrower than 900 pixels, the system shall show either the list or an opened
> conversation, not both, and shall offer a control that returns from a conversation to the list.

Traces to: UR-216. No card yet.

### SRS-216.5, LP — Set presence visibility from inside the panel

> When a student opens the panel's settings, the system shall let that student turn their presence
> visibility on or off there, and shall show what an accepted friend currently sees.

Traces to: UR-216. No card yet. The switch itself is **SRS-214.4, already built** — this clause moves it
into the panel and adds the preview. It must not introduce a second preference, and it must not offer a
status that contradicts SRS-214.2: Online, the game being played, or nothing at all, and the three cannot
be told apart from outside.

### SRS-216.6, LP — Find a student from inside the panel

> When a student opens the panel's new-message control, the system shall let that student search current
> friends and other students at their school by name or username, and shall offer to open a conversation
> with an accepted friend and to send a friend request to anyone else.

Traces to: UR-216. No card yet. Messaging a friend is SRS-200.1 and the friend request is LN's UR-114; what
is new is a search that returns students who are **not** friends, with enough on the row to tell them apart.
It must not offer to message a non-friend: SRS-200.2 and its twelve siblings are descoped, so that message
would have nowhere to go.

---

## UR-217, LP — Choose what a conversation looks like

> As a student, I want to give a conversation a background of its own, so that I can tell my conversations
> apart at a glance.

### SRS-217.1, LP — Set a background for one conversation

> When a student chooses a background for a conversation, the system shall show that background behind that
> conversation's messages for that student, and shall keep it until the student changes it.

Traces to: UR-217. No card yet. **For that student**: the other participant's choice is their own, and
nothing in this requirement lets one student change what another sees.

### SRS-217.2, LP — Offer backgrounds the app ships

> The system shall offer a set of backgrounds the application provides, and shall identify the one currently
> in use.

Traces to: UR-217. No card yet. A shipped background is a name, not a file — the same shape as the GIF
library in SRS-201.11, and it needs no storage.

### SRS-217.3, LP — Use an image of the student's own

> When a student uploads an image as a conversation background, the system shall accept it subject to a
> supported-format and file-size rule of its own, and shall refuse anything else with a message naming what
> is wrong.

Traces to: UR-217. No card yet. This is the clause with real work behind it: an upload context, a policy
row, a signed link and a deletion path, exactly as SRS-201.3 to SRS-201.7 needed for a photo message.

### SRS-217.4, LP — Apply one background to every conversation

> The system shall let a student apply a chosen background to all of their conversations in one action,
> without changing a background already set for a particular conversation.

Traces to: UR-217. No card yet.

### SRS-217.5, LP — Keep messages readable on any background

> The system shall show message text at a contrast ratio of at least 4.5 to 1 against whatever background is
> in use, including an uploaded image.

Traces to: UR-217. No card yet. This is why a scrim sits behind the bubbles in the mockup: a photograph
cannot be trusted to be light or dark, and a student should not be able to make their own conversation
unreadable by choosing the wrong picture.

---

## What this does to the Chat that exists

| | |
|---|---|
| `/messages` | keeps its address; the list stops being the whole page |
| `/messages/[conversationId]` | keeps its address, stops being a page of its own (SRS-216.2) |
| the presence switch | moves into the panel; SRS-214.4's one preference is unchanged (SRS-216.5) |
| the composer | unchanged — camera and microphone stay, because both are built |
| video and voice calls | **not proposed anywhere.** Neither is built, and a control that does nothing is worse than no control |

No approved clause is edited by any of this, and no requirement here changes what a message is or who may
read one. UR-213's access rules apply to a conversation whatever it is drawn on.
