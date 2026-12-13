'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { accessToken } from '../../lib/account/session';
import { CHAT_ACTIVITY_EVENT, CHAT_READ_EVENT } from '../../lib/chat-events';
import { canTravel, openWithTravel } from '../../lib/chat-travel';
import { POWER_ON_MS, shouldPowerOn } from '../../lib/chat-power-on';
import { PanelSettings } from './panel-settings';
import { conversationPreview, type PreviewKind } from '../../lib/chat-preview';
import { FORMER_MEMBER_BADGE } from '../../lib/chat-former-member';
import { forgetInvitation } from '../../components/chat/message-notifications';
import { FriendPicker } from './friend-picker';
import { GroupInvitationList, type PendingInvitation } from './group-invitations';
import styles from './messages.module.css';
import { FriendStatus } from '../../components/presence/friend-status';

export type ConversationSummary = {
  id: string;
  kind: 'private' | 'group';
  name: string | null;
  username: string | null;
  member_count: number | null;
  // #1222 (SRS-213.5): true for a group this student has left, was removed from, or handed over. It stays
  // in the list so their own history is reachable, marked, and opens read-only.
  former?: boolean | null;
  // SRS-212.4 (#328): true when another participant's message is still unread for this student.
  unread?: boolean;
  // #1217 (SRS-212.9): a photo has no text, so the kind says what to show. Absent until 20261112120000 is applied.
  last_message: { text: string | null; sender_id: string; sent_at: string; kind?: PreviewKind } | null;
};

// The conversation page announces sent and received messages so the list can refresh its order and previews.
export { CHAT_ACTIVITY_EVENT };

