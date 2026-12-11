import { AccountError, accountClient } from './socialu-account';
import { EMOJI_REQUIRED } from './chat-emoji';
import { REACTION_REQUIRED } from './chat-reactions';

// SRS-201.1 / SRS-213.1: one shared answer for missing and forbidden conversations,
// so outsiders cannot discover which conversations exist.
export const CONVERSATION_NOT_AVAILABLE = 'Conversation not available.';

export function conversationIdParam(value: string) {
  if (!/^[1-9]\d{0,17}$/.test(value)) throw new AccountError(CONVERSATION_NOT_AVAILABLE, 404);
  return value;
}

// SRS-205.5 to SRS-205.8: one answer for missing, someone else's, and already answered invitations.
export const INVITATION_NOT_AVAILABLE = 'This invitation is no longer available.';

export function invitationIdParam(value: string) {
  if (!/^[1-9]\d{0,17}$/.test(value)) throw new AccountError(INVITATION_NOT_AVAILABLE, 404);
  return value;
}

// SRS-210.1: the same answer for a message that is missing, in another conversation, or one the student cannot read.
export const MESSAGE_NOT_AVAILABLE = 'This message is no longer available.';

export function messageIdParam(value: string) {
  if (!/^[1-9]\d{0,17}$/.test(value)) throw new AccountError(MESSAGE_NOT_AVAILABLE, 404);
  return value;
}

// SRS-204.1: the same answer whether the chosen student does not exist, is not in this group, or is not a
// regular member, so nobody can use the picker to learn about students outside the group.
export const MEMBER_NOT_AVAILABLE = 'Choose a current member of this group.';

// SRS-204.6: one answer whether the group has no administrator or the named student is not the one holding it.
export const ADMINISTRATOR_NOT_AVAILABLE = 'Choose this group’s current administrator.';

// SRS-202.5: the length rule for group names, shared by the route and the database's answer.
export const GROUP_NAME_LENGTH = 'Group names must be 1 to 50 characters.';

