# Chat clauses enforced by code that cites a different SRS number

**Owner:** LP (Loens Paul) · **Area:** UR-200 to UR-213 · **Written:** 2026-12-04

## Why this file exists

Sixteen SRS clauses in Chat are **implemented and enforced**, but no comment in the codebase names them.
Grep for `SRS-206.4` and you get nothing; the rule it describes is nonetheless enforced, by a check whose
comment says `SRS-204.5`.

That happens because several clauses describe the *same* rule from opposite directions. SRS-204.5 says only
the owner may assign an administrator. SRS-206.3 says a regular member may not. SRS-206.4 says an
administrator may not. One `IF` satisfies all three, and it can only carry one number in its comment.

Without this file the honest answer to "where is SRS-206.4 implemented?" is a shrug, and the tempting
answer is "it isn't" — which is wrong.

**This maps clauses to the code that enforces them. It does not claim each has its own test or its own
card.** Where a test does cover one, it is named.

## UR-206 — group role permissions

| clause | what it forbids or permits | enforced at | the comment there says |
|---|---|---|---|
| SRS-206.1 | a regular member may not send group invitations | `20261026120100_chat_send_group_invitation.sql:27` — `gm.role IN ('owner','administrator')`, else `SCI01` | SRS-205.3 |
| SRS-206.8 | an administrator **may** send them | the same line — `administrator` is in the permitted set | SRS-205.3 |
| SRS-206.3 | a regular member may not assign an administrator | `20261028120000_chat_assign_group_admin.sql:55-59` — owner only, else `SCA01` | SRS-204.5 |
| SRS-206.4 | an administrator may not assign another | the same gate | SRS-204.5 |
| SRS-206.5 | an administrator may not revoke the role | `20261028120100_chat_revoke_group_admin.sql:28-32` — owner only, else `SCA04` | SRS-204.8 |
| SRS-206.7 | an administrator may not transfer ownership while the owner remains | `20261028120400_chat_transfer_group_ownership.sql:44` — the promotion runs **only** inside the `my_role = 'owner'` branch, reached when the owner leaves. No path exists for anyone else to move ownership. | SRS-208.1 / SRS-208.2 |

206.1, 206.3, 206.4, 206.5 and 206.7 are all **negative** requirements: the system must *prevent*
something. A negative requirement is satisfied by the absence of a path, which is why none of them has
code of its own to point at.

## UR-212 — unread state

| clause | the rule | enforced at |
|---|---|---|
| SRS-212.2 | a private conversation is unread when it holds a message the student has not read | `20261019190000_chat_unread_status.sql:39-43` — a message from another participant with no `message_reads` row for this student |
| SRS-212.3 | the same for a group, for a current member | the same expression; `can_read_message` restricts it to the member's own window |
| SRS-212.7 | a message arriving in a conversation the student is not viewing stays unread | the same expression, by construction: nothing marks a message read except an explicit call to `socialu_mark_conversation_read`, and the browser only makes it for the conversation on screen (SRS-211.7, `#1522`) |
| SRS-212.8 | the indicator disappears when nothing is unread | `app/messages/conversation-list.tsx:205` for the row, `:138-139` for the tab dot — both render only when `unread` is true |

SRS-212.7 is covered by test as well as by construction: `__tests__/database/mark-read-on-open.test.ts`
asserts that opening one conversation leaves another one unread, including one the same student is
entitled to read.

## UR-213 — access control

Two helpers carry all six of these.

**`can_read_message(s, m)`** — `20260929164656_create_socialu.sql:1040-1047`

```sql
((c.kind='private' AND s IN (c.private_student_low, c.private_student_high)) OR
 (c.kind='group'   AND EXISTS (SELECT 1 FROM group_memberships gm
     WHERE gm.conversation_id = c.conversation_id AND gm.student_id = s
       AND COALESCE(msg.sent_at, msg.created_at) >= gm.joined_at
       AND (gm.left_at IS NULL OR COALESCE(msg.sent_at, msg.created_at) < gm.left_at))))
```

**`is_current_participant(c, s)`** — `20261026000100_school_communities.sql:237-243`, whose group branch
requires `gm.left_at IS NULL`.

| clause | the rule | enforced at |
|---|---|---|
| SRS-213.2 | deny a private conversation to anyone who is not one of its two participants | `can_read_message`, the `kind='private'` branch. Also `is_current_participant`, which every chat entry point calls first. Tested: `__tests__/database/mark-read-on-open.test.ts` asserts a non-participant receives `SC404` — the same answer a missing conversation gives, so the refusal reveals nothing (SRS-213.1) |
| SRS-213.3 | current group activity, current members only | `is_current_participant`, group branch — `left_at IS NULL` |
| SRS-213.6 | a former member must not receive messages sent after they left | `can_read_message`, the time window: `sent_at >= joined_at AND (left_at IS NULL OR sent_at < left_at)` |
| SRS-213.7 | a former member must not send to the group | `socialu_send_message` — `20261102120000_chat_send_reply.sql:48` |
| SRS-213.8 | …nor react to later activity | `socialu_react_to_message` — `20261117040000_chat_react_to_photo.sql:25` and `:64` |
| SRS-213.9 | …nor reply to it | the same gate as 213.7: a reply **is** `socialu_send_message`, with `p_reply_to_id` |

SRS-213.6 is the subtle one. It is not "deny former members"; it is a **time window**. A former member
keeps the messages from while they were a member and gains nothing sent afterwards, which is why the
condition compares `sent_at` against `joined_at` and `left_at` rather than simply checking membership.

## What is NOT here

**UR-200, message requests from non-friends** — SRS-200.2, SRS-200.10, SRS-200.13, SRS-200.15 and SRS-200.19. These are
**descoped**, not enforced elsewhere. `socialu.message_requests` exists as a table, commented "proposed;
review pending", with no function, no API route and no UI. LP's decision on 2026-12-04: the friend-request
and group-invitation flows already let a student reach someone they are not yet connected to, and a third
path would duplicate them.

Do not read the SRS-200 citations that appear in a grep as coverage. Almost all of them are a single
`Supports:` comment on that unused table.

## Counts

| | |
|---|---|
| SRS clauses, UR-200 to UR-213 | 136 |
| cited directly in code | 115 |
| enforced, cited under another number (this file) | 16 |
| descoped (UR-200) | 5 |

UR-214 (SRS-214.1 to 214.5) and SRS-211.10 are separate proposed additions, all built, all cited directly.
