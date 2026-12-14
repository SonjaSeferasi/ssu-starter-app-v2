'use client';
// SRS-216.1 (#1655): the Chat area is one page with the list in it, not two pages that each draw a list.
//
// Until now `/messages` rendered <ConversationListPanel /> and `/messages/[conversationId]` rendered a second
// one of its own. Both appeared beside a conversation on a wide window, so the layout looked right -- but
// opening a conversation unmounted one list and mounted another, which refetched it and lost its scroll. The
// list moves here, above the route, so there is one of it for the whole of Chat.
//
// SRS-214.2 (#1496): one presence snapshot for the whole Chat area. It was already a layout for that reason:
// two providers would mean two fetches and two timers for one line of text. It is scoped to Chat on purpose
// -- SRS-214.2 asks for the status here, not across the whole app.
import { usePathname } from 'next/navigation';
import { FriendPresenceProvider } from '../../components/presence/friend-status';
import { SessionNotice } from '../../components/navigation/section-page';
import { useNavigationSession } from '../../components/navigation/social-shell';
import { ConversationListPanel } from './conversation-list';
import styles from './messages.module.css';

export default function MessagesLayout({ children }: { children: React.ReactNode }) {
  const session = useNavigationSession();
  // Anything below /messages/<something> is a conversation. The layout cannot ask the route what it is, and
  // the modifier has to be on the grid rather than on the section, because what it changes is which column
  // survives below the breakpoint (SRS-216.1's second half).
  const pathname = usePathname() ?? '';
  const withConversation = /^\/messages\/[^/]+/.test(pathname);
  if (session !== 'signed-in') return <SessionNotice state={session} />;
  return (
    <FriendPresenceProvider>
      {/* SRS-216.1 (#1655): this wrapper exists to be measured. The breakpoints below it ask how much
          room Chat actually has, not how wide the window is -- the two differ by the navigation rail,
          which is why the conversation was being squeezed to a column of single letters on a window
          nobody would call narrow. A container cannot style itself, so the frame is the container and
          the grid inside it is what responds. */}
      <div className={styles.chatFrame}>
        <main className={`${styles.page} ${withConversation ? styles.withConversation : ''}`}>
          <ConversationListPanel />
          {children}
        </main>
      </div>
    </FriendPresenceProvider>
  );
}
