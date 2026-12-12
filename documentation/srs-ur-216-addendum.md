# Addendum — UR-216, LP: the Chat surface

**Status: FOLDED IN on 12 December 2026.** The clauses below are now in `SocialU_SRS_Editable.md`, under a
new functional area, The Chat Panel, with their coverage row in Appendix E and one entry in the Appendix C
revision record. The clause text there is this text, unchanged. This file is kept because the approved
document holds the requirements and this one holds the reasoning that produced them -- deleting it would
lose the argument and keep only the conclusion.

Folded in at the owner's direction (LP). The repository holds no separate record of a team acceptance.

**One piece of the reasoning below did not survive implementation.** SRS-216.5's note says a scrim behind
the bubbles is how message text is kept legible on a photograph. It is not: the arithmetic in #1679 showed
that putting 4.5:1 ink straight onto an arbitrary photograph needs a veil of about 0.60, that a dark veil
with dark ink never reaches it at all, and that no veil of any strength separates every bubble fill from
every photograph at even 3:1. The floor is held instead by drawing every piece of text on an opaque
surface and giving each bubble an outline chosen against its own fill; a light scrim stays, to calm a busy
photograph rather than to carry the guarantee. The clause itself asks only for legibility and is unchanged.

Written from the mockups of 11 December 2026, which are on the design canvas rather than in this repository.

## A note on the shape

This started as eleven clauses under two user requirements, one for the surface and one for the wallpaper.
LP's decision on 11 December 2026: **one requirement, five clauses**, approved the same day with two
numbers changed -- the movement in SRS-216.3 is 300 milliseconds rather than 400, and SRS-216.1's
breakpoint is 768 pixels rather than the 900 the mockup was drawn at.

768 is a new boundary for this application, not an existing one: the CSS in use today turns at 700 pixels
in 33 places, and at 600, 680, 1000 and 1100 elsewhere. Chat will be the first thing in SocialU to turn at
768. That is LP's decision and the clause says 768; it is recorded here so that nobody implementing it
assumes there is a shared breakpoint to reuse.

A student does not experience the
list, the status switch and the wallpaper as separate wants — they are what Chat looks and feels like — and
eleven clauses would have meant eleven branches for one redesign.

The detail that was going to be a clause of its own is still written down, as the **tasks** under each card.
Nothing was dropped; it moved one level down.

| was going to be | now lives in |
|---|---|
| the narrow-window rule | SRS-216.1, second half |
| the address that still names a conversation | SRS-216.2, third clause |
| reduced motion | SRS-216.3, second half |
| the presence switch, and the preview of what a friend sees | SRS-216.4 |
| the student search, and the friend request for a non-friend | SRS-216.4 |
| the shipped backgrounds, the upload, apply-to-all, and the contrast floor | SRS-216.5 |

## UR-216, LP — Make Chat a place I want to be in

> As a student, I want the conversation list, my own status and the look of a conversation to be in one
> place I can see at once, so that messaging feels like somewhere I am rather than a page I visit.

---

## SRS-216.1, LP — Show the list and the open conversation together

> When a signed-in student is in Chat on a window at least 768 pixels wide, the system shall show the
> conversation list in a single panel beside the area that holds an opened conversation and shall keep that
> panel visible while a conversation is open; and on a narrower window, the system shall show one of them
> with a control that returns to the list.

Traces to: UR-216. The panel is drawn as a phone — a dark header carrying the student's own state, then the
tabs, the search and the rows. That is a visual treatment of a requirement about **one list, always there**;
the clause obliges no particular ornament.

Today `/messages` is the list and `/messages/[conversationId]` is the conversation, so reading a message
means leaving the list behind. Everything else in Chat already assumes both are nearby: the unread dot
(SRS-212.4) redraws a row the student cannot see, and a friend's status (SRS-214.2) is shown on rows and
headers that never appear together.

## SRS-216.2, LP — Open a conversation without a page of its own

> When a student chooses a conversation from the list, the system shall show that conversation beside the
> list without navigating away from Chat, shall mark the chosen row as the open one, and shall keep an
> address that names the conversation so that a link to it still works.

Traces to: UR-216. The address matters as much as the layout: a conversation already has a shareable link
and a back button that students use, and neither may stop working because the page became a panel.

## SRS-216.3, LP — Carry the conversation's name and picture into the header

> When a conversation opens, the system shall move the name and picture shown in its row into the heading of
> the opened conversation rather than drawing them again, and shall complete that movement within 300
> milliseconds; and when the student's device asks for reduced motion, the system shall show the opened
> conversation without movement.

Traces to: UR-216. The second half is not a nicety. A student who has asked for reduced motion has usually
asked because movement makes them ill, and an animation that ignores the setting is a defect rather than a
flourish.

## SRS-216.4, LP — Set your status and find people from inside the panel

> When a student opens the panel's settings or its new-message control, the system shall let that student
> turn their own presence visibility on or off, see what an accepted friend currently sees, and search the
> students at their school in order to open a conversation with an accepted friend or send a friend request
> to anyone else.

Traces to: UR-216. Two things this must not do. It must not introduce a second presence preference —
SRS-214.4 already owns the one, and two switches meaning the same thing is worse than one in an awkward
place — and it must not offer a status that SRS-214.2 forbids: Online, the game being played, or nothing,
with the three indistinguishable from outside. It must not offer to message a non-friend either, because
message requests are descoped and that message would have nowhere to go.

## SRS-216.5, LP — Give a conversation a background of its own

> When a student chooses a background for a conversation — one the application provides, or an image of
> their own subject to a supported-format and file-size rule — the system shall show it behind that
> conversation's messages for that student, shall offer to apply one choice to every conversation without
> disturbing a background already set for a particular one, and shall keep message text legible against
> whatever background is in use.

Traces to: UR-216. **For that student**: the other participant's choice is their own, and nothing here lets
one student change what another sees.

This is the clause with real work behind it. A shipped background is a name, the same shape as the GIF
library in SRS-201.11. An uploaded one is a file, and needs an upload context, a policy row, a signed link
and a deletion path — exactly what SRS-201.3 to SRS-201.7 needed for a photo message. "Legible" is why a
scrim sits behind the bubbles in the mockup: a photograph cannot be trusted to be light or dark, and a
student should not be able to make their own conversation unreadable by choosing the wrong picture.

---

## What this does to the Chat that exists

| | |
|---|---|
| `/messages` | keeps its address; the list stops being the whole page |
| `/messages/[conversationId]` | keeps its address, stops being a page of its own (SRS-216.2) |
| the presence switch | moves into the panel; SRS-214.4's one preference is unchanged (SRS-216.4) |
| the composer | unchanged — camera and microphone stay, because both are built |
| video and voice calls | **not proposed anywhere.** Neither is built, and a control that does nothing is worse than no control |

No approved clause is edited by any of this, and nothing here changes what a message is or who may read one.
UR-213's access rules apply to a conversation whatever it is drawn on.
