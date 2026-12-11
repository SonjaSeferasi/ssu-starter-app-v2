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

## UR-200 — the shape of a private conversation

| clause | the rule | enforced at |
|---|---|---|
| SRS-200.4 | the selected recipient is the conversation's other participant | `20261022020000_open_private_conversation.sql:18-21` — the insert writes `private_student_low` and `private_student_high` from `LEAST`/`GREATEST(me, target)`. That file's header names SRS-113.17 and SRS-200.3 |
| SRS-200.5 | exactly two participants, always | the `conversations` table itself — a private row carries two student columns, so a third participant cannot be represented. There is no runtime check because none is possible to violate |
| SRS-200.6 | reuse the pair's existing conversation rather than create another | the same function, `:15-17` — it selects on the student pair and inserts only `IF NOT FOUND` |

SRS-200.5 is the only clause in Chat satisfied by the data model rather than by code. The `Supports:`
comment on the `conversations` table in `20260929164656_create_socialu.sql:170` names all three, which is
why a grep finds them — but a table definition is not the gate, so they are recorded here.

## UR-201 — the camera

| clause | the rule | enforced at |
|---|---|---|
| SRS-201.19 | open the device camera while preparing a message | `app/messages/[conversationId]/page.tsx:1484` — the composer's second file input, `capture="environment"`. The comments around it name SRS-201.6 and SRS-201.22 |
| SRS-201.20 | a photo taken with the camera is a selected photo | the same input: it feeds the handler the device picker feeds, so format, size and sending stay with SRS-201.4, SRS-201.5 and SRS-201.6 |

Covered by test: `__tests__/chat-photo-camera.test.ts`, which names both clauses. `capture=` is a hint only
mobile browsers act on, which is why SRS-201.22 later added an in-page camera for laptops.

## UR-203 — group ownership

| clause | the rule | enforced at |
|---|---|---|
| SRS-203.3 | every active group chat has an assigned owner | `20261028120300_chat_leave_group.sql:32` and the promotion in `20261028120400_chat_transfer_group_ownership.sql`, whose comments name SRS-208.1 and SRS-208.9 — the owner hands the group on before leaving, so no committed state has a group without one |

SRS-203.3 and SRS-208.9 are the same invariant stated by two requirements: one maintains an owner, the
other forbids losing one. The promotion satisfies both.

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

## UR-208 — what the new owner may do

| clause | the rule | enforced at |
|---|---|---|
| SRS-208.6 | the new owner may assign one current member as administrator | the owner-only gate in `20261028120000_chat_assign_group_admin.sql:55-59`, whose comment names SRS-204.5. A new owner is not a special case there: the gate asks who the owner is **now**, so inheriting the role brings the permission with it |

Covered by test: `__tests__/database/group-leaving.test.ts:158-160` assigns an administrator as the new
owner and checks that the former owner is no longer eligible.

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
| SRS-213.4 | deny a former member access to messages sent after their membership ended | `can_read_message`, the same time window as SRS-213.6 below. SRS-213.4 denies access and SRS-213.6 prevents receipt; one window satisfies both. Covered by test in `__tests__/database/group-invitation-answers.test.ts:72` |
| SRS-213.6 | a former member must not receive messages sent after they left | `can_read_message`, the time window: `sent_at >= joined_at AND (left_at IS NULL OR sent_at < left_at)` |
| SRS-213.7 | a former member must not send to the group | `socialu_send_message` — `20261102120000_chat_send_reply.sql:48` |
| SRS-213.8 | …nor react to later activity | `socialu_react_to_message` — `20261117040000_chat_react_to_photo.sql:25` and `:64` |
| SRS-213.9 | …nor reply to it | the same gate as 213.7: a reply **is** `socialu_send_message`, with `p_reply_to_id` |

SRS-213.6 is the subtle one. It is not "deny former members"; it is a **time window**. A former member
keeps the messages from while they were a member and gains nothing sent afterwards, which is why the
condition compares `sent_at` against `joined_at` and `left_at` rather than simply checking membership.

**A grep for SRS-213.6 is no longer empty**, and that is not a contradiction. Since 9 December
`20261209140000_chat_voice_in_history.sql:11` and its test name the clause — the voice history path
deliberately reuses this window instead of growing a second one. They name the rule being honoured, not
the place it is enforced, so the row stays here. The same goes for the tests cited in the rows above.

## What is NOT here

**UR-200, message requests from non-friends — thirteen clauses, all descoped.** SRS-200.2, SRS-200.7,
SRS-200.8, SRS-200.9, SRS-200.10, SRS-200.11, SRS-200.12, SRS-200.13, SRS-200.14, SRS-200.15, SRS-200.17,
SRS-200.18 and SRS-200.19. These are **descoped**, not enforced elsewhere. `socialu.message_requests`
exists as a table, commented "proposed; review pending", with no function, no API route and no UI. LP's
decision on 2026-12-04: the friend-request and group-invitation flows already let a student reach someone
they are not yet connected to, and a third path would duplicate them.

Do not read the SRS-200 citations that appear in a grep as coverage. Eight of the thirteen (200.7, 200.8,
200.9, 200.11, 200.12, 200.14, 200.17, 200.18) are named by exactly one `Supports:` comment, on that
unused table, at `20260929164656_create_socialu.sql:213` — and by nothing else anywhere in the
repository. **Until 2026-12-11 this file recorded only five as descoped and left those eight inside the
"cited directly in code" count**, which overstated what UR-200 delivers. Corrected here.

What UR-200 does deliver is six clauses: SRS-200.1, SRS-200.3 and SRS-200.16 cited directly, and
SRS-200.4, SRS-200.5 and SRS-200.6 recorded above.

## Counts

"Cited directly" means a comment **at the code that enforces the clause** names it. A clause named only by
a table definition, by a test, or by a neighbouring rule's comment belongs in this file instead.

| | |
|---|---|
| SRS clauses, UR-200 to UR-213 | 136 |
| cited directly at the enforcing code | 99 |
| enforced, cited under another number (this file) | 24 |
| descoped (UR-200 message requests) | 13 |

99 + 24 + 13 = 136. The previous reading of this table was 115 + 16 + 5, which also summed to 136 while
counting eight unbuilt clauses as built and leaving eight enforced ones unrecorded.

Later additions, all built and all cited directly: UR-214 (SRS-214.1 to SRS-214.5), UR-215 (twelve
clauses, SRS-215.1 to SRS-215.18 with six numbers deliberately absorbed), SRS-201.22, SRS-211.10 and
SRS-212.10. **Folded into `SocialU_SRS_Editable.md` on 11 December 2026**, with coverage rows in Appendix
E and one entry in the Appendix C revision record; until then their text lived only in the three addenda
under `documentation/`, which are kept for the reasoning behind them.

The counts above are unchanged by that fold: they are deliberately scoped to UR-200 through UR-213, the
approved baseline this file was written about. The twenty clauses added on 11 December are not in them.