// Arguments are mostly strings -- ids and keys arrive that way and PostgREST casts them -- but not all
// of them are: SRS-215.13's duration is a number the sender may not have, and `null` is the honest way
// to say so rather than the string "null" or a sentinel the database would have to decode.
export async function chatOperation(fn: string, args: Record<string, string | number | number[] | null>) {
  // Server-only: the participant check runs inside the database function (#299).
  const { data, error } = await accountClient().rpc(fn, args);
  if (error) {
    if (!error.code && /fetch failed/i.test(error.message)) throw new AccountError('The server cannot reach Supabase. Check the server network connection and try again.', 503);
    if (error.code === 'SC404') throw new AccountError(CONVERSATION_NOT_AVAILABLE, 404);
    if (error.code === 'SC403') throw new AccountError('You cannot send messages in this conversation right now.', 403);
    if (error.code === 'P0002') throw new AccountError('This profile is not available.', 404);
    // SRS-205.1 / SRS-205.2 / SRS-205.3: group invitations.
    if (error.code === 'SCI01') throw new AccountError('Only the group owner or an administrator can invite people.', 403);
    if (error.code === 'SCI02') throw new AccountError('You can only invite your current friends.', 403);
    if (error.code === 'SCI03') throw new AccountError('This friend is already in the group.', 409);
    if (error.code === 'SCI04') throw new AccountError('Search must be 100 characters or fewer.', 400);
    if (error.code === 'SCI05') throw new AccountError(INVITATION_NOT_AVAILABLE, 404);
    // SRS-201.8: emoji messages.
    if (error.code === 'SCE01') throw new AccountError(EMOJI_REQUIRED, 400);
    // SRS-202.5: group names.
    if (error.code === 'SCG01') throw new AccountError('Only the group owner or an administrator can name the group.', 403);
    if (error.code === 'SCG02') throw new AccountError(GROUP_NAME_LENGTH, 400);
    // SRS-210.1 to SRS-210.6: reactions.
    if (error.code === 'SCR01') throw new AccountError(REACTION_REQUIRED, 400);
    if (error.code === 'SCR03') throw new AccountError('You cannot react to messages in this conversation right now.', 403);
    if (error.code === 'SCR04') throw new AccountError(MESSAGE_NOT_AVAILABLE, 404);
    // SRS-209.3 (#991): the message a reply answers, and where replies are offered.
    if (error.code === 'SCP01') throw new AccountError(MESSAGE_NOT_AVAILABLE, 404);
    if (error.code === 'SCP02') throw new AccountError('Replies are only available in group conversations.', 400);
    // SRS-201.6 (#1022): sending a photo. SCF01 repeats what SRS-201.4 and SRS-201.5 already told the student
    // in the page, because a request can reach the database without going through it.
    if (error.code === 'SCF01') throw new AccountError('That photo cannot be sent in a conversation.', 400);
    if (error.code === 'SCF02') throw new AccountError('Your photo could not be stored. Please try again.', 503);
    // SRS-201.14 (#1405): sending a GIF. Its own codes rather than SCF01/SCF02, so a student who picked a
    // GIF is never told about photos -- the two buttons refuse for the same reasons but name different files.
    if (error.code === 'SCF03') throw new AccountError('That GIF cannot be sent in a conversation.', 400);
    if (error.code === 'SCF04') throw new AccountError('Your GIF could not be stored. Please try again.', 503);
    // SRS-201.11: a library GIF that the database does not recognise. The page can only offer what it
    // ships, so this means a stale tab or a request made by hand -- either way, choose again.
    if (error.code === 'SCF05') throw new AccountError('Choose a GIF from the library.', 400);
    // SRS-215.10 (#1557): sending a recording. Its own codes for the same reason the GIF ones are not the
    // photo ones -- a student who recorded something should never be told about a file they did not choose.
    if (error.code === 'SCV01') throw new AccountError('That recording cannot be sent in a conversation.', 400);
    if (error.code === 'SCV02') throw new AccountError('Your voice message could not be stored. Please try again.', 503);
    // #1106: deleting a photo you sent. SCD01 names the rule rather than hiding behind "not available",
    // because the student can see the message perfectly well -- it just is not theirs.
    if (error.code === 'SCD01') throw new AccountError('You can only delete photos you sent.', 403);
    if (error.code === 'SCD02') throw new AccountError('That photo is no longer available.', 404);
    // SRS-215.18 (#1565): the same two rules for a recording. Separate codes rather than reusing SCD01 and
    // SCD02, because a student deleting a voice message should not be told about a photo.
    if (error.code === 'SCD03') throw new AccountError('You can only delete voice messages you sent.', 403);
    if (error.code === 'SCD04') throw new AccountError('That voice message is no longer available.', 404);
    // SRS-204.1 / SRS-204.2: assign an administrator.
    if (error.code === 'SCA01') throw new AccountError('Only the group owner can assign an administrator.', 403);
    if (error.code === 'SCA02') throw new AccountError('This group already has an administrator.', 409);
    if (error.code === 'SCA03') throw new AccountError(MEMBER_NOT_AVAILABLE, 404);
    // SRS-204.6: revoke administrator privileges.
    if (error.code === 'SCA04') throw new AccountError('Only the group owner can revoke administrator privileges.', 403);
    if (error.code === 'SCA05') throw new AccountError(ADMINISTRATOR_NOT_AVAILABLE, 404);
    // SRS-205.10: remove a regular group member.
    if (error.code === 'SCM01') throw new AccountError('Only the group owner or an administrator can remove members.', 403);
    if (error.code === 'SCM02') throw new AccountError(MEMBER_NOT_AVAILABLE, 404);
    // SRS-207.1: leave a group.
    if (error.code === 'SCL01') throw new AccountError('Assign an administrator before you leave the group.', 409);
    // SRS-207.7 (#888): delete a group you have left from your own view. A conversation that is not a group,
    // or one this student is still in, is named rather than hidden: they can see it, so "not available" would
    // only confuse. Never having been in it stays SC404, like everywhere else.
    if (error.code === 'SCH01') throw new AccountError('Only a group you have left can be deleted.', 400);
    if (error.code === 'SCH02') throw new AccountError('Leave the group before deleting this conversation.', 409);
    if (error.code === '42501') throw new AccountError('A verified, active university account is required.', 403);
    if (error.code === '22023') throw new AccountError('Messages must contain 1 to 500 characters.', 400);
    throw new AccountError('Chat is unavailable. Check that the chat migration has been applied.', 503);
  }
  return data;
}
