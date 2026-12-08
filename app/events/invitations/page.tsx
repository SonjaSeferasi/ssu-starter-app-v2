'use client';

import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import shellStyles from '../../../components/navigation/social-shell.module.css';
import styles from '../events.module.css';
import { useNavigationSession } from '../../../components/navigation/social-shell';
import { SessionNotice } from '../../../components/navigation/section-page';
import { InvitationList, attendingInvitations, awaitingInvitations, useInvitations } from '../../../components/events/MyInvitations';

const listClasses = {
  list: styles.invitationPage, item: styles.invitationPageItem, title: styles.invitationPageTitle,
  meta: styles.invitationMeta, empty: styles.empty, cancelled: styles.cancelledTag,
  actions: styles.inviteActions, accept: styles.inviteAccept, decline: styles.inviteDecline, accepted: styles.inviteAccepted,
};

// Invitations: every upcoming event other students posted at the school, plus the ones a host invited the student to.
// The ones they accepted are listed first, under Attending; the rest wait for an answer below. Every card opens its
// event. Decline removes it from Invitations (the event stays on Events and the Campus Feed).
export default function InvitationsPage() {
  const session = useNavigationSession();
  const { invitations, respond, error } = useInvitations();
  if (session !== 'signed-in') return <SessionNotice state={session} />;

  const attending = invitations && attendingInvitations(invitations);
  const awaiting = invitations && awaitingInvitations(invitations);

  return (
    <main className={shellStyles.page}>
      <Link href="/events" className={styles.backLink}>
        <ArrowLeft aria-hidden="true" size={16} />
        Back to Events &amp; Trending
      </Link>
      <h1 className={styles.title}>Invitations</h1>
      <p className={styles.subtitle}>Events other students are hosting. Click any event to open it. Accept to add it to Attending; decline to remove it from your invitations.</p>
      {error ? <p role="alert" className={styles.alert}>{error}</p> : null}

      <section className={styles.invitationSection} aria-labelledby="attending-heading">
        <h2 id="attending-heading" className={styles.sectionTitle}>
          Attending{attending ? <span className={styles.invitationCount}>{attending.length}</span> : null}
        </h2>
        <InvitationList invitations={attending} onRespond={respond} classNames={listClasses}
          emptyText="You haven't accepted any invitations yet. Accept one below and it will show up here." />
      </section>

      <section className={styles.invitationSection} aria-labelledby="awaiting-heading">
        <h2 id="awaiting-heading" className={styles.sectionTitle}>
          Awaiting your reply{awaiting ? <span className={styles.invitationCount}>{awaiting.length}</span> : null}
        </h2>
        <InvitationList invitations={awaiting} onRespond={respond} classNames={listClasses}
          emptyText="No invitations waiting for an answer right now." />
      </section>
    </main>
  );
}