function shortTime(value: string) {
  const date = new Date(value);
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

// The Messages column from the UI design, shared by /messages and each conversation page.
// SRS-202.1 (#457): the student's DMs (by friend's name) and groups, newest activity first; selecting one opens it.
export function ConversationListPanel() {
  const router = useRouter();
  const params = useParams<{ conversationId?: string }>();
  const openId = params?.conversationId;
  const [tab, setTab] = useState<'dms' | 'groups'>('dms');
  const [list, setList] = useState<{ me: string; conversations: ConversationSummary[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  // SRS-200.1 (#314): choosing a friend to message replaces the DM list while open.
  const [picking, setPicking] = useState(false);
  // SRS-202.1 (#456): New group first shows a confirmation step; only Create group creates it.
  const [confirmingGroup, setConfirmingGroup] = useState(false);
  // SRS-216.4 (#1659): the panel's own settings, opened from its header and shown inside it.
  const [settingsOpen, setSettingsOpen] = useState(false);

  // SRS-216.1 (#1655): the panel is drawn as a phone, and a phone's top line is its own state rather than
  // the application's. The clock is the real one, ticking; the school is the student's own community from
  // their profile, left out entirely when the session has not said what it is. Neither is decoration with
  // invented content in it.
  const [clock, setClock] = useState('');
  const [community, setCommunity] = useState<string | null>(null);
  // SRS-214.4 / SRS-216.4: the student's own presence, read from the one preference that owns it. Null
  // until the server answers, and nothing is drawn then -- a line that says You're online before anyone
  // has asked is a guess.
  const [visible, setVisible] = useState<boolean | null>(null);
  const [filter, setFilter] = useState('');

  // SRS-216.1 (#1655): the phone switching on, every time a student arrives at Chat.
  //
  // This panel mounts when they come from somewhere else in SocialU and stays mounted while they move
  // between conversations (SRS-216.2), so a mount is an arrival and nothing else. That is the whole gate:
  // it was once per session first, and the owner asked for every arrival.
  //
  // State starts false and is turned on in an effect rather than read during render: the server does not
  // know what this browser has asked for, and deciding it during render would make the first paint
  // disagree with the second. Starting false also means a student who has asked for reduced motion never
  // sees a frame of it.
  const [powering, setPowering] = useState(false);
  const powerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const powerOn = useCallback(() => {
    if (!shouldPowerOn(window)) return;
    if (powerTimer.current) clearTimeout(powerTimer.current);
    setPowering(true);
    powerTimer.current = setTimeout(() => setPowering(false), POWER_ON_MS);
  }, []);

  useEffect(() => {
    powerOn();
    return () => { if (powerTimer.current) clearTimeout(powerTimer.current); };
  }, [powerOn]);

  // Mounting covers arriving from elsewhere in SocialU. It does not cover the other way a student asks
  // for Chat: pressing Messages while already in Chat, which changes nothing React would notice -- the
  // panel is in the layout and never unmounts. So the press itself is listened for, anywhere in the page
  // chrome, which is what 'every time I click on the Messages tab' means.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.('a[href="/messages"]');
      if (link) powerOn();
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [powerOn]);

  useEffect(() => {
    const tick = () => setClock(new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
    tick();
    const timer = setInterval(tick, 20000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const token = await accessToken();
        const headers = { Authorization: `Bearer ${token ?? ''}` };
        const [session, presence] = await Promise.all([
          fetch('/api/auth/session', { cache: 'no-store', headers }).then((r) => r.json()).catch(() => null),
          fetch('/api/game-room/presence', { cache: 'no-store', headers }).then((r) => r.json()).catch(() => null),
        ]);
        if (!alive) return;
        // community is an object, not a string -- the shell reads community.name, and reading it as a
        // string is why the school was missing from the status line the first time this was looked at.
        const school = session?.community?.name;
        if (typeof school === 'string' && school.trim()) setCommunity(school);
        if (typeof presence?.visible === 'boolean') setVisible(presence.visible);
      } catch { /* the header simply shows less */ }
    })();
    return () => { alive = false; };
  }, []);
  // SRS-205.5 (#491): pending group invitations, refreshed with the list (focus and chat activity).
  const [invitations, setInvitations] = useState<PendingInvitation[]>([]);

  useEffect(() => {
    const again = () => setRefresh((count) => count + 1);
    window.addEventListener('focus', again);
    window.addEventListener(CHAT_ACTIVITY_EVENT, again);
    return () => { window.removeEventListener('focus', again); window.removeEventListener(CHAT_ACTIVITY_EVENT, again); };
  }, []);

  // SRS-216.2 (#1657): a conversation that has just been read clears its own dot from what this list already
  // holds. No fetch: the list is mounted for the whole of Chat now, so opening a conversation is not a reason
  // to ask the server for all of them again. SRS-212.4's dot is still right -- it is set by the server on the
  // next real refresh, and cleared here the moment the student reads the conversation.
  useEffect(() => {
    const read = (event: Event) => {
      const id = (event as CustomEvent<{ conversationId: string }>).detail?.conversationId;
      if (!id) return;
      setList((current) => current && {
        ...current,
        conversations: current.conversations.map((conversation) =>
          conversation.id === id && conversation.unread ? { ...conversation, unread: false } : conversation),
      });
    };
    window.addEventListener(CHAT_READ_EVENT, read);
    return () => window.removeEventListener(CHAT_READ_EVENT, read);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const token = await accessToken();
        const response = await fetch('/api/conversations', { headers: { Authorization: `Bearer ${token ?? ''}` }, cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('Conversations could not be loaded.');
        const data = await response.json();
        setList({ me: String(data.student_id), conversations: data.conversations ?? [] });
        setFailed(false);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    })();
    return () => controller.abort();
  }, [refresh]);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const token = await accessToken();
        const response = await fetch('/api/group-invitations', { headers: { Authorization: `Bearer ${token ?? ''}` }, cache: 'no-store', signal: controller.signal });
        if (!response.ok) return;
        const data = await response.json();
        setInvitations(data.invitations ?? []);
      } catch {
        // Invitations stay as they were; they are loaded again on the next refresh.
      }
    })();
    return () => controller.abort();
  }, [refresh]);

  // SRS-205.6 / SRS-205.7: after accepting, the student is a member, so the group opens and the list refreshes.
  function joined(invitation: PendingInvitation, conversationId: string) {
    setInvitations((current) => current.filter((item) => item.id !== invitation.id));
    forgetInvitation(invitation.id);
    window.dispatchEvent(new Event(CHAT_ACTIVITY_EVENT));
    router.push(`/messages/${encodeURIComponent(conversationId)}`);
  }

  // Show the tab that holds the open conversation.
  const openKind = list?.conversations.find((conversation) => conversation.id === openId)?.kind;
  useEffect(() => { if (openKind) setTab(openKind === 'group' ? 'groups' : 'dms'); }, [openKind]);

  // SRS-216.3 (#1658): the row's picture and name move into the conversation's heading rather than being
  // drawn there again. Everything about it is optional: a modified click is the browser's business, a
  // browser without view transitions or a student who asked for reduced motion gets the plain navigation
  // the Link would have done, and so does a heading that never arrives.
  function openRow(event: React.MouseEvent<HTMLAnchorElement>, id: string) {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!canTravel(document, window)) return;
    event.preventDefault();
    const row = event.currentTarget;
    const pick = (scope: ParentNode, what: string) => scope.querySelector<HTMLElement>(`[data-travel="${what}"]`);
    void openWithTravel({
      doc: document,
      win: window,
      from: { avatar: pick(row, 'row-avatar'), title: pick(row, 'row-title') },
      go: () => router.push(`/messages/${encodeURIComponent(id)}`),
      findTo: () => ({ avatar: pick(document, 'header-avatar'), title: pick(document, 'header-title') }),
    });
  }

  // SRS-202.1 (#456): create a group (the creator becomes its owner) and open it right away.
  async function newGroup() {
    if (creating) return;
    setCreating(true);
    setCreateError('');
    try {
      const token = await accessToken();
      const response = await fetch('/api/conversations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token ?? ''}` },
        body: JSON.stringify({ kind: 'group' }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.conversation?.id) throw new Error(data.error || 'The group could not be created. Please try again.');
      window.dispatchEvent(new Event(CHAT_ACTIVITY_EVENT));
      setConfirmingGroup(false);
      router.push(`/messages/${encodeURIComponent(data.conversation.id)}`);
    } catch (err) {
      setCreateError(err instanceof Error && !(err instanceof TypeError) ? err.message : 'The group could not be created. Please try again.');
    } finally {
      setCreating(false);
    }
  }

  // SRS-212.4 (#329): the open conversation is being read, so it never shows as unread here.
  const unreadIn = (kind: ConversationSummary['kind']) =>
    Boolean(list?.conversations.some((conversation) => conversation.kind === kind && conversation.unread && conversation.id !== openId));

  // SRS-216.1: the panel's own search narrows the list it is already showing. It searches what is on
  // screen -- a name and the line beneath it -- and nothing else; finding people is SRS-216.4's control,
  // which asks the server and is a different question.
  const needle = filter.trim().toLowerCase();
  const inTab = list?.conversations.filter((conversation) => (tab === 'dms' ? conversation.kind === 'private' : conversation.kind === 'group')) ?? [];
  const shown = needle
    ? inTab.filter((conversation) => {
        const name = conversation.name ?? (conversation.kind === 'private' ? 'Student' : 'Group chat');
        const line = conversation.last_message
          ? conversationPreview(conversation.last_message, list?.me ?? '')
          : '';
        return `${name} ${conversation.username ?? ''} ${line}`.toLowerCase().includes(needle);
      })
    : inTab;

  return (
    <section className={styles.listPanel} aria-label="Conversations" data-powering={powering ? 'true' : undefined}>
      {/* The screen before the panel: a line of light, then the mark. Hidden from anything that reads the
          page aloud and deaf to the pointer -- the list underneath is live the whole time, so nothing is
          waiting on an animation. It leaves the DOM when it is done. */}
      {powering && (
        <div className={styles.powerOn} aria-hidden="true">
          <span className={styles.powerFlash} />
          <span className={styles.powerMark}>Social<b>U</b></span>
        </div>
      )}
      {/* SRS-216.1 (#1655): the panel's own header, drawn as a phone's. It carries the heading and the
          student's own presence, which is the one piece of their state that belongs to them rather than to
          a conversation. Their name is not here yet: nothing client-side holds it, and fetching it belongs
          with SRS-216.4's settings sheet rather than with the layout. */}
      <div className={styles.panelHeader}>
        <div className={styles.panelStatusRow}>
          <span className={styles.panelClock}>{clock}</span>
          {community && <span className={styles.panelSchool}>{community}</span>}
        </div>
        {/* One row: the heading takes what is left, the controls keep their place. They were positioned
            absolutely, which looked right at one width and put the gear through the word Messages at
            another -- the panel is 300px at some window sizes and 240 at others. */}
        <div className={styles.panelTitleRow}>
          <h1 className={styles.heading}>Messages</h1>
          <div className={styles.panelActions}>
            <button type="button" className={styles.panelAction} aria-label="Your status"
              aria-expanded={settingsOpen} onClick={() => { setSettingsOpen((open) => !open); setPicking(false); setConfirmingGroup(false); }}>
              {/* A gear, not a sun: this opens settings, and the brightness glyph said something else. */}
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.1" /><path d="M19.6 14.3a1.6 1.6 0 0 0 .32 1.76l.06.06a1.9 1.9 0 1 1-2.7 2.7l-.05-.06a1.6 1.6 0 0 0-1.77-.32 1.6 1.6 0 0 0-.97 1.46v.17a1.9 1.9 0 1 1-3.8 0v-.09a1.6 1.6 0 0 0-1.04-1.46 1.6 1.6 0 0 0-1.76.32l-.06.06a1.9 1.9 0 1 1-2.7-2.7l.06-.06a1.6 1.6 0 0 0 .32-1.76 1.6 1.6 0 0 0-1.46-.97H3.9a1.9 1.9 0 1 1 0-3.8h.09a1.6 1.6 0 0 0 1.46-1.04 1.6 1.6 0 0 0-.32-1.76l-.06-.06a1.9 1.9 0 1 1 2.7-2.7l.06.06a1.6 1.6 0 0 0 1.76.32h.08a1.6 1.6 0 0 0 .97-1.46V3.9a1.9 1.9 0 1 1 3.8 0v.09a1.6 1.6 0 0 0 .97 1.46 1.6 1.6 0 0 0 1.77-.32l.05-.06a1.9 1.9 0 1 1 2.7 2.7l-.06.06a1.6 1.6 0 0 0-.32 1.76v.08a1.6 1.6 0 0 0 1.46.97h.17a1.9 1.9 0 1 1 0 3.8h-.09a1.6 1.6 0 0 0-1.46.97Z" /></svg>
            </button>
            {/* One control, and it does what the tab is about: a new message on DMs, a new group on Groups.
                The big buttons that used to say so are gone -- the panel was crowded, and a plus beside the
                heading is where a phone puts this. */}
            <button type="button" className={styles.panelAction}
              aria-label={tab === 'groups' ? 'New group' : 'New message'}
              aria-expanded={tab === 'groups' ? confirmingGroup : picking}
              onClick={() => {
                setSettingsOpen(false);
                if (tab === 'groups') { setCreateError(''); setConfirmingGroup(true); setPicking(false); }
                else { setPicking(true); setConfirmingGroup(false); }
              }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
            </button>
          </div>
        </div>
        {/* SRS-214.4 says show only the setting's own state, so this says what the switch says and never
            more: shown, or hidden. Nothing at all until the server has answered. */}
        {visible !== null && (
          <p className={styles.panelPresence} data-visible={visible ? 'true' : 'false'}>
            <span className={styles.panelPresenceDot} aria-hidden="true" />
            {visible ? "You're online" : 'Your status is hidden'}
          </p>
        )}
        {/* The tabs live in the header, on the dark: they are the panel's own chrome rather than part of
            the list, and the mockup puts them there. The track and the unselected label are drawn for a
            dark background; the selected pill stays white. */}
        <div className={styles.tabs}>
          <button type="button" className={styles.tab} aria-pressed={tab === 'dms'} onClick={() => { setTab('dms'); setPicking(false); setConfirmingGroup(false); }}>
            DMs{unreadIn('private') && <><span className={styles.tabDot} aria-hidden="true" /><span className={styles.srOnly}> (unread)</span></>}
          </button>
          <button type="button" className={styles.tab} aria-pressed={tab === 'groups'} onClick={() => { setTab('groups'); setPicking(false); setConfirmingGroup(false); }}>
            Groups{(unreadIn('group') || invitations.length > 0) && <><span className={styles.tabDot} aria-hidden="true" /><span className={styles.srOnly}>{unreadIn('group') ? ' (unread)' : ' (new invitations)'}</span></>}
          </button>
        </div>
        {/* SRS-216.4 (#1659): the two things a student can do about themselves rather than about a
            conversation. The switch itself is SRS-214.4's and now lives in the settings sheet, so the
            header holds the way in rather than the control. */}
      </div>
      <div className={styles.panelBody}>
        {/* SRS-216.4 (#1659): the settings sheet opens inside the panel, not over the page. */}
        {settingsOpen && <PanelSettings onClose={() => setSettingsOpen(false)} />}
      {/* One field, two questions. It narrows the conversations as the student types, and what it cannot
          answer -- a person they have not messaged -- is one button away, carrying the same words across
          rather than asking for them twice. */}
      {!picking && !confirmingGroup && (
        <div className={styles.panelSearch}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.2-3.2" /></svg>
          <input type="search" value={filter} onChange={(event) => setFilter(event.target.value)}
            placeholder="Find a conversation or a person..." aria-label="Find a conversation or a person" />
        </div>
      )}
      {!picking && !confirmingGroup && needle && (
        <button type="button" className={styles.findPeople}
          onClick={() => { setPicking(true); setSettingsOpen(false); setConfirmingGroup(false); }}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.6" /><path d="M3.5 19a5.8 5.8 0 0 1 11 0M17 8h4M19 6v4" /></svg>
          Search students for “{filter.trim()}”
        </button>
      )}
      {tab === 'groups' && !confirmingGroup && (
        <GroupInvitationList invitations={invitations} onAccepted={joined}
          onDeclined={(invitation) => { setInvitations((current) => current.filter((item) => item.id !== invitation.id)); forgetInvitation(invitation.id); }} />
      )}
      {tab === 'groups' && confirmingGroup ? (
        <div className={styles.picker} role="group" aria-labelledby="new-group-title">
          <h2 id="new-group-title" className={styles.stepTitle}>Create a group chat?</h2>
          <p className={styles.stepText}>You’ll be the group’s owner and its first member, and the group opens right away so you can send the first message. Then choose Invite in the group to invite your friends.</p>
          {createError && <p className={styles.listError} role="alert">{createError}</p>}
          <div className={styles.stepActions}>
            <button type="button" className={styles.newGroup} onClick={newGroup} disabled={creating}>{creating ? 'Creating group…' : 'Create group'}</button>
            <button type="button" className={styles.retry} onClick={() => { setConfirmingGroup(false); setCreateError(''); }} disabled={creating}>Cancel</button>
          </div>
        </div>
      ) : tab === 'dms' && picking ? (
        <FriendPicker initialQuery={filter.trim()} onClose={() => setPicking(false)} onOpened={() => { setPicking(false); setFilter(''); window.dispatchEvent(new Event(CHAT_ACTIVITY_EVENT)); }} />
      ) : !list ? (
        <p className={styles.emptyList} role={failed ? 'alert' : undefined}>
          {failed ? <>Conversations could not be loaded. <button type="button" className={styles.retry} onClick={() => setRefresh((count) => count + 1)}>Try again</button></> : 'Loading conversations…'}
        </p>
      ) : shown.length === 0 ? (
        <p className={styles.emptyList}>
          {needle
            ? `Nothing here matches “${filter.trim()}”.`
            : tab === 'dms' ? 'No direct messages yet. Choose + to start one with a friend.' : 'No group chats yet. Choose + to create one.'}
        </p>
      ) : (
        <ul className={styles.conversationList}>
          {shown.map((conversation) => {
            // SRS-202.6 (#840): named groups show their name; others show "Group chat".
            const name = conversation.name ?? (conversation.kind === 'private' ? 'Student' : 'Group chat');
            const last = conversation.last_message;
            const unread = Boolean(conversation.unread) && conversation.id !== openId;
            const preview = last
              ? conversationPreview(last, list.me)
              : conversation.kind === 'group'
                ? `${conversation.member_count ?? 1} member${conversation.member_count === 1 ? '' : 's'}`
                : 'No messages yet';
            return (
              <li key={conversation.id}>
                <Link href={`/messages/${encodeURIComponent(conversation.id)}`} onClick={(event) => openRow(event, conversation.id)}
                  className={unread ? `${styles.conversationItem} ${styles.itemUnread}` : styles.conversationItem}
                  aria-current={conversation.id === openId ? 'page' : undefined}>
                  <span className={styles.itemAvatar} data-travel="row-avatar" aria-hidden="true">
                    {conversation.kind === 'private' ? name.trim().charAt(0).toUpperCase() : (
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>
                    )}
                  </span>
                  <span className={styles.itemText}>
                    <span className={styles.itemName}>
                      <span className={styles.itemNameText} data-travel="row-title">{name}</span>
                      {conversation.former && <span className={styles.formerBadge}>{FORMER_MEMBER_BADGE}</span>}
                      {/* SRS-214.2 / SRS-214.3: only a private row, and only when the server says so. */}
                      <FriendStatus username={conversation.username} kind={conversation.kind} />
                    </span>
                    <span className={styles.itemLine}>
                      <span className={styles.itemPreview}>{preview}</span>
                      {last && <time className={styles.itemTime} dateTime={last.sent_at}>{shortTime(last.sent_at)}</time>}
                      {unread && <span className={styles.unreadDot}><span className={styles.srOnly}>Unread messages</span></span>}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      </div>
      {/* The one piece of the drawing that carries no information: a phone's home indicator. It is hidden
          from the accessibility tree because there is nothing to tell. */}
      <span className={styles.homeBar} aria-hidden="true" />
    </section>
  );
}
