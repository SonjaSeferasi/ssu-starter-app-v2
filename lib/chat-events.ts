// The chat pages announce sent, received and read messages with this window event, so the Messages list and the
// message notification counts (the header bell and the Messages link) refresh right away.
export const CHAT_ACTIVITY_EVENT = 'socialu-chat-activity';

// SRS-216.2 (#1657): opening a conversation used to announce chat activity, which made the Messages list
// refetch itself in full just to clear one dot. The list stays mounted now (SRS-216.1), so it can be told
// which conversation was read and clear that row from what it already holds.
//
// SRS-212.4 is unchanged by this: the dot still goes the moment the conversation is read. What goes is the
// round trip that used to go with it.
export const CHAT_READ_EVENT = 'socialu-chat-read';

export function announceRead(conversationId: string): void {
  window.dispatchEvent(new CustomEvent(CHAT_READ_EVENT, { detail: { conversationId } }));
}
