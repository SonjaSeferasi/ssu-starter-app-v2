'use client';

import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import shellStyles from '../../../components/navigation/social-shell.module.css';
import styles from '../events.module.css';
import { useNavigationSession } from '../../../components/navigation/social-shell';
import { SessionNotice } from '../../../components/navigation/section-page';
import { InvitationList, goingEventIds, invitationSections, useCampusEvents, useInvitations } from '../../../components/events/MyInvitations';

const listClasses = {
  list: styles.invitationPage, item: styles.invitationPageItem, title: styles.invitationPageTitle,
  meta: styles.invitationMeta, empty: styles.empty, cancelled: styles.cancelledTag,
  actions: styles.inviteActions, accept: styles.inviteAccept, decline: styles.inviteDecline, accepted: styles.inviteAccepted,
};

// Invitations (main navigation), upcoming events only, in three lists:
//   Event Invitations  other students' events the student hasn't said "I'm going" to yet
//   Invitations        events a host sent them, not decided yet
//   Attending          events they said "I'm going" to, or accepted
// Every card opens its event; Decline removes it (the event stays on Events and the Campus Feed).
export default function InvitationsPage() {
  const session = useNavigationSession();
  const { invitations, respond, error } = useInvitations();
  const events = useCampusEvents();
  if (session !== 'signed-in') return <SessionNotice state={session} />;

  const sections = invitations && events ? invitationSections(invitations, events) : null;
  const going = goingEventIds(events ?? []);
  const count = (list: unknown[] | undefined) => list ? <span className={styles.invitationCount}>{list.length}</span> : null;

  return (
    <main className={shellStyles.page}>
      <Link href="/events" className={styles.backLink}>
        <ArrowLeft aria-hidden="true" size={16} />
        Back to Events &amp; Trending
      </Link>
      {error ? <p role="alert" className={styles.alert}>{error}</p> : null}

      <section aria-labelledby="open-heading">
        <h1 id="open-heading" className={styles.title}>Event Invitations{count(sections?.open)}</h1>
        <p className={styles.subtitle}>Upcoming events you haven’t said you’re going to yet. Click one to open it and tap “I’m going”, or accept it here.</p>
        <InvitationList invitations={sections?.open ?? null} onRespond={respond} classNames={listClasses} going={going}
          emptyText="You’re going to every upcoming event. New ones will show up here." />
      </section>

      <section className={styles.invitationSection} aria-labelledby="sent-heading">
        <h2 id="sent-heading" className={styles.sectionTitle}>Invitations{count(sections?.sent)}</h2>
        <p className={styles.subtitle}>Events a host sent you an invitation to.</p>
        <InvitationList invitations={sections?.sent ?? null} onRespond={respond} classNames={listClasses} going={going}
          emptyText="No one has sent you an invitation to an upcoming event yet." />
      </section>

      <section className={styles.invitationSection} aria-labelledby="attending-heading">
        <h2 id="attending-heading" className={styles.sectionTitle}>Attending{count(sections?.attending)}</h2>
        <p className={styles.subtitle}>Events you said you’re going to.</p>
        <InvitationList invitations={sections?.attending ?? null} onRespond={respond} classNames={listClasses} going={going}
          emptyText="Not going to anything yet. Tap “I’m going” on an event and it will show up here." />
      </section>
    </main>
  );
}
