import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { createRequire } from 'node:module';
import type { ReactNode } from 'react';
const { renderToStaticMarkup } = createRequire(import.meta.url)('react-dom/server') as { renderToStaticMarkup(node: ReactNode): string };
import { InvitationList, attendingInvitations, awaitingInvitations, goingEventIds, invitationSections, shownInvitations, upcomingInvitations, type MyInvitation } from '../components/events/MyInvitations';
import { RsvpInvitation } from '../components/events/RsvpInvitation';

const future = new Date(Date.now() + 2 * 86400000).toISOString();
const invitation = (id: string, title: string, rsvp: string, extra: Partial<MyInvitation> = {}): MyInvitation =>
  ({ event_id: id, title, location: 'Main Quad', starts_at: future, creator_username: 'host', rsvp, status: 'active', invited: false, ...extra });
const classNames = { list: 'l', item: 'i', title: 't', meta: 'm', empty: 'e', actions: 'a', accept: 'yes', decline: 'no', accepted: 'ok' };
const render = (invitations: MyInvitation[], extra: object = {}) =>
  renderToStaticMarkup(createElement(InvitationList, { invitations, classNames, onRespond: () => {}, ...extra }));

describe('Invitations: other students’ events with Accept and Decline', () => {
  it('offers Accept and Decline on each upcoming invitation, each opening its event', () => {
    const html = render([invitation('42', 'Halloween Parade', 'pending')]);
    expect(html).toContain('href="/events/42"');
    expect(html).toContain('>Accept<');
    expect(html).toContain('>Decline<');
    expect(html).toContain('Awaiting your reply');
  });

  it('keeps an accepted invitation, marked Accepted, with Decline to change their mind', () => {
    const html = render([invitation('42', 'Halloween Parade', 'attending')]);
    expect(html).toContain('Halloween Parade');
    expect(html).toContain('✓ Accepted');
    expect(html).not.toContain('>Accept<');
    expect(html).toContain('>Decline<');
  });

  it('removes declined invitations from the list', () => {
    const list = [invitation('42', 'Halloween Parade', 'not_attending'), invitation('43', 'Bonfire', 'pending', { invited: true })];
    expect(shownInvitations(list).map((i) => i.title)).toEqual(['Bonfire']);
    const html = render(list);
    expect(html).not.toContain('Halloween Parade');
    expect(html).toContain('Bonfire');
    expect(render([list[0]])).toContain('No event invitations right now.');
  });

  it('shows no buttons on cancelled or started events, or where answering is not offered', () => {
    expect(render([invitation('42', 'Gone', 'pending', { status: 'cancelled' })])).not.toContain('>Accept<');
    expect(render([invitation('42', 'Over', 'pending', { starts_at: '2020-01-01T10:00:00Z' })])).not.toContain('>Accept<');
    expect(renderToStaticMarkup(createElement(InvitationList, { invitations: [invitation('42', 'Parade', 'pending')], classNames }))).not.toContain('>Accept<');
  });

  it('can show only the first few, for the sidebar', () => {
    const many = Array.from({ length: 8 }, (_, i) => invitation(String(i), `Event ${i}`, 'pending'));
    expect(render(many, { limit: 5 }).match(/href="\/events\//g)).toHaveLength(5);
  });

  it('says who posted an event the student was not invited to', () => {
    expect(renderToStaticMarkup(createElement(RsvpInvitation, { eventId: '42', host: 'host', rsvp: 'pending', onChange: () => {}, invited: false }))).toContain('@host posted this event.');
    expect(renderToStaticMarkup(createElement(RsvpInvitation, { eventId: '42', host: 'host', rsvp: 'pending', onChange: () => {} }))).toContain('@host invited you.');
  });
});

describe('Invitations page: Attending lists every invitation the student accepted', () => {
  const list = [
    invitation('1', 'Halloween Parade', 'attending'),
    invitation('2', 'Bonfire', 'attending', { invited: true }),
    invitation('3', 'Study Group', 'pending'),
    invitation('4', 'Movie Night', 'not_attending'),
    invitation('5', 'Picnic', 'attending', { status: 'cancelled' }),
  ];

  it('puts accepted events, host invitations or not, under Attending and the rest under Awaiting your reply', () => {
    expect(attendingInvitations(list).map((i) => i.title)).toEqual(['Halloween Parade', 'Bonfire']);
    // A cancelled event isn't one they will attend; it stays with the others, and declined ones are gone.
    expect(awaitingInvitations(list).map((i) => i.title)).toEqual(['Study Group', 'Picnic']);
  });

  it('makes every accepted event a link to its event page', () => {
    const html = render(attendingInvitations(list));
    expect(html).toContain('href="/events/1"');
    expect(html).toContain('href="/events/2"');
    expect(html.match(/✓ Accepted/g)).toHaveLength(2);
  });

  it('explains an empty Attending list', () => {
    expect(render([], { emptyText: 'You haven’t accepted any yet.' })).toContain('You haven’t accepted any yet.');
  });
});

describe('Invitations page: only upcoming events', () => {
  it('leaves out events that have already started', () => {
    const list = [invitation('1', 'Next week', 'pending'), invitation('2', 'Last year', 'attending', { starts_at: '2020-01-01T10:00:00Z', invited: true })];
    expect(upcomingInvitations(list).map((i) => i.title)).toEqual(['Next week']);
  });
});

describe('Invitations page: “I’m going” counts as Attending', () => {
  const list = [
    invitation('1', 'Halloween Parade', 'pending'),
    invitation('2', 'Bonfire', 'pending', { invited: true }),
    invitation('3', 'Study Group', 'attending'),
    invitation('4', 'Picnic', 'pending', { status: 'cancelled' }),
  ];

  it('reads which events the student is going to from the event list', () => {
    expect([...goingEventIds([{ event_id: '1', going_by_me: true }, { event_id: '2', going_by_me: false }, { event_id: '5' }])]).toEqual(['1']);
  });

  it('moves an event the student tapped “I’m going” on from Invitations to Attending', () => {
    const going = new Set(['1', '4']);
    expect(attendingInvitations(list, going).map((i) => i.title)).toEqual(['Halloween Parade', 'Study Group']);
    // Undecided ones stay under Invitations; a cancelled event is never one they'll attend.
    expect(awaitingInvitations(list, going).map((i) => i.title)).toEqual(['Bonfire', 'Picnic']);
  });

  it('marks it Going instead of offering Accept', () => {
    const html = render([list[0]], { going: new Set(['1']) });
    expect(html).toContain('✓ Going');
    expect(html).toContain('You’re going');
    expect(html).not.toContain('>Accept<');
    expect(html).toContain('href="/events/1"');
  });
});

describe('Invitations page: Event Invitations, Invitations (sent to me) and Attending', () => {
  const past = '2020-01-01T10:00:00Z';
  const invitations = [
    invitation('1', 'Halloween Parade', 'pending'),                  // someone else's event, undecided
    invitation('2', 'Bonfire', 'pending', { invited: true }),         // a host sent it, undecided
    invitation('3', 'Study Group', 'attending'),                      // accepted
    invitation('4', 'Movie Night', 'not_attending', { invited: true }), // declined
    invitation('5', 'Karaoke', 'pending'),                            // tapped "I'm going" on the event
    invitation('6', 'Old Party', 'pending', { invited: true, starts_at: past }),
  ];
  const events = [
    { event_id: '5', title: 'Karaoke', location: 'Union', starts_at: future, going_by_me: true },
    { event_id: '9', title: 'My Own Game Night', location: 'Dorm', starts_at: future, creator_username: 'me', going_by_me: true, status: 'active' as const },
    { event_id: '10', title: 'Went Last Year', location: 'Quad', starts_at: past, going_by_me: true },
  ];

  it('sorts upcoming events into the three lists', () => {
    const { open, sent, attending } = invitationSections(invitations, events);
    expect(open.map((i) => i.title)).toEqual(['Halloween Parade']);
    expect(sent.map((i) => i.title)).toEqual(['Bonfire']);
    expect(attending.map((i) => i.title).sort()).toEqual(['Karaoke', 'My Own Game Night', 'Study Group']);
  });

  it('lists the student’s own event they are going to, linked, with nothing to accept or decline', () => {
    const own = invitationSections(invitations, events).attending.filter((i) => i.event_id === '9');
    const html = render(own, { going: new Set(['9']) });
    expect(html).toContain('href="/events/9"');
    expect(html).not.toContain('>Decline<');
  });
});
