'use client';

import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import shellStyles from '../../../components/navigation/social-shell.module.css';
import styles from '../events.module.css';
import { useNavigationSession } from '../../../components/navigation/social-shell';
import { SessionNotice } from '../../../components/navigation/section-page';
import { InvitationList, attendingInvitations, awaitingInvitations, upcomingInvitations, useGoingEventIds, useInvitations } from '../../../components/events/MyInvitations';

const listClasses = {
  list: styles.invitationPage, item: styles.invitationPageItem, title: styles.invitationPageTitle,
  meta: styles.invitationMeta, empty: styles.empty, cancelled: styles.cancelledTag,
  actions: styles.inviteActions, accept: styles.inviteAccept, decline: styles.inviteDecline, accepted: styles.inviteAccepted,
};

// Invitations (main navigation): every upcoming event the student is invited to -- the ones a host invited them to,
// plus every upcoming event other students posted at the school. Events that have already started are left out.
// The ones they haven't answered yet come first, under Invitations; the ones they accepted, or clicked "I'm going"
// on, are under Attending below. Every card opens its event. Decline removes it from Invitations (the event stays on Events and the Campus Feed).
export default function InvitationsPage() {
  const session = useNavigationSession();
  const { invitations, respond, error } = useInvitations();
  const going = useGoingEventIds();
  if (session !== 'signed-in') return <SessionNotice state={session} />;

  const upcoming = invitations && upcomingInvitations(invitations);
  const attending = upcoming && attendingInvitations(upcoming, going);
  const awaiting = upcoming && awaitingInvitations(upcoming, going);

  return (
    <main className={shellStyles.page}>
      <Link href="/events" className={styles.backLink}>
        <ArrowLeft aria-hidden="true" size={16} />
        Back to Events &amp; Trending
      </Link>
      <h1 className={styles.title}>Event Invitations</h1>
      <p className={styles.subtitle}>Upcoming events you’re invited to. Click any event to open it. Accept it, or tap “I’m going” on the event, to move it to Attending; decline to remove it.</p>
      {error ? <p role="alert" className={styles.alert}>{error}</p> : null}

      <section className={styles.invitationSection} aria-labelledby="awaiting-heading">
        <h2 id="awaiting-heading" className={styles.sectionTitle}>
          Invitations{awaiting ? <span className={styles.invitationCount}>{awaiting.length}</span> : null}
        </h2>
        <InvitationList invitations={awaiting} onRespond={respond} classNames={listClasses} going={going}
          emptyText="No upcoming invitations waiting for an answer right now." />
      </section>

      <section className={styles.invitationSection} aria-labelledby="attending-heading">
        <h2 id="attending-heading" className={styles.sectionTitle}>
          Attending{attending ? <span className={styles.invitationCount}>{attending.length}</span> : null}
        </h2>
        <InvitationList invitations={attending} onRespond={respond} classNames={listClasses} going={going}
          emptyText="You haven't accepted any invitations yet. Accept one above, or tap “I’m going” on an event, and it will show up here." />
      </section>
    </main>
  );
}
