'use client';
// SRS-214.2 (#1496): one presence snapshot for the whole Chat area.
//
// A layout rather than a provider in each page, because /messages/[conversationId] renders the
// conversation list as well: two providers would mean two fetches and two timers for one line of text.
// It is scoped to Chat on purpose -- SRS-214.2 asks for the status here, not across the whole app.
import { FriendPresenceProvider } from '../../components/presence/friend-status';

export default function MessagesLayout({ children }: { children: React.ReactNode }) {
  return <FriendPresenceProvider>{children}</FriendPresenceProvider>;
}
