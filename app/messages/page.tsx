'use client';

import { useEffect } from 'react';
import { subscribeToChat } from '../../lib/realtime-client';
import { CHAT_ACTIVITY_EVENT } from './conversation-list';
import styles from './messages.module.css';
import { SnipeSharingPermissions } from '../../components/snipe/snipe-sharing-permissions';
import sharing from '../../components/snipe/snipe-sharing-permissions.module.css';

// Messages home: what sits beside the list when no conversation is open. The list itself, the grid it sits
// in and the signed-in check are the Chat layout's (SRS-216.1, #1655) -- this page is only the other column.
export default function MessagesPage() {
  // SRS-NFR-31: the refresh is what puts the five seconds within reach -- the list redraws on the broadcast
  // rather than on a timer, so nothing waits for a poll to come round.
  // SRS-212.4 (#329): a new live message refreshes the list so its unread dot appears without a reload.
  // SRS-202.6 (#844): so does a group being renamed, so the list shows its new name, and (#823) a new group
  // invitation, so it appears on the Groups tab.
  useEffect(() => {
    const refresh = () => window.dispatchEvent(new Event(CHAT_ACTIVITY_EVENT));
    return subscribeToChat(refresh, () => {}, refresh, refresh);
  }, []);
  return (
    <div className={sharing.column}>
      <section className={`${styles.conversation} ${styles.emptyConversation}`} aria-label="Conversation">
        <span className={styles.avatar} aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" /></svg>
        </span>
        <h2 className={styles.emptyTitle}>Your messages</h2>
        <p className={styles.emptyText}>Choose a conversation to read and send messages.</p>
      </section>
      {/* SRS-511.12, 514.1: collapsed until opened; loads nothing before that. Rendered only when signed in. */}
      <SnipeSharingPermissions />
    </div>
  );
}
