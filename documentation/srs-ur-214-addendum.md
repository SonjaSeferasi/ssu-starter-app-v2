# Addendum — UR-214, LP: knowing whether a friend is reachable

**Status: FOLDED IN on 11 December 2026.** The clauses below are now in `SocialU_SRS_Editable.md`, with
their coverage rows in Appendix E and one entry in the Appendix C revision record. The text there is this
text, unchanged. This file is kept because the approved document holds the requirements and this one holds
the reasoning that produced them -- deleting it would lose the argument and keep only the conclusion.

Folded in at the owner's direction (LP). The repository holds no separate record of a team acceptance
decision; the Appendix C entry is the authority for the clauses being in the approved document.

The line below is what this file said until then, kept so that the sequence is legible:

> **Status: PROPOSED. Not part of the approved SocialU SRS.**

> This is kept as its own file on purpose. `SocialU_SRS_Editable.md` is the approved requirement set, and
> writing an unapproved requirement into it would make it look approved. Fold this in — and add the
> traceability row — only once the team accepts it.

## UR-214, LP

> As a student, I want to see whether a friend is online or currently playing a SocialU game while I am
> messaging, so I can understand their availability.

## SRS-214.1, LP — Track opted-in online availability across SocialU

> When an authenticated student has enabled presence visibility and maintains a valid, active SocialU
> session outside supported games, the system shall make a current Online status available to that
> student's accepted friends, and shall withdraw that status after logout or session expiry.

Traces to: UR-214. GitHub #1495.

## SRS-214.2, LP — Show a friend's Online status inside Chat

> When a student views an existing private conversation or its Messages-list entry with an accepted friend
> who has opted to show an active Online status, the system shall display Online next to that friend
> within Chat.

Traces to: UR-214. GitHub #1496.

## SRS-214.3, LP — Show a friend's current game in Chat

> When a student views an existing private conversation or its Messages-list entry with an accepted friend
> who has opted to show presence and is currently playing a supported SocialU game, the system shall
> display that game activity in Chat instead of a generic Online status.

Traces to: UR-214. GitHub #1497.

## SRS-214.4, LP — Set presence visibility from Chat

> When a student is in Chat, the system shall let that student turn their presence visibility on or off
> without leaving Chat, and shall show only the setting the server has confirmed.

Traces to: UR-214. GitHub #1510.

## SRS-214.5, LP — Show a friend's status under their name in the conversation header

> When a student opens a direct conversation with a friend, the system shall show that friend's current
> status on the line beneath their name, and shall not announce a live connection that is working.

Traces to: UR-214. GitHub #1516.

SRS-214.5 moves where an open conversation shows the status SRS-214.2 and SRS-214.3 ask for; it does not
withdraw either of them. Their requirement — that an opted-in friend's status is shown within Chat —
still holds, and the Messages-list entry they also name is unchanged, because a one-line row has nowhere
else to put it. Only the open conversation's header differs: the name line carries the name alone, and
the line beneath it carries the status.

## What this does to UR-630 (SS): nothing

UR-630 owns presence inside Game Room, Jumpyland, DormSpace and World Explorer. `presenceLocation()`
returns `null` everywhere else, which is why ordinary pages have no presence today.

UR-214 adds a second, separate bridge rather than widening hers:

| Hers | Ours |
|---|---|
| `socialu.game_presence_sessions` (+ `location` CHECK) | `socialu.online_presence_sessions` |
| `socialu_game_presence` | `socialu_online_presence` |
| `GamePresencePublisher`, on the four game paths | `OnlinePresencePublisher`, on every other path |

Two of hers are **read** and neither is written: `game_presence_preferences.visible`, so one opt-in governs
both and a student does not meet a second toggle; and her live sessions, so a game beats Online and the
precedence is settled on the server rather than guessed in a browser.

**Open coordination point for SS:** sharing her preference row. If she would rather UR-214 had its own,
that is a one-line change to `socialu_online_presence` and no change to anything else.

## The boundary this must not cross

No requirement here produces "Offline". A friend with no status is hidden, opted out, or has gone quiet,
and those three are deliberately indistinguishable. Presence visibility stays default OFF.
