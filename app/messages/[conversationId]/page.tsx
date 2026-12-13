'use client';

import Link from 'next/link';
import { accessToken, storedAccessToken } from '../../../lib/account/session';

import { type FormEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { SessionNotice } from '../../../components/navigation/section-page';
import { useNavigationSession } from '../../../components/navigation/social-shell';
import { subscribeToChat, type ChatConversationEvent, type ChatDeletedEvent, type ChatLiveStatus, type ChatMessageEvent, type ChatReactionEvent, type ChatReadEvent } from '../../../lib/realtime-client';
import { sortReactions, type ChatReaction } from '../../../lib/chat-reactions';
import { CHAT_ACTIVITY_EVENT } from '../conversation-list';
import { announceRead } from '../../../lib/chat-events';
import { ChatBackgroundPicker } from '../chat-background-picker';
import { applyChoice, chosenFor, readChoice, type BackgroundChoice } from '../../../lib/chat-backgrounds';
import { useScreenThemeContext } from '../../../components/profile/use-screen-theme';
import { FriendStatus } from '../../../components/presence/friend-status';
import { MessagePicker } from '../message-picker';
import { GIF_LIBRARY_SEND_FAILED, libraryGifReference, type LibraryGif } from '../../../lib/chat-gif-library';
import { GIF_LINK_SEND_FAILED } from '../../../lib/chat-gif-link';
import { GroupNameForm } from '../group-name';
import { GroupMemberList } from '../group-members';
import { InvitePicker } from '../invite-picker';
import { ReactionChips, ReactionPicker } from '../message-reactions';
import { SnipePanel } from '../../../components/snipe/snipe-panel';
import { canSelectForReply, findReplyTarget, keepReplyTarget, replyIndication, replyPreview, replyQuote, toggleReplyTarget, type ReplyTargets } from '../../../lib/chat-reply';
import { PHOTO_ACCEPT, PHOTO_SEND_FAILED, PHOTO_SEND_TIMED_OUT, choosePhoto, describeChosenPhoto, photoError, type ChosenPhoto } from '../../../lib/chat-photo';
import { MessageCamera } from '../message-camera';
import { MessageRecorder } from '../message-recorder';
import { GIF_ACCEPT, GIF_SEND_FAILED, GIF_SEND_TIMED_OUT, chooseGif, describeChosenGif, gifError } from '../../../lib/chat-gif';
import { uploadWithTimeout } from '../../../lib/chat-upload-timeout';
import {
  VOICE_DELETED, VOICE_DELETE_CONFIRM, VOICE_SEND_FAILED, canDeleteVoice, togglePlaying, voiceDurationLabel,
  voicePlayLabel,
  WAVEFORM_BARS, barHeights, barPlayed, hasWaveform, peaksForSend, playedFraction, seekFraction, seekTime,
} from '../../../lib/chat-voice';
import { PHOTO_DELETED, PHOTO_DELETE_CONFIRM, PHOTO_UNAVAILABLE, canDeletePhoto, markMediaDeleted, photoLinkRefreshDelay, photoLinksExpired } from '../../../lib/chat-photo-links';
import { DELETE_CONVERSATION_CONFIRM, DELETE_CONVERSATION_FAILED, DELETE_CONVERSATION_LABEL, FORMER_MEMBER_NOTICE, canDeleteConversation, isReadOnly } from '../../../lib/chat-former-member';
import { messageDateTimeAttribute, messageTime, messageTimeFull } from '../../../lib/chat-time';
import { latestOwnMessageId, messageStatus, type MessageStatusState } from '../../../lib/chat-message-status';
import { RETRY_LABEL, canActOnMessage, dropLocalMessage, hasFailedToSend, isLibraryGifContent, isLocalMessage, localMessageId, markSendFailed, markSending, retainedContent, retryDescription, sendRequest, startSending, type RetainedMessage } from '../../../lib/chat-send-status';
import { mergeMessages } from '../../../lib/chat-messages';
import styles from '../messages.module.css';

// SRS-211.5 (#1369): the three states of the status slot, each in its own colour. Which one a message is
// in is messageStatus's decision; this is only how each one looks.
const statusStyles: Record<MessageStatusState, string> = {
  sending: styles.messageSending,
  failed: styles.messageNotSent,
  sent: styles.messageSent,
  read: styles.messageRead,
};

const liveLabels: Record<ChatLiveStatus, string> = {
  connecting: 'Connecting to live updates…',
  live: 'Live updates on',
  offline: 'Live updates paused',
  'signed-out': 'Sign in again for live updates',
  unavailable: 'Live updates unavailable',
};

export default function ConversationPage() {
  const session = useNavigationSession();
  const { conversationId } = useParams<{ conversationId: string }>();
  // The key starts each conversation with empty state when moving from one chat to another.
  return session === 'signed-in' ? <Conversation key={conversationId} /> : <SessionNotice state={session} />;
}

// SRS-201.1 (#302): send a text message in a conversation, laid out like the Messages UI design.
// SRS-201.2 (#318, #319): show the saved messages on open, then new messages live.
function Conversation() {
  const { conversationId } = useParams<{ conversationId: string }>();
  const [text, setText] = useState('');
  const [peer, setPeer] = useState<{name:string;username:string}|null>(null);
  useEffect(() => {
    const controller = new AbortController(); setPeer(null);
    fetch(`/api/conversations/${encodeURIComponent(conversationId)}/peer`, {headers:{Authorization:`Bearer ${storedAccessToken() ?? ''}`},cache:'no-store',signal:controller.signal})
      .then(response => response.ok ? response.json() : null).then(data => { if (!controller.signal.aborted && data?.peer) setPeer(data.peer); }).catch(() => {});
    return () => controller.abort();
  }, [conversationId]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [live, setLive] = useState<ChatLiveStatus>('connecting');
  const [messages, setMessages] = useState<ChatMessageEvent[]>([]);
  // The signed-in student's ID (returned with the history) puts their own messages on the right.
  const [myStudentId, setMyStudentId] = useState<string | null>(null);
  // 'denied' (SRS-213.1, #324): the conversation is missing or the student is not a participant; both look the same.
  const [history, setHistory] = useState<'loading' | 'loaded' | 'failed' | 'denied'>('loading');
  const [historyError, setHistoryError] = useState('');
  const [reload, setReload] = useState(0);
  // #460: the conversation kind, the student's group role, and the member count come with the history.
  // SRS-202.6 (#840): a named group's name comes with the history too.
  // #1222 (SRS-213.5): `former` is true for a group this student has left, was removed from, or handed
  // over. They keep their own history, so the conversation opens -- but read-only, because every write
  // still refuses them in the database. Offering controls that can only fail would be the worse answer.
  const [info, setInfo] = useState<{ kind: 'private' | 'group'; name: string | null; role: string | null; memberCount: number | null; former: boolean } | null>(null);
  // SRS-205.1 (#483): the invite panel, offered only to the group's owner or administrator.
  const [inviting, setInviting] = useState(false);
  // #1222: a former member holds no role, so this is already false for them; it is spelled out so the
  // rule does not depend on that happening to stay true.
  const readOnly = isReadOnly(info);

  const canInvite = info?.kind === 'group' && !readOnly && (info.role === 'owner' || info.role === 'administrator');
  // SRS-202.5 (#836): the same owner or administrator can name the group from its header.
  const [naming, setNaming] = useState(false);
  // SRS-216.5 (#1660): the background this student chose for this conversation. Read once, on the device,
  // because a shipped background is a name and nothing is stored anywhere else yet (task #1678).
  const [choice, setChoice] = useState<BackgroundChoice>({ byConversation: {} });
  const [backgroundOpen, setBackgroundOpen] = useState(false);
  // SRS-216.5 (#1660, task #1678): the student's own choices, for the account rather than this browser.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const token = await accessToken();
        const response = await fetch('/api/chat-backgrounds', {
          headers: { Authorization: `Bearer ${token ?? ''}` }, cache: 'no-store',
        });
        if (!response.ok) return;
        if (active) setChoice(readChoice(await response.json()));
      } catch {
        // A background is not worth an error message: the conversation reads the same without one.
      }
    })();
    return () => { active = false; };
  }, []);

  // SRS-216.5 (#1660): Follow my screen means this student's own screen theme, read from the provider
  // SocialShell already mounts -- one fetch for the whole app, not a second one for Chat.
  const { backgroundTheme } = useScreenThemeContext();
  const background = chosenFor(choice, conversationId, backgroundTheme);

  async function chooseBackground(
    id: string, scope: 'conversation' | 'all', upload?: { assetId: string; url: string },
  ) {
    // Shown at once, saved behind it: a wallpaper that waits for a round trip feels broken, and a failed
    // save costs the student a background rather than a message. An uploaded picture is already stored by
    // this point -- the picker uploads it on choosing -- so what is optimistic here is only the choice.
    setChoice(applyChoice(choice, id, scope, conversationId, upload?.url));
    setBackgroundOpen(false);
    try {
      const token = await accessToken();
      await fetch('/api/chat-backgrounds', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token ?? ''}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId: scope === 'all' ? null : conversationId,
          background: id === 'follow' ? null : id,
          assetId: id === 'upload' ? upload?.assetId : null,
        }),
      });
    } catch {
      // Left as chosen on screen; the next load reads what the server actually holds.
    }
  }

  // SRS-204.1 (#883): the group's members, where the owner selects one for administrator assignment, and
  // SRS-205.10 (#885) where the owner or administrator removes a regular member.
  const [showingMembers, setShowingMembers] = useState(false);
  // SRS-211.1 (#831): sender names by student ID, returned with the history.
  const [senders, setSenders] = useState<Record<string, { name: string; username: string; photo_url?: string | null }>>({});
  const sendersRef = useRef<Record<string, { name: string; username: string; photo_url?: string | null }> | null>(null);
  // SRS-210.4 (#811, #812): each message's reactions by message ID, from the history and then live.
  const [reactions, setReactions] = useState<Record<string, ChatReaction[]>>({});
  // SRS-209.5 (#997): the message each reply answers, as the history reports it.
  const [replyTargets, setReplyTargets] = useState<ReplyTargets>({});

  // SRS-212.5: mark the messages shown here as read, again when a message arrives while the student is looking
  // at this conversation, and when they come back to the tab. Nothing is marked while the page is hidden.
  const meRef = useRef<string | null>(null);
  const shownRef = useRef(false);
  const marking = useRef(false);
  const markAgain = useRef(false);
  async function markRead() {
    if (!shownRef.current || document.visibilityState !== 'visible') return;
    if (marking.current) { markAgain.current = true; return; }
    marking.current = true;
    try {
      do {
        markAgain.current = false;
        const token = await accessToken();
        const response = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}/read`, { method: 'POST', headers: { Authorization: `Bearer ${token ?? ''}` } });
        // SRS-212.4: this conversation's unread dot clears. SRS-216.2 (#1657): by telling the list which
        // conversation was read rather than by making it fetch every conversation again -- it is mounted
        // beside this one now, so there is nothing to reload.
        if (response.ok) announceRead(conversationId);
      } while (markAgain.current);
    } catch {
      // Not marked this time; it is tried again on the next message, visit, or return to the tab.
    } finally {
      marking.current = false;
    }
  }

  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') void markRead(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [conversationId]);

  // SRS-NFR-37: the whole of an opened conversation is this one request. Nothing is fetched per message,
  // per sender or per photo -- the history arrives in one answer and the signed links come with it -- so
  // the five seconds this requirement allows are one round trip plus a render. Measured on the dev server
  // on 2026-12-11: 22 loads, median 483ms, slowest 1,125ms. A production build is quicker still.
  // #318: load the saved messages when the conversation opens, when Try again is pressed, and
  // every time live updates (re)connect, so messages sent while the page was offline still appear.
  useEffect(() => {
    const controller = new AbortController();
    setHistory((current) => (current === 'loaded' ? current : 'loading'));
    (async () => {
      try {
        const token = await accessToken();
        const response = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}/messages`, {
          headers: { Authorization: `Bearer ${token ?? ''}` }, cache: 'no-store', signal: controller.signal,
        });
        const data = await response.json().catch(() => ({}));
        if (response.status === 404) { setHistory('denied'); return; }
        if (!response.ok) throw new Error(data.error || 'Messages could not be loaded.');
        setMyStudentId(String(data.student_id));
        meRef.current = String(data.student_id);
        if (data.kind) setInfo({ kind: data.kind, name: data.name ?? null, role: data.role ?? null, memberCount: data.member_count ?? null, former: data.former === true });
        if (data.senders) { sendersRef.current = data.senders; setSenders(data.senders); }
        const loaded: ChatMessageEvent[] = data.messages ?? [];
        // Reactions removed while the page was offline are cleared too: every loaded message gets its saved list.
        setReactions((current) => {
          const next = { ...current };
          for (const message of loaded) next[message.id] = data.reactions?.[message.id] ?? [];
          return next;
        });
        // SRS-209.5: merged rather than replaced, so a target learned earlier survives a reload that no
        // longer lists it among the fifty most recent messages.
        if (data.replies) setReplyTargets((current) => ({ ...current, ...data.replies }));
        // SRS-201.7 (#1030): when the signed links in this response stop working, so the page can ask for
        // new ones before they do rather than leaving broken images on screen.
        setPhotoLinksExpireAt(typeof data.photo_links_expire_at === 'number' ? data.photo_links_expire_at : null);
        setMessages((current) => mergeMessages(current, loaded));
        setHistory('loaded');
        shownRef.current = true;
        void markRead();
        setHistoryError('');
      } catch (err) {
        if (controller.signal.aborted) return;
        setHistory('failed');
        setHistoryError(err instanceof Error && !(err instanceof TypeError) ? err.message : 'Messages could not be loaded.');
      }
    })();
    return () => controller.abort();
  }, [conversationId, reload]);

  // SRS-201.7 (#1030): a signed photo link lasts an hour, and a conversation is exactly the page a student
  // leaves open all afternoon. The page asks for fresh links shortly before the ones it holds expire, so the
  // photos never quietly turn into broken images. A conversation with no photos never sets a timer.
  const [photoLinksExpireAt, setPhotoLinksExpireAt] = useState<number | null>(null);
  // SRS-201.15 (#1411): a GIF is signed and refreshed exactly like a photo, so it counts here too --
  // otherwise a conversation holding only GIFs would never refresh its links and they would all expire.
  const hasPhotos = messages.some((message) => message.kind === 'photo' || message.kind === 'gif_upload');
  useEffect(() => {
    const delay = photoLinkRefreshDelay(photoLinksExpireAt, Date.now(), hasPhotos);
    if (delay === null) return;
    const timer = setTimeout(() => setReload((count) => count + 1), delay);
    return () => clearTimeout(timer);
  }, [photoLinksExpireAt, hasPhotos]);

  // SRS-201.7 (#1029, #1030): a link that fails to load anyway -- expired early, or a storage hiccup. The
  // first failure for a photo asks for fresh links once; if the new link fails too, the message says the photo
  // is unavailable rather than retrying forever. Cleared on every reload so a working link is shown again.
  const [brokenPhotos, setBrokenPhotos] = useState<Record<string, boolean>>({});
  const retriedPhotos = useRef(false);
  function photoFailed(messageId: string) {
    if (!retriedPhotos.current) {
      retriedPhotos.current = true;
      setReload((count) => count + 1);
      return;
    }
    setBrokenPhotos((current) => ({ ...current, [messageId]: true }));
  }
  useEffect(() => { setBrokenPhotos({}); retriedPhotos.current = false; }, [conversationId]);

  // Coming back to a tab that was asleep, or restored from the back button, can mean the links expired while
  // the page was away. A timer that was never going to fire on a sleeping tab is why this is checked here too.
  useEffect(() => {
    if (!hasPhotos) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible' && photoLinksExpired(photoLinksExpireAt, Date.now())) {
        setReload((count) => count + 1);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [photoLinksExpireAt, hasPhotos]);

  // #1106: a photo deleted by its sender leaves everyone's screen at once. The link it was shown with keeps
  // working for up to an hour, so waiting for the next reload would leave the photograph on display after it
  // was deleted; dropping it here is what makes the deletion immediate.
  function photoDeleted(event: ChatDeletedEvent) {
    if (event.conversation_id !== conversationId) return;
    // SRS-215.18 (#1565): the event names an id, not a kind, so this covers a recording the sender deleted
    // elsewhere. If that recording was playing here, it stops -- its player is about to leave the page.
    setPlayingVoice((current) => (current === event.id ? null : current));
    setMessages((current) => markMediaDeleted(current, event.id));
  }

  // #1106: delete a photo this student sent. The warning is shown on the photo itself, not with
  // window.confirm. A browser that has had dialogs suppressed -- Chrome does this for the rest of a page's
  // life once someone ticks "prevent additional dialogs" -- returns false from confirm() without showing
  // anything, which this code read as "no" and silently did nothing. The deletion then looked broken when it
  // was never asked for. An in-page warning cannot be suppressed, and it is visible proof the click landed.
  const [confirmingDelete, setConfirmingDelete] = useState<string | null>(null);
  // Escape backs out, as it does for the reply target and the reaction picker.
  useEffect(() => {
    if (!confirmingDelete) return;
    function onKeyDown(event: KeyboardEvent) { if (event.key === 'Escape') setConfirmingDelete(null); }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmingDelete]);
  // A photo that has gone (deleted here or by the broadcast) must not leave its warning on screen.
  useEffect(() => {
    setConfirmingDelete((current) => (current && messages.some((m) => m.id === current && !m.deleted) ? current : null));
  }, [messages]);

  // SRS-207.6 (#1264) / SRS-207.7 (#888): removing the whole conversation from this student's own view.
  // Separate state from confirmingDelete above, which is per photo: these two warnings can never be on
  // screen together, because the photo control is hidden once the conversation is read-only.
  const [confirmingConversationDelete, setConfirmingConversationDelete] = useState(false);
  const [deletingConversation, setDeletingConversation] = useState(false);
  // Escape backs out here too.
  useEffect(() => {
    if (!confirmingConversationDelete) return;
    function onKeyDown(event: KeyboardEvent) { if (event.key === 'Escape' && !deletingConversation) setConfirmingConversationDelete(false); }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmingConversationDelete, deletingConversation]);

  async function deleteConversation() {
    if (deletingConversation) return;
    setDeletingConversation(true);
    setError('');
    try {
      const response = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}`, {
        method: 'DELETE', headers: { Authorization: `Bearer ${storedAccessToken() ?? ''}` },
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || DELETE_CONVERSATION_FAILED);
      // It is gone from this student's list as well, so there is nothing to come back to. A full navigation
      // rather than router.push, so the Messages list is fetched again instead of being restored from
      // whatever the client had cached before the deletion.
      window.location.assign('/messages');
    } catch (err) {
      setConfirmingConversationDelete(false);
      setDeletingConversation(false);
      setError(err instanceof Error && !(err instanceof TypeError) ? err.message : DELETE_CONVERSATION_FAILED);
    }
  }

  // SRS-215.18 (#1565): delete a voice message this student sent. The same shape as deletePhoto below,
  // including the single-flight guard, because the card asks for the same terms. The one addition is
  // stopping playback: if the recording being deleted is the one currently playing, its audio element is
  // about to leave the DOM, and leaving playingVoice pointing at a message that no longer has a player
  // would make the next press of a DIFFERENT recording look like it did nothing.
  async function deleteVoice(messageId: string) {
    if (deletingRef.current) return;
    setConfirmingDelete(null);
    deletingRef.current = true;
    setError('');
    try {
      const response = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}/voice/${encodeURIComponent(messageId)}`, {
        method: 'DELETE', headers: { Authorization: `Bearer ${storedAccessToken() ?? ''}` },
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'That voice message could not be deleted. Please try again.');
      setPlayingVoice((current) => (current === messageId ? null : current));
      setMessages((current) => markMediaDeleted(current, messageId));
    } catch (err) {
      setError(err instanceof Error && !(err instanceof TypeError) ? err.message : 'That voice message could not be deleted. Please try again.');
    } finally {
      deletingRef.current = false;
    }
  }

  const deletingRef = useRef(false);
  async function deletePhoto(messageId: string) {
    if (deletingRef.current) return;
    setConfirmingDelete(null);
    deletingRef.current = true;
    setError('');
    try {
      const response = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}/photos/${encodeURIComponent(messageId)}`, {
        method: 'DELETE', headers: { Authorization: `Bearer ${storedAccessToken() ?? ''}` },
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'That photo could not be deleted. Please try again.');
      setMessages((current) => markMediaDeleted(current, messageId));
    } catch (err) {
      setError(err instanceof Error && !(err instanceof TypeError) ? err.message : 'That photo could not be deleted. Please try again.');
    } finally {
      deletingRef.current = false;
    }
  }

  // SRS-211.10 (#1531): the other student has just read messages of ours, and we are still looking at the
  // conversation. Before this the receipt only changed when the history was fetched again, so it took
  // leaving and coming back. The server sends this to the sender alone, and never for a group.
  function messagesRead(event: ChatReadEvent) {
    if (event.conversation_id !== conversationId) return;
    const read = new Set(event.message_ids);
    // Only a flag flips. Nothing is added, removed or reordered, so a message being read cannot disturb
    // what is on screen -- and a message we do not hold is simply not there to mark.
    setMessages((current) => current.map((message) => (read.has(message.id) ? { ...message, read: true } : message)));
  }

  // #319: keep only this conversation's messages; merging by ID stops the send reply and live event both showing.
  function addMessage(message: ChatMessageEvent) {
    // Any sent or received message (in any conversation) refreshes the list's order and previews (#457).
    window.dispatchEvent(new Event(CHAT_ACTIVITY_EVENT));
    if (message.conversation_id !== conversationId) return;
    setMessages((current) => mergeMessages(current, [message]));
    if (message.sender_id !== meRef.current) void markRead();
    // SRS-201.7 (#1029): a photo arriving live carries no link -- realtime reaches the browser with no server
    // in between to sign one -- so the history is loaded again to fetch it. The sender's own send already
    // returned a link, so this only runs for photos from other people.
    if ((message.kind === 'photo' || message.kind === 'gif_upload') && !message.photo_url) setReload((count) => count + 1);
    // SRS-211.1: a member whose name is not loaded yet (for example, someone who just joined) loads the names again.
    if (sendersRef.current && message.sender_id !== meRef.current && !sendersRef.current[message.sender_id]) setReload((count) => count + 1);
  }

  function liveStatus(status: ChatLiveStatus) {
    setLive(status);
    if (status === 'live') setReload((count) => count + 1);
  }

  // SRS-202.6 (#844): a group renamed by its owner or administrator shows the new name right away, here and in the list.
  function renamed(update: ChatConversationEvent) {
    window.dispatchEvent(new Event(CHAT_ACTIVITY_EVENT));
    if (update.conversation_id !== conversationId) return;
    setInfo((current) => current && { ...current, name: update.name });
  }

  // SRS-212.9 (#823): a new group invitation refreshes the list so it appears on the Groups tab.
  const invited = () => window.dispatchEvent(new Event(CHAT_ACTIVITY_EVENT));

  // SRS-210.4 (#812): a reaction added, changed or removed by anyone in this conversation shows right away.
  function reacted(update: ChatReactionEvent) {
    if (update.conversation_id !== conversationId) return;
    setReactions((current) => ({ ...current, [update.message_id]: update.reactions }));
  }

  useEffect(() => subscribeToChat(addMessage, liveStatus, renamed, invited, reacted, photoDeleted, messagesRead), [conversationId]);


  // Show the latest message: on open, after the student's own message, and for new messages while they
  // are already at the bottom. If they scrolled up to read, keep their place and offer a button instead.
  // SRS-211.4 (#1372): "Sent" and "Read" are shown on the student's latest message only, so the list needs
  // to know which one that is. Computed once per render rather than per message.
  const latestOwn = latestOwnMessageId(messages, myStudentId);
  const [atLatest, setAtLatest] = useState(true);
  const [unseen, setUnseen] = useState(0);
  const atLatestRef = useRef(true);
  const shownCount = useRef(0);
  const opened = useRef(false);
  // SRS-216.1 (#1655): the messages scroll inside their own box now, so everything that used to ask the
  // window where it was asks this element instead. While the conversation was a page-tall column the two
  // were the same thing; once it became a box, window.scrollY stopped moving at all -- which is why Jump
  // to latest never appeared: the page was always 'at the bottom', so there was nothing to jump to.
  const messagesRef = useRef<HTMLOListElement>(null);

  function scrollToLatest(behavior: ScrollBehavior = 'smooth') {
    const list = messagesRef.current;
    if (list) list.scrollTo({ top: list.scrollHeight, behavior });
    setUnseen(0);
  }

  useEffect(() => {
    const list = messagesRef.current;
    if (!list) return;
    const onScroll = () => {
      const at = list.scrollTop + list.clientHeight >= list.scrollHeight - 120;
      atLatestRef.current = at;
      setAtLatest(at);
      if (at) setUnseen(0);
    };
    onScroll();
    // A picture, a GIF or a voice note finishing changes how tall the list is after it has been scrolled
    // to the bottom, which left the newest message 129 pixels below the fold when a conversation opened.
    // Nothing scrolls at that moment, so no scroll event says so: the load itself has to re-pin it. These
    // events do not bubble, hence the capture.
    const onContentLoad = () => { if (atLatestRef.current) list.scrollTo({ top: list.scrollHeight }); };
    list.addEventListener('load', onContentLoad, true);
    list.addEventListener('loadedmetadata', onContentLoad, true);
    list.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      list.removeEventListener('scroll', onScroll);
      list.removeEventListener('load', onContentLoad, true);
      list.removeEventListener('loadedmetadata', onContentLoad, true);
      window.removeEventListener('resize', onScroll);
    };
  }, [conversationId]);

  useLayoutEffect(() => {
    const added = messages.length - shownCount.current;
    shownCount.current = messages.length;
    if (added <= 0) return;
    // SRS-201.16 (#1368): a message the browser is still holding is the student's own by construction,
    // and their own id may not be known yet on a first send, so being local settles it.
    const latest = messages[messages.length - 1];
    const mine = isLocalMessage(latest) || latest.sender_id === myStudentId;
    if (!opened.current) { opened.current = true; scrollToLatest('auto'); }
    else if (mine || atLatestRef.current) scrollToLatest();
    else setUnseen((count) => count + added);
  }, [messages, myStudentId]);

  // New reactions on the latest messages stay in view (above the message box) while the student is at the bottom.
  useLayoutEffect(() => {
    const list = messagesRef.current;
    if (opened.current && atLatestRef.current && list) list.scrollTo({ top: list.scrollHeight });
  }, [reactions]);

  // Text (SRS-201.1) and emoji (SRS-201.8) messages are sent the same way; the ref stops double-sends
  // before the disabled state shows. Returns whether the message was sent.
  const sendingRef = useRef(false);
  // SRS-201.16 (#1368): the counter that names each message the browser is holding. A ref rather than state,
  // because nothing renders from it and bumping it must not cause a render of its own.
  const localCount = useRef(0);
  // SRS-201.17 (#1370): onQueued runs the moment the message is in the conversation, which is when the
  // message box is cleared. Clearing on success instead would leave a failed message's text in two places
  // at once; clearing before the send starts would empty the box even when the double-send guard refused.
  // SRS-201.17 / SRS-201.18 (#1435): deliver takes the retained shape rather than a request body, so the
  // three kinds the requirements name -- text, emoji and GIF-library -- all reach the server down one
  // path. A first attempt and a retry then differ only in where the content came from.
  async function deliver(content: RetainedMessage, onQueued?: () => void) {
    if (sendingRef.current) return false;
    sendingRef.current = true;
    setSending(true);
    setError('');
    const library = isLibraryGifContent(content);
    // SRS-NFR-27: this is also why the five seconds that requirement allows are never spent waiting. The
    // sender's own message is on screen before the request leaves, so for the sender the bound is a render.
    // The recipient's half is the realtime push in lib/realtime-client.ts, not a poll.
    // SRS-201.16 (#1368): the message goes into the conversation before the server has been asked, so there
    // is something for a failed status to be attached to. It is dropped when the saved message arrives.
    const pending = startSending({
      localId: localMessageId(localCount.current += 1),
      conversationId,
      senderId: myStudentId,
      // A library GIF carries no text; the schema forbids it. The bubble draws it from the reference.
      text: library ? '' : content.text,
      ...(library
        ? { kind: 'gif_library' as const, gifReference: content.gifReference }
        : content.kind === 'emoji' ? { kind: 'emoji' as const } : {}),
      ...(!library && content.replyToId ? { replyToId: content.replyToId } : {}),
    });
    setMessages((current) => mergeMessages(current, [pending]));
    onQueued?.();
    try {
      return await sendLocalMessage(pending.id, content);
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  // SRS-201.16 / SRS-201.18 (#1368, #1371): ask the server to save the message the browser is holding, and
  // answer for it either way. A first send and a retry are the same call on the same local id, which is what
  // makes "without recreating the message" true: the retry keeps the message's place in the conversation
  // rather than adding a second one below it.
  async function sendLocalMessage(localId: string, content: RetainedMessage) {
    // Which route, and what to send: a library GIF goes to the one that writes a reference, everything
    // else to the messages route. Both answer with the saved message, so the rest of this is the same.
    const { path, body } = sendRequest(content);
    const failureMessage = path === 'gif-library' ? GIF_LIBRARY_SEND_FAILED : 'Your message could not be sent. Please try again.';
    try {
      // No sender ID is sent: the server reads the sender from the token.
      const response = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${storedAccessToken() ?? ''}` },
        body: JSON.stringify(body),
      });
      const data = await response.json().catch(() => ({}));
      // The conversation is gone from under them; the whole screen is replaced, so the pending copy goes too.
      if (response.status === 404) { setMessages((current) => dropLocalMessage(current, localId)); setHistory('denied'); return false; }
      if (!response.ok) throw new Error(data.error || failureMessage);
      setMessages((current) => dropLocalMessage(current, localId));
      addMessage(data.message);
      setMyStudentId((current) => current ?? data.message.sender_id);
      return true;
    } catch (err) {
      // SRS-201.16 / SRS-211.5: it stays, marked. The line under the message box says what went wrong;
      // the message itself says which message it was.
      setMessages((current) => markSendFailed(current, localId));
      setError(err instanceof Error && !(err instanceof TypeError) ? err.message : failureMessage);
      return false;
    }
  }

  // SRS-201.18 (#1371): send a failed message again, exactly as it was.
  //
  // Everything sent comes from the message itself (SRS-201.17), never from the message box or the reply bar
  // -- the student has moved on from both by now, and may well have typed something else into them.
  //
  // One retry at a time per message. The control disappears the moment the message reads as sending again,
  // but a second click can land before React has re-rendered, and a retry that fired twice could put two
  // copies of one message into the conversation -- the one thing a retry must never do. The ref closes that
  // window, as sendingRef does for the message box and reactingRef does for reactions.
  const retryingRef = useRef(new Set<string>());
  async function retrySend(message: ChatMessageEvent) {
    const content = retainedContent(message);
    if (!content || !hasFailedToSend(message) || retryingRef.current.has(message.id)) return;
    retryingRef.current.add(message.id);
    setError('');
    setMessages((current) => markSending(current, message.id));
    try {
      await sendLocalMessage(message.id, content);
    } finally {
      retryingRef.current.delete(message.id);
    }
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    // SRS-201.6 (#1024): a chosen photo is what Send sends. The schema gives a photo message no text of its
    // own, so a photo and a caption are two messages; anything typed stays in the box and is sent next,
    // rather than being thrown away or quietly attached to something that cannot carry it.
    if (photo) { await sendPhoto(photo); return; }
    // SRS-201.14 (#1407): the same rule for a chosen GIF. The two are mutually exclusive (see reviewGif),
    // so only one of these branches can ever be taken, and anything typed stays in the box for the next
    // message -- the schema gives a GIF message no text of its own.
    if (gif) { await sendGif(gif); return; }
    // SRS-215.10 (#1557): and the same rule again for a recording. The widened messages CHECK puts voice in
    // the arm that carries an asset and no text, so a recording and a caption are two messages exactly as a
    // photo and a caption are -- anything typed stays in the box and is sent next.
    if (voice) { await sendVoice(voice); return; }
    if (!text.trim()) return;
    // SRS-209.3 (#992): a chosen message is sent with the reply, so the two are associated (SRS-209.4).
    // SRS-201.17 (#1370): the box and the reply bar are cleared as soon as the message is in the
    // conversation, not when the server answers. What was typed is on the message now -- retainedContent
    // reads it back -- so holding a second copy in the box would only invite the student to lose one of
    // them by typing over it.
    await deliver(replyingTo ? { text, replyToId: replyingTo } : { text }, () => {
      setText('');
      setReplyingTo(null);
    });
  }

  // SRS-201.8 (#797): the emoji picker beside the message box; a chosen emoji is sent straight away.
  const [picking, setPicking] = useState(false);
  const emojiButton = useRef<HTMLButtonElement>(null);
  function closePicker() {
    setPicking(false);
    emojiButton.current?.focus();
  }
  function sendEmoji(emoji: string) {
    closePicker();
    void deliver({ text: emoji, kind: 'emoji' });
  }

  // SRS-210.1 (#802): each message's React button opens the reaction set under it, one message at a time.
  const [reactingTo, setReactingTo] = useState<string | null>(null);
  const reactButtons = useRef<Record<string, HTMLButtonElement | null>>({});
  function closeReactions() {
    if (reactingTo) reactButtons.current[reactingTo]?.focus();
    setReactingTo(null);
  }

  // SRS-210.3 / SRS-210.5 / SRS-210.6 (#809, #816, #819): choosing the student's current reaction removes it;
  // any other emoji adds it or replaces theirs. The ref stops double-clicks before the disabled state shows.
  const reactingRef = useRef(false);
  const [reactionBusy, setReactionBusy] = useState(false);

  // SRS-209.1 (#986): the group message the student has chosen to reply to. Only the choice lives here; the
  // composer shows it in SRS-209.2 and the reply is sent in SRS-209.3.
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const replyButtons = useRef<Record<string, HTMLButtonElement | null>>({});
  useEffect(() => { setReplyingTo((current) => keepReplyTarget(current, messages)); }, [messages]);
  // Escape abandons the choice and puts focus back on the message's Reply button, as the reaction picker does.
  useEffect(() => {
    if (!replyingTo) return;
    function onKeyDown(event: KeyboardEvent) { if (event.key === 'Escape') clearReply(); }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [replyingTo]);

  // SRS-201.3 (#1013): the photo the student has chosen to send. Choosing only; the formats are
  // SRS-201.4, the size limit SRS-201.5, and uploading and sending it SRS-201.6.
  // SRS-201.6 (#1024): the chosen file itself is kept, not only its name and size, because sending it uploads it.
  const [photo, setPhoto] = useState<File | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  // SRS-201.6 (#1025): the camera is a second input on the same handler. Clearing has to reach both, since a
  // photo taken with the camera is cleared by the same button as one chosen from the device.
  const cameraInput = useRef<HTMLInputElement>(null);
  // SRS-201.22: the in-page camera, when the browser can open one. The hidden input above stays as the
  // way out for a browser that cannot.
  const [cameraOpen, setCameraOpen] = useState(false);
  // SRS-215.5 (#1552): the recorder, and the recording it produces. Sending it is SRS-215.10; this card
  // ends with the file in hand, which is why it is only described below rather than attached.
  const [recorderOpen, setRecorderOpen] = useState(false);
  // SRS-215.13 (#1560): the duration travels with the file rather than beside it. Two pieces of state
  // that must agree is two pieces of state that can disagree, and the recorder is the only thing that
  // ever knows how long a recording ran.
  const [voice, setVoice] = useState<{ file: File; durationMs: number; peaks: number[] } | null>(null);

  // SRS-215.13 (#1560): which recording is playing, and the elements to say it to. One piece of state
  // for the whole conversation rather than one per message, because "no more than one at a time" is a
  // fact about the conversation -- held per message, two of them could both believe they were playing.
  const [playingVoice, setPlayingVoice] = useState<string | null>(null);
  // SRS-215.15: how far through each recording playback has reached, as a fraction. Kept per message
  // rather than only for the one playing, so a recording that was seeked before being played draws its
  // playhead where the student put it.
  const [voiceAt, setVoiceAt] = useState<Record<string, number>>({});
  const voiceShape = useRef<Record<string, HTMLSpanElement | null>>({});
  const voiceAudio = useRef<Record<string, HTMLAudioElement | null>>({});
  useEffect(() => {
    for (const [id, element] of Object.entries(voiceAudio.current)) {
      if (!element) continue;
      if (id === playingVoice) {
        // Refused playback is not an error to report: the student pressed play, the browser declined
        // (an expired link, a codec it will not take), and the control going back to ▶ says so.
        void element.play().catch(() => setPlayingVoice((current) => (current === id ? null : current)));
      } else if (!element.paused) {
        element.pause();
        // Back to the start, so pressing it again replays rather than resuming something abandoned
        // half way through when another recording took over.
        element.currentTime = 0;
        // SRS-215.15: and the drawn playhead goes back with it, or the waveform would keep claiming a
        // position the audio no longer holds.
        setVoiceAt((current) => (current[id] ? { ...current, [id]: 0 } : current));
      }
    }
  }, [playingVoice]);
  // SRS-215.15: move to a point in the recording.
  //
  // The drawn position is set either way, because that is what the student just asked for and it must
  // answer immediately. currentTime is only set when the element knows its length: a WebM recorded by
  // MediaRecorder carries no duration in its header, so a browser reports Infinity until it has the
  // whole file, and assigning currentTime against that throws. The stored duration_ms cannot stand in --
  // it labels the message, it does not tell the decoder where the bytes for that moment are.
  function moveVoiceTo(id: string, fraction: number) {
    setVoiceAt((current) => ({ ...current, [id]: fraction }));
    const audio = voiceAudio.current[id];
    if (!audio || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
    audio.currentTime = seekTime(fraction, audio.duration);
  }

  function seekVoice(id: string, event: { clientX: number }) {
    const element = voiceShape.current[id];
    if (!element) return;
    const rect = element.getBoundingClientRect();
    moveVoiceTo(id, seekFraction(event.clientX, rect.left, rect.width));
  }

  // Arrow keys, Home and End, because a 14-pixel bar is not a reasonable thing to ask everyone to hit
  // and a slider that only answers a pointer is a slider only some people have.
  function nudgeVoice(id: string, event: { key: string; preventDefault: () => void }) {
    const at = voiceAt[id] ?? 0;
    const step = 0.05;
    const to =
      event.key === 'ArrowRight' || event.key === 'ArrowUp' ? at + step
      : event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? at - step
      : event.key === 'Home' ? 0
      : event.key === 'End' ? 1
      : null;
    if (to === null) return;
    event.preventDefault();
    moveVoiceTo(id, Math.min(1, Math.max(0, to)));
  }

  function clearPhoto() {
    setPhoto(null);
    // Clearing the input's value matters: without it, choosing the same file again fires no change.
    if (photoInput.current) photoInput.current.value = '';
    if (cameraInput.current) cameraInput.current.value = '';
    photoInput.current?.focus();
  }

  // SRS-201.12 (#1397, #1399): the GIF the student has chosen to send. A third input beside the photo and
  // camera ones, with its own state because Send has to know which of the two it is sending.
  const [gif, setGif] = useState<File | null>(null);
  const gifInput = useRef<HTMLInputElement>(null);
  function clearGif() {
    setGif(null);
    // Same reason as clearPhoto: without resetting the value, picking the same GIF again fires no change.
    if (gifInput.current) gifInput.current.value = '';
    gifInput.current?.focus();
  }

  // SRS-201.12 (#1399) and SRS-201.13 (#1403): a chosen GIF is kept only when its format is one the
  // conversation accepts and it is within the size limit. The accept hint below filters what the picker
  // offers, but a student can still pick "All files", so the refusal has to happen here too. Saying why is
  // better than silently ignoring the file, and gifError names the format before the size when both are
  // wrong -- the file is the thing to fix, not its size.
  function reviewGif(files: FileList | null) {
    const chosen = chooseGif(files);
    if (!chosen) { setGif(null); return; }
    const refusal = gifError(chosen);
    if (refusal) {
      setError(refusal);
      setGif(null);
      if (gifInput.current) gifInput.current.value = '';
      return;
    }
    setError('');
    // One message carries one thing: choosing a GIF puts back a photo that was waiting, rather than
    // leaving two chosen and Send quietly picking one.
    clearPhotoSelection();
    setGif(chosen);
  }

  // Clearing without moving the focus, for when one choice replaces the other.
  function clearPhotoSelection() {
    setPhoto(null);
    if (photoInput.current) photoInput.current.value = '';
    if (cameraInput.current) cameraInput.current.value = '';
  }
  function clearGifSelection() {
    setGif(null);
    if (gifInput.current) gifInput.current.value = '';
  }

  // SRS-201.4 (#1015, #1016) and SRS-201.5 (#1018): a chosen file is kept only when its format is one the
  // conversation accepts and it is within the size limit.
  // The accept hint below filters what the picker offers, but a student can still pick "All files", so the
  // refusal has to happen here too. Saying why is better than silently ignoring the file.
  // SRS-201.22 (#1543): widened from FileList so a frame captured in the page goes through this exact
  // path. A second validation path for camera photos would be a second set of rules to keep in step.
  function reviewPhoto(files: ArrayLike<File> | null) {
    const chosen = choosePhoto(files);
    if (!chosen) { setPhoto(null); return; }
    const refusal = photoError(chosen);
    if (refusal) {
      setError(refusal);
      setPhoto(null);
      if (photoInput.current) photoInput.current.value = '';
      if (cameraInput.current) cameraInput.current.value = '';
      return;
    }
    setError('');
    // SRS-201.12 (#1399): the mirror of reviewGif -- one message carries one thing, so choosing a photo
    // puts back a GIF that was waiting.
    clearGifSelection();
    setPhoto(chosen);
  }

  // SRS-201.6 (#1022, #1023, #1024): send the chosen photo. It goes as form data rather than JSON because the
  // file is sent as it is, with no re-encoding in the browser. The server reads the sender from the token, so
  // the form carries nothing but the photo.
  // The chosen photo is only cleared once it has actually been sent, so a failed send keeps it for a retry --
  // the same rule the reply target follows.
  async function sendPhoto(file: File) {
    if (sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    setError('');
    try {
      const form = new FormData();
      form.append('photo', file);
      // SRS-NFR-29: five seconds, then the upload is failed rather than left hanging. The chosen photo
      // stays in the composer either way, so sending it again is one tap (SRS-NFR-30).
      const response = await uploadWithTimeout(
        `/api/conversations/${encodeURIComponent(conversationId)}/photos`,
        { method: 'POST', headers: { Authorization: `Bearer ${storedAccessToken() ?? ''}` }, body: form },
        PHOTO_SEND_TIMED_OUT,
      );
      const data = await response.json().catch(() => ({}));
      if (response.status === 404) { setHistory('denied'); return; }
      if (!response.ok) throw new Error(data.error || PHOTO_SEND_FAILED);
      addMessage(data.message);
      setMyStudentId((current) => current ?? data.message.sender_id);
      clearPhoto();
    } catch (err) {
      setError(err instanceof Error && !(err instanceof TypeError) ? err.message : PHOTO_SEND_FAILED);
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  // SRS-201.14 (#1405, #1407): send the chosen GIF. Form data rather than JSON, because the file goes as it
  // is -- a GIF re-encoded in the browser would stop animating, which is the whole point of SRS-201.15. The
  // server reads the sender from the token, so the form carries nothing but the GIF.
  // The chosen GIF is only cleared once it has actually been sent, so a failed send keeps it for a retry.
  // SRS-201.11: send a GIF chosen from the library. It needs no upload and no staging in the composer --
  // a tap in the panel is the whole decision -- so this goes straight out and closes the panel, the way
  // sendEmoji does. The reference is the only thing that travels; the file is already in the app.
  // SRS-201.11: a tap in the GIF tab sends it. It goes through deliver like a text or an emoji, so a
  // refused library GIF stays in the conversation marked "Not sent" with Retry beside it (SRS-201.17,
  // SRS-201.18) instead of vanishing behind a line of red text, which is what it used to do (#1435).
  function sendLibraryGif(gif: LibraryGif) {
    closePicker();
    void deliver({ kind: 'gif_library', gifReference: libraryGifReference(gif.id) });
  }

  // SRS-201.21: send the GIF behind a link the student pasted. The route opens the address, copies the
  // GIF and saves it exactly as an uploaded one, so what comes back is an ordinary gif_upload message.
  async function sendGifLink(url: string) {
    if (sendingRef.current) return;
    closePicker();
    sendingRef.current = true;
    setSending(true);
    setError('');
    try {
      const response = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}/gif-links`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${storedAccessToken() ?? ''}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 404) { setHistory('denied'); return; }
      if (!response.ok) throw new Error(data.error || GIF_LINK_SEND_FAILED);
      addMessage(data.message);
      setMyStudentId((current) => current ?? data.message.sender_id);
    } catch (err) {
      setError(err instanceof Error && !(err instanceof TypeError) ? err.message : GIF_LINK_SEND_FAILED);
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  async function sendGif(file: File) {
    if (sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    setError('');
    try {
      const form = new FormData();
      form.append('gif', file);
      // SRS-NFR-29: the same five seconds as the photo, from the same place.
      const response = await uploadWithTimeout(
        `/api/conversations/${encodeURIComponent(conversationId)}/gifs`,
        { method: 'POST', headers: { Authorization: `Bearer ${storedAccessToken() ?? ''}` }, body: form },
        GIF_SEND_TIMED_OUT,
      );
      const data = await response.json().catch(() => ({}));
      if (response.status === 404) { setHistory('denied'); return; }
      if (!response.ok) throw new Error(data.error || GIF_SEND_FAILED);
      addMessage(data.message);
      setMyStudentId((current) => current ?? data.message.sender_id);
      clearGif();
    } catch (err) {
      setError(err instanceof Error && !(err instanceof TypeError) ? err.message : GIF_SEND_FAILED);
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  // SRS-215.10 (#1557): send the recording waiting in the composer. The same shape as sendGif, because the
  // two are the same job -- an uploaded file that becomes a media asset and a message of its own kind.
  //
  // The recording is cleared only after the server has taken it. A failed send leaves it in the composer:
  // it cannot be recorded again, so throwing it away on an error would lose the thing the student made.
  async function sendVoice(recorded: { file: File; durationMs: number; peaks: number[] }) {
    if (sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    setError('');
    try {
      const form = new FormData();
      form.append('voice', recorded.file);
      // SRS-215.13 (#1560): the recorder's own clock. The encoder leaves no duration in the WebM, so
      // this is the only chance to record one without downloading the whole file back to measure it.
      form.append('duration', String(recorded.durationMs));
      // SRS-215.15: empty when the browser could not listen, which the server reads as no waveform.
      form.append('peaks', peaksForSend(recorded.peaks));
      const response = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}/voice`, {
        method: 'POST', headers: { Authorization: `Bearer ${storedAccessToken() ?? ''}` }, body: form,
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 404) { setHistory('denied'); return; }
      if (!response.ok) throw new Error(data.error || VOICE_SEND_FAILED);
      addMessage(data.message);
      setMyStudentId((current) => current ?? data.message.sender_id);
      setVoice(null);
    } catch (err) {
      setError(err instanceof Error && !(err instanceof TypeError) ? err.message : VOICE_SEND_FAILED);
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  // SRS-209.2 (#988): choosing a message moves the cursor to the message box, so the reply can be written at once.
  const messageInput = useRef<HTMLInputElement>(null);
  useEffect(() => { if (replyingTo) messageInput.current?.focus(); }, [replyingTo]);
  // The chosen message itself, and who sent it, for the bar above the composer.
  const replyTarget = findReplyTarget(messages, replyingTo);
  const replyTargetSender = replyTarget
    ? (replyTarget.sender_id === myStudentId ? 'you' : senders[replyTarget.sender_id]?.name ?? 'a member')
    : '';
  function clearReply() {
    if (replyingTo) replyButtons.current[replyingTo]?.focus();
    setReplyingTo(null);
  }
  async function react(messageId: string, emoji: string) {
    if (reactingRef.current) return;
    reactingRef.current = true;
    setReactionBusy(true);
    setError('');
    const remove = reactions[messageId]?.some((reaction) => reaction.mine && reaction.emoji === emoji) ?? false;
    try {
      // No student ID is sent: the server reads the student from the token.
      const token = await accessToken();
      const response = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/reaction`, {
        method: remove ? 'DELETE' : 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token ?? ''}` },
        body: remove ? undefined : JSON.stringify({ emoji }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Your reaction could not be saved. Please try again.');
      setReactions((current) => ({ ...current, [messageId]: data.reactions ?? [] }));
    } catch (err) {
      setError(err instanceof Error && !(err instanceof TypeError) ? err.message : 'Your reaction could not be saved. Please try again.');
    } finally {
      reactingRef.current = false;
      setReactionBusy(false);
    }
  }

  // SRS-213.1 (#324): outsiders see the same clear message as for a missing conversation, with no message box.
  if (history === 'denied') {
    return (
      <section className={`${styles.conversation} ${styles.unavailable}`} aria-label="Conversation">
          <span className={styles.avatar} aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
          </span>
          <h2 className={styles.emptyTitle}>This conversation isn’t available</h2>
          <p className={styles.emptyText}>It may not exist, or you may not be one of its participants.</p>
          <Link href="/messages" className={styles.backLink}>Back to Messages</Link>
      </section>
    );
  }

  return (
    <section className={`${styles.conversation} ${styles.hasBackground}`} aria-label="Conversation">
        <header className={styles.header}>
          {/* Tablets and phones show one panel at a time, so this returns to the Messages list there. */}
          <Link href="/messages" className={styles.backButton} aria-label="Back to Messages">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
          </Link>
          {/* SRS-216.3 (#1658): the end of the row’s journey; the list names these two as it starts. */}
          <span className={styles.avatar} data-travel="header-avatar" aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" /></svg>
          </span>
          <div className={styles.headerText}>
            {canInvite && naming ? (
              <GroupNameForm conversationId={conversationId} current={info.name} onCancel={() => setNaming(false)}
                onSaved={(name) => {
                  setInfo((current) => current && { ...current, name });
                  setNaming(false);
                  // The Messages list refreshes so it shows the new name too.
                  window.dispatchEvent(new Event(CHAT_ACTIVITY_EVENT));
                }} />
            ) : (
              <h2 className={styles.title} data-travel="header-title">
                {info?.kind === 'group'
                  ? <>
                      {info.name ?? 'Group chat'}
                      {canInvite && (
                        <button type="button" className={styles.renameButton} onClick={() => setNaming(true)} aria-label={info.name ? 'Rename group' : 'Name group'} title={info.name ? 'Rename group' : 'Name group'}>
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
                        </button>
                      )}
                      {info.role === 'owner' && <span className={styles.roleBadge}>Owner</span>}
                    </>
                  : peer
                    ? <Link href={`/students/${encodeURIComponent(peer.username)}`}>{peer.name}</Link>
                    : 'Conversation'}
              </h2>
            )}
            {/* SRS-214.5 (#1516): this line carries the friend's status, under their name, where a
                game name has room to be read. The live connection is named only when it is NOT
                healthy -- "Live updates on" reported that nothing was wrong, which the arriving
                messages already said, and it held the one line the status could use. Warnings stay:
                a connection the student cannot rely on is still something they must be told. */}
            <p className={styles.subtitle}>
              {info?.kind === 'group' && info.memberCount !== null &&
                <span>{info.memberCount} member{info.memberCount === 1 ? '' : 's'}{live === 'live' ? '' : ' ·'}</span>}
              <FriendStatus username={peer?.username} kind={info?.kind} />
              {live !== 'live' && <><span className={styles.dot} />{liveLabels[live]}</>}
            </p>
          </div>
          {canInvite && (
            <button type="button" className={styles.inviteButton} onClick={() => setInviting((open) => !open)} aria-expanded={inviting}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M19 8v6" /><path d="M22 11h-6" /></svg>
              Invite
            </button>
          )}
          {canInvite && inviting && <InvitePicker conversationId={conversationId} onClose={() => setInviting(false)} />}
          {/* SRS-204.1: any member can see who is in the group; only the owner gets the Make admin buttons. */}
          {/* #1222: who is in the group now is current information about a group this student has left.
              The database withholds it from them too, so there is nothing for this to show. */}
          {info?.kind === 'group' && !readOnly && (
            <button type="button" className={styles.inviteButton} onClick={() => setShowingMembers((open) => !open)} aria-expanded={showingMembers}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>
              Members
            </button>
          )}
          {showingMembers && info?.kind === 'group' && (
            <GroupMemberList conversationId={conversationId} viewerRole={info.role}
              onClose={() => { setShowingMembers(false); setReload((count) => count + 1); }} />
          )}
          {/* #847: on wide screens the Messages list sits beside the conversation, so this closes it and returns there.
              Tablets and phones use the back button instead. Nothing is changed or deleted. */}
          <Link href="/messages" className={styles.closeButton} aria-label="Close conversation" title="Close conversation">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
          </Link>
          {/* SRS-216.5 (#1660): the student's own choice of what this conversation looks like. */}
          <button type="button" className={styles.photoToggle} aria-label="Chat background"
            aria-expanded={backgroundOpen} onClick={() => setBackgroundOpen((open) => !open)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="9" cy="10" r="2" /><path d="m4 18 5-4 4 3 3-2 4 3" /></svg>
          </button>
        </header>

        {backgroundOpen && (
          <ChatBackgroundPicker current={background} onApply={chooseBackground}
            onClose={() => setBackgroundOpen(false)} />
        )}

        {/* Snipe is available only after the server confirms group membership. */}
        {myStudentId !== null && info?.kind === 'group' && <SnipePanel conversationId={conversationId} />}

        {/* SRS-216.5 (#1660): what the messages sit on. The id is on the element so a test, and a
            student's own devtools, can see which background is in use. */}
        <ol ref={messagesRef} className={styles.messages} aria-live="polite" data-background={background.image ? background.id : undefined}
          style={{
            ['--chat-ink' as string]: background.ink,
            ['--chat-chip' as string]: background.chip,
            // The picture goes in a variable, not straight into background-image, so the stylesheet can
            // lay the scrim over it for an upload (SRS-216.5, #1679) without the page knowing about it.
            // Only the variable. An inline background-image would win over the stylesheet, and the
            // stylesheet is where the scrim is laid over an upload (SRS-216.5, #1679).
            ...(background.image
              ? { ['--chat-photo' as string]: `url(${background.image})`,
                  backgroundColor: background.fallback ?? undefined }
              : {}),
          }}>
          {messages.length === 0
            ? <li className={styles.emptyMessages}>{history === 'loading' ? 'Loading messages…' : history === 'loaded' ? 'Send a message to start the conversation.' : 'No messages to show yet.'}</li>
            : messages.map((message, index) => {
              const mine = isLocalMessage(message) || message.sender_id === myStudentId;
              // SRS-201.9 (#800): an emoji message is shown larger, without a bubble, on the sender's side.
              // SRS-201.6 (#1024): a photo bubble holds the photo itself, so it drops the text padding.
              const bubble = `${styles.bubble}${mine ? ` ${styles.bubbleOwn}` : ''}${message.kind === 'emoji' ? ` ${styles.emojiBubble}` : ''}${message.kind === 'photo' || message.kind === 'gif_upload' || message.kind === 'gif_library' ? ` ${styles.photoBubble}` : ''}`;
              // SRS-211.1 (#831): every message is read out with its sender's name; in groups the name is also
              // shown above each run of messages from another member.
              const sender = mine ? 'You' : senders[message.sender_id]?.name ?? (info?.kind === 'group' ? 'A member' : peer?.name ?? 'Them');
              const showName = info?.kind === 'group' && !mine && messages[index - 1]?.sender_id !== message.sender_id;
              // SRS-211.2 (#1282): the photo follows the same run rule as the name, but in private
              // conversations as well as groups -- the name is a group-only affordance, a face is not.
              const showAvatar = !mine && messages[index - 1]?.sender_id !== message.sender_id;
              const senderPhoto = senders[message.sender_id]?.photo_url ?? null;
              const chips = sortReactions(reactions[message.id] ?? []);
              const picking = reactingTo === message.id;
              // SRS-209.1 (#986): a group message can be chosen as the target of a reply.
              // SRS-201.16 (#1368): canActOnMessage keeps replying, reacting and deleting off a message the
              // server has never seen. Each of those names a message by its id, and a local id names nothing.
              const canReply = !readOnly && canActOnMessage(message) && canSelectForReply(info?.kind, message);
              // SRS-211.5 (#1369): the one status this message shows, chosen between the send status
              // (SRS-201.16) and the read receipt (SRS-211.8). They share a slot, so only one can win,
              // and which one is a rule with tests rather than a ternary written here.
              const status = messageStatus(info?.kind, message, myStudentId, message.id === latestOwn);
              // A message that has not been sent has no sent time, so none is shown. The browser's clock is
              // on it for ordering only.
              const sentTime = isLocalMessage(message) ? '' : messageTime(message.sent_at);
              const replying = replyingTo === message.id;
              // SRS-209.5 (#998): what this message replies to, if anything still visible to this student.
              const quoted = replyQuote(message, replyTargets, messages, senders, myStudentId);
              const shows = replyIndication(message, quoted);
              return (
                <li key={message.id} aria-current={replying ? 'true' : undefined}
                  className={`${mine ? `${styles.message} ${styles.messageOwn}` : styles.message}${replying ? ` ${styles.messageReplyTarget}` : ''}`}>
                  {showName && <span className={styles.senderName} aria-hidden="true">{sender}</span>}
                  {shows === 'quote' && quoted && (
                    <span className={styles.quoted}>
                      <span className={styles.quotedWho}>{quoted.sender}</span>
                      {/* SRS-201.7: a reply to a photo has no text to quote, so the quote names what was
                          answered. The photo itself is already in the conversation just above. */}
                      <span className={styles.quotedText}>
                        {quoted.kind === 'photo' ? 'Photo' : quoted.kind === 'gif_upload' || quoted.kind === 'gif_library' ? 'GIF' : quoted.kind === 'emoji' ? quoted.text : replyPreview(quoted.text, 60)}
                      </span>
                    </span>
                  )}
                  {/* SRS-209.6 (#1001): the message is a reply, but its target cannot be shown to this student.
                      Saying so is clearer than leaving the reply looking like an ordinary message, and it
                      reveals nothing about a message they are not allowed to read. */}
                  {shows === 'unavailable' && (
                    <span className={`${styles.quoted} ${styles.quotedGone}`}>
                      <span className={styles.quotedText}>Original message unavailable</span>
                    </span>
                  )}
                  <div className={styles.bubbleRow}>
                    {/* SRS-211.2 (#1282): the sender's profile photo, beside their messages. Shown on the
                        first message of each run from another student -- the same rule the sender name
                        follows above -- so a burst of messages is not a column of repeated faces. The space
                        is held for the rest of the run, keeping the bubbles in line.
                        Not shown on the student's own messages: the requirement is about knowing who sent a
                        message, and your own side already says "You". Say the word and it is one line. */}
                    {!mine && (
                      showAvatar ? (
                        <span className={styles.messageAvatar} aria-hidden="true">
                          {senderPhoto
                            /* eslint-disable-next-line @next/next/no-img-element -- a signed URL from a
                               private bucket, expiring hourly; next/image would need the host allow-listed
                               and would cache it beyond its life. */
                            ? <img src={senderPhoto} alt="" className={styles.messageAvatarImage} loading="lazy" />
                            : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>}
                        </span>
                      ) : <span className={styles.messageAvatarSpacer} aria-hidden="true" />
                    )}
                    <p className={bubble}>
                      <span className={styles.srOnly}>
                        {quoted ? `${sender}, replying to ${quoted.sender}: ` : `${sender}: `}
                      </span>
                      {/* SRS-201.6 (#1024): the sender sees the photo they just sent, from the signed link the
                          send returned. Everyone else sees that a photo is there until the history gives them
                          a link of their own, which is SRS-201.7 along with refreshing a link that has expired. */}
                      {/* SRS-201.15 (#1411): a sent GIF, shown from the same signed link a photo uses. Its
                          own branch rather than joining the photo one: a GIF has no display copy to choose
                          between, and no delete control -- #1106 added that for photos only, and the route
                          behind it refuses anything that is not one. It is an <img>, so it animates; a
                          canvas or a poster frame here would show a still and lose the point of the card. */}
                      {/* SRS-201.11: a GIF from the library. Its own branch again, and the shortest one:
                          the reference is a path this app serves, so there is no signed link to wait for,
                          nothing to refresh and no unavailable state -- if this ever fails to load, the
                          build has lost a file, which is a deployment problem and not something to tell
                          the student about in the middle of a conversation. */}
                      {message.kind === 'gif_library'
                        ? <img className={styles.gifBubble} src={message.gif_reference}
                            alt={mine ? 'GIF you sent' : `GIF from ${sender}`} />
                        : message.kind === 'gif_upload'
                        ? message.photo_url && !brokenPhotos[message.id]
                          ? <img className={styles.photoMessage} src={message.photo_url}
                              alt={mine ? 'GIF you sent' : `GIF from ${sender}`} loading="lazy"
                              onError={() => photoFailed(message.id)} />
                          /* The same waiting state a photo uses: the history has not given this student a
                             link yet, or the one it gave has stopped working. */
                          : <span className={styles.photoPending}>{brokenPhotos[message.id] ? PHOTO_UNAVAILABLE : 'GIF'}</span>
                        /* SRS-215.13 (#1560): play it, pause it, and say how long it runs before anyone
                           presses anything. The waveform and seeking are SRS-215.15.
                           A recording with no link is still shown rather than hidden -- knowing a voice
                           message is there, and who sent it, is worth more than an empty gap, which is
                           the same choice the photo path makes. */
                        : message.kind === 'voice'
                        ? message.deleted
                          /* SRS-215.18 (#1565): the message keeps its place so the conversation still reads
                             in order and a reply that answered it still points somewhere, but the recording
                             is gone -- and no player is left behind to fail when pressed. */
                          ? <span className={`${styles.photoPending} ${styles.photoDeleted}`}>{VOICE_DELETED}</span>
                          : <>
                            <span className={styles.voiceMessage}>
                            <button type="button" className={styles.voicePlay} disabled={!message.voice_url}
                              aria-label={voicePlayLabel(playingVoice === message.id, voiceDurationLabel(message.duration_ms))}
                              onClick={() => setPlayingVoice((current) => togglePlaying(current, message.id))}>
                              <span aria-hidden="true">{playingVoice === message.id ? '❚❚' : '▶'}</span>
                            </button>
                            {/* SRS-215.15: the shape, and the way to move along it. A slider rather than
                                decoration -- it carries the value, takes arrow keys, and is what a screen
                                reader announces, so seeking does not depend on being able to aim at a
                                14-pixel bar. The bars inside are aria-hidden: they are the picture, and
                                reading out forty numbers would tell nobody anything. */}
                            <span
                              className={styles.voiceShape}
                              role="slider"
                              tabIndex={message.voice_url ? 0 : -1}
                              aria-label="Position in this voice message"
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-valuenow={Math.round((voiceAt[message.id] ?? 0) * 100)}
                              aria-valuetext={voiceDurationLabel(
                                Math.round((voiceAt[message.id] ?? 0) * (message.duration_ms ?? 0)),
                              ) || 'the start'}
                              ref={(element) => { voiceShape.current[message.id] = element; }}
                              onPointerDown={(event) => seekVoice(message.id, event)}
                              onPointerMove={(event) => { if (event.buttons === 1) seekVoice(message.id, event); }}
                              onKeyDown={(event) => nudgeVoice(message.id, event)}>
                              {hasWaveform(message.peaks)
                                /* barHeights decides how tall each stored peak is drawn; the stored
                                   numbers are the recording, not the picture. */
                                ? barHeights(message.peaks).map((height, index, all) => (
                                    <span key={index} aria-hidden="true"
                                      className={`${styles.voiceBar}${barPlayed(index, all.length, voiceAt[message.id] ?? 0) ? ` ${styles.voiceBarPlayed}` : ''}`}
                                      style={{ height: `${Math.max(8, height)}%` }} />
                                  ))
                                /* A recording sent before this card has no stored shape, and the only way
                                   to make one now would be to download and decode it -- the very fetch
                                   SRS-215.13 declined. A plain bar says where you are without lying about
                                   what the recording sounds like. */
                                : <span aria-hidden="true" className={styles.voicePlain}>
                                    <span className={styles.voicePlainFill}
                                      style={{ width: `${(voiceAt[message.id] ?? 0) * 100}%` }} />
                                  </span>}
                            </span>
                            {/* The duration, or the words when there is none. Every recording sent before
                                this card has no stored duration, and inventing 0:00 for them would be a
                                lie about a message somebody can hear. */}
                            <span className={styles.voiceDuration}>
                              {voiceDurationLabel(message.duration_ms) || 'Voice message'}
                            </span>
                            {message.voice_url && (
                              /* preload="none": a conversation can hold many recordings and none of them
                                 should be fetched until someone asks. The signed link (SRS-215.4) is what
                                 makes this element able to fetch at all. */
                              <audio preload="none" src={message.voice_url}
                                ref={(element) => { voiceAudio.current[message.id] = element; }}
                                onTimeUpdate={(event) => {
                                  const el = event.currentTarget;
                                  setVoiceAt((current) => ({ ...current, [message.id]: playedFraction(el.currentTime, el.duration) }));
                                }}
                                onEnded={() => {
                                  setVoiceAt((current) => ({ ...current, [message.id]: 0 }));
                                  setPlayingVoice((current) => (current === message.id ? null : current));
                                }} />
                            )}
                            {/* SRS-215.18 (#1565): always visible, like the photo's, and for the same
                                reason -- deleting is not an action anyone goes hunting for behind a
                                hover. It renders only on this student's own recordings, which the
                                database enforces again. */}
                            {!readOnly && canDeleteVoice(message, myStudentId) && (
                              <button type="button" className={styles.voiceDelete} onClick={() => setConfirmingDelete(message.id)}
                                aria-label="Delete your voice message" title="Delete voice message">
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h18" /><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /></svg>
                              </button>
                            )}
                            </span>
                            {/* The warning, before anything is removed. Below the player rather than over
                                it: a voice bubble is a small pill, and an overlay the size of the photo's
                                would have nowhere to go. */}
                            {confirmingDelete === message.id && (
                              /* span, not div, and span rather than p for the text: the bubble this sits
                                 inside is a <p>, which may contain neither. Nesting them is invalid HTML and
                                 React reports it as a hydration error, because the browser silently
                                 restructures the DOM to escape the paragraph. The CSS gives these spans the
                                 block and flex layout the elements would have had. */
                              <span className={styles.voiceConfirm} role="alertdialog" aria-label="Confirm deleting this voice message">
                                <span className={styles.voiceConfirmText}>{VOICE_DELETE_CONFIRM}</span>
                                <span className={styles.voiceConfirmActions}>
                                  <button type="button" className={styles.voiceConfirmCancel}
                                    onClick={() => setConfirmingDelete(null)}>Cancel</button>
                                  <button type="button" className={styles.voiceConfirmDelete} autoFocus
                                    onClick={() => void deleteVoice(message.id)}>Delete</button>
                                </span>
                              </span>
                            )}
                          </>
                        : message.kind === 'photo'
                        ? message.deleted
                          /* #1106: the message keeps its place so the conversation still reads in order and a
                             reply that answered it still points somewhere, but the photograph is gone. */
                          ? <span className={`${styles.photoPending} ${styles.photoDeleted}`}>{PHOTO_DELETED}</span>
                          : message.photo_url && !brokenPhotos[message.id]
                            ? <>
                                <img className={styles.photoMessage} src={message.photo_url}
                                  alt={mine ? 'Photo you sent' : `Photo from ${sender}`} loading="lazy"
                                  onError={() => photoFailed(message.id)} />
                                {/* #1106: on the photo itself rather than beside it, and always visible. A
                                    control that only appears on hover is fine for reacting or replying, which
                                    people go looking for; it is wrong for deleting, which nobody finds unless
                                    it is shown. It renders only on this student's own photos, which the
                                    database enforces again. */}
                                {!readOnly && canDeletePhoto(message, myStudentId) && (
                                  <button type="button" className={styles.photoDelete} onClick={() => setConfirmingDelete(message.id)}
                                    aria-label="Delete your photo" title="Delete photo">
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h18" /><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /></svg>
                                  </button>
                                )}
                                {/* #1106: the warning, on the photo, before anything is removed. */}
                                {confirmingDelete === message.id && (
                                  /* #1630: spans, not a div holding a p and a div. The bubble this sits
                                     inside is a <p>, which may contain neither, so the browser's parser
                                     closed the paragraph early and reparented this dialog -- which is
                                     positioned against the bubble it was supposed to be inside. The CSS
                                     supplies the block and flex layout the elements were giving. */
                                  <span className={styles.photoConfirm} role="alertdialog" aria-label="Confirm deleting this photo">
                                    <span className={styles.photoConfirmText}>{PHOTO_DELETE_CONFIRM}</span>
                                    <span className={styles.photoConfirmActions}>
                                      <button type="button" className={styles.photoConfirmCancel}
                                        onClick={() => setConfirmingDelete(null)}>Cancel</button>
                                      <button type="button" className={styles.photoConfirmDelete} autoFocus
                                        onClick={() => void deletePhoto(message.id)}>Delete</button>
                                    </span>
                                  </span>
                                )}
                              </>
                            : <span className={styles.photoPending}>{message.photo_url ? PHOTO_UNAVAILABLE : 'Photo'}</span>
                        : message.text}
                      {/* SRS-211.3 (#1281): the time, spoken after the sender and the message rather than
                          before them, so a screen reader reads who said what and then when.
                          SRS-201.16 (#1368): not on a message that has not been sent. It has no sent time,
                          and the status beside it says what is true instead. */}
                      {!isLocalMessage(message) && messageTimeFull(message.sent_at) && (
                        <span className={styles.srOnly}>{`, sent ${messageTimeFull(message.sent_at)}`}</span>
                      )}
                    </p>
                    {/* #1262 (SRS-210.1): the React button used to be hidden on a photo, because
                        socialu_react_to_message accepted only text and emoji and would always have refused.
                        20261117040000 widened it, so a photo is offered like any other existing message. */}
                    {!readOnly && canActOnMessage(message) && (
                    <button ref={(button) => { reactButtons.current[message.id] = button; }} type="button" className={styles.reactButton}
                      onClick={() => setReactingTo(picking ? null : message.id)} aria-expanded={picking}
                      aria-label={mine ? 'React to your message' : `React to ${sender}’s message`} title="React">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 11v1a10 10 0 1 1-9-10" /><path d="M8 14s1.5 2 4 2 4-2 4-2" /><path d="M9 9h.01" /><path d="M15 9h.01" /><path d="M16 5h6" /><path d="M19 2v6" /></svg>
                    </button>
                    )}
                    {canReply && (
                      <button ref={(button) => { replyButtons.current[message.id] = button; }} type="button" className={styles.replyButton}
                        onClick={() => setReplyingTo((current) => toggleReplyTarget(current, message.id))} aria-pressed={replying}
                        aria-label={mine ? 'Reply to your message' : `Reply to ${sender}’s message`}
                        title={replying ? 'Chosen for reply' : 'Reply'}>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 17l-5-5 5-5" /><path d="M4 12h11a5 5 0 0 1 5 5v2" /></svg>
                      </button>
                    )}
                  </div>
                  {chips.length > 0 && <ReactionChips reactions={chips} disabled={reactionBusy} onPick={(emoji) => void react(message.id, emoji)} />}
                  {/* SRS-211.3 (#1281): when it was sent, below the message. It closes the message rather
                      than sitting inside the bubble row, so reactions stay attached to the bubble they
                      belong to and the time reads as the message's footer. The list aligns it to the
                      student's own side or the other's, the same as the bubble above it.
                      The short label is for glancing at; dateTime and title carry the exact instant.
                      aria-hidden because the bubble already speaks it, after the sender and the text. */}
                  {(sentTime || status) && (
                    <span className={styles.messageMeta}>
                      {sentTime && (
                        <time className={styles.messageTime} aria-hidden="true"
                          dateTime={messageDateTimeAttribute(message.sent_at)} title={messageTimeFull(message.sent_at)}>
                          {sentTime}
                        </time>
                      )}
                      {/* SRS-201.16 (#1368) / SRS-211.5 (#1369): what happened to this message, in the slot
                          the read status already uses -- one state at a time, never two at once. Spoken,
                          because the bubble says nothing about it. */}
                      {/* SRS-201.16 / SRS-211.5 "Sending…" and "Not sent"; SRS-211.8 (#1283) "Read", which
                          is never shown in a group (SRS-211.9) and which the database backs by not sending
                          the field at all. One of them, or nothing -- messageStatus decides which. */}
                      {status && (
                        <span className={statusStyles[status.state]}>{status.label}</span>
                      )}
                      {/* SRS-201.18 (#1371): send it again, exactly as it was. Only on a message that has
                          actually failed -- while it is on its way there is nothing to retry, and once it
                          is saved it is no longer this message's to send. Always visible rather than
                          revealed on hover: a control nobody finds is a control that is not there, and
                          this is the only way back from a failed send. */}
                      {status?.state === 'failed' && (
                        <button type="button" className={styles.messageRetry}
                          onClick={() => void retrySend(message)} aria-label={retryDescription(message)}>
                          {RETRY_LABEL}
                        </button>
                      )}
                    </span>
                  )}
                  {picking && (
                    <ReactionPicker current={chips.find((reaction) => reaction.mine)?.emoji ?? null} disabled={reactionBusy} onClose={closeReactions}
                      onPick={(emoji) => { closeReactions(); void react(message.id, emoji); }} />
                  )}
                </li>
              );
            })}
        </ol>

        <div className={styles.footer}>
          {!atLatest && !picking && (
            <button type="button" className={styles.jump} onClick={() => scrollToLatest()}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5v14" /><path d="m19 12-7 7-7-7" /></svg>
              {unseen > 0 ? `${unseen} new message${unseen === 1 ? '' : 's'}` : 'Jump to latest'}
            </button>
          )}
          {history === 'failed' && (
            <p className={`${styles.error} ${styles.errorAbove}`} role="alert">
              {historyError} <button type="button" className={styles.retry} onClick={() => setReload((count) => count + 1)}>Try again</button>
            </p>
          )}
          {/* SRS-201.10: one panel for both. onUploadGif reaches the hidden #message-gif input in the
              composer below, which is still how a GIF is chosen from the device (SRS-201.12). */}
          {picking && (
            <MessagePicker disabled={sending} onPickEmoji={sendEmoji} onClose={closePicker}
              onPickGif={(gif) => void sendLibraryGif(gif)}
              onSendLink={(url) => void sendGifLink(url)}
              onUploadGif={() => { closePicker(); gifInput.current?.click(); }} />
          )}
          {/* SRS-209.2 (#988): while a message is chosen, the composer says which message the reply answers.
              The choice can be abandoned here as well as with Escape. */}
          {replyTarget && (
            <div className={styles.replyBar}>
              <span className={styles.replyBarMark} aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 17l-5-5 5-5" /><path d="M4 12h11a5 5 0 0 1 5 5v2" /></svg>
              </span>
              <span className={styles.replyBarText}>
                <span className={styles.replyBarWho}>Replying to {replyTargetSender}</span>
                <span className={styles.replyBarQuote}>{replyPreview(replyTarget.text)}</span>
              </span>
              <button type="button" className={styles.replyCancel} onClick={clearReply} aria-label="Cancel reply" title="Cancel reply">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
              </button>
            </div>
          )}
          {/* SRS-201.3 (#1013): what the student has chosen, so they can see it before sending and
              change their mind. Sending it is SRS-201.6. */}
          {photo && (
            <div className={styles.chosenPhoto}>
              <span className={styles.chosenPhotoMark} aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="m21 15-5-5L5 21" /></svg>
              </span>
              <span className={styles.chosenPhotoText}>{describeChosenPhoto(photo)}</span>
              <button type="button" className={styles.chosenPhotoRemove} onClick={clearPhoto}
                aria-label="Remove the chosen photo" title="Remove photo">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
              </button>
            </div>
          )}
          {/* SRS-201.12 (#1399): the chosen GIF, shown the same way as a chosen photo so the composer reads
              the same whichever was picked. Only one of the two can be on screen: see reviewGif. */}
          {gif && (
            <div className={styles.chosenPhoto}>
              <span className={styles.chosenPhotoMark} aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M13 9.5a2.5 2.5 0 1 0 0 5h1.5v-2" /><path d="M8 9.5v5" /></svg>
              </span>
              <span className={styles.chosenPhotoText}>{describeChosenGif(gif)}</span>
              <button type="button" className={styles.chosenPhotoRemove} onClick={clearGif}
                aria-label="Remove the chosen GIF" title="Remove GIF">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
              </button>
            </div>
          )}
          {/* #1222 (SRS-205.13, 207.5, 208.7, 213.5): the student kept the conversation, not their place in
              it. Every write still refuses them in the database, so the composer is replaced rather than
              disabled -- a greyed-out box invites them to try and then explains nothing. */}
          {readOnly ? (
            <div className={styles.readOnlyNotice}>
              <p className={styles.readOnlyText}>{FORMER_MEMBER_NOTICE}</p>
              {/* SRS-207.6 (#1264): the option to put it away for good. Offered here rather than on the list
                  row because this is where the student can see what they would be giving up. */}
              {canDeleteConversation(info) && !confirmingConversationDelete && (
                <button type="button" className={styles.conversationDelete} disabled={deletingConversation}
                  onClick={() => setConfirmingConversationDelete(true)}>
                  {DELETE_CONVERSATION_LABEL}
                </button>
              )}
              {/* The warning sits in the page, not in window.confirm, for the reason given at
                  confirmingDelete above: a suppressed dialog answers "no" without showing anything. */}
              {confirmingConversationDelete && (
                <div className={styles.conversationConfirm} role="alertdialog"
                  aria-label="Confirm removing this conversation from your Messages">
                  <p className={styles.conversationConfirmText}>{DELETE_CONVERSATION_CONFIRM}</p>
                  <div className={styles.conversationConfirmActions}>
                    <button type="button" className={styles.photoConfirmCancel} disabled={deletingConversation}
                      onClick={() => setConfirmingConversationDelete(false)}>Cancel</button>
                    <button type="button" className={styles.photoConfirmDelete} autoFocus disabled={deletingConversation}
                      onClick={() => void deleteConversation()}>
                      {deletingConversation ? 'Removing…' : 'Remove'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
          <>
          {/* SRS-201.22: above the composer, so while the camera is open the preview and the shutter are
              the one obvious thing. A captured frame goes to reviewPhoto -- exactly where a chosen file
              goes -- so there is one set of rules about what a conversation photo may be. */}
          {cameraOpen && (
            <MessageCamera id="message-camera-preview" onClose={() => setCameraOpen(false)}
              onCapture={(photo) => { setCameraOpen(false); reviewPhoto([photo]); }} />
          )}
          {/* SRS-215.5: the recorder opens where the camera does. A device panel belongs beside the
              composer it is feeding, and two permission panels that looked unalike would be two
              things to learn for one idea. */}
          {recorderOpen && (
            <MessageRecorder id="message-voice-recorder" onClose={() => setRecorderOpen(false)}
              onRecorded={(recorded, durationMs, peaks) => { setRecorderOpen(false); setVoice({ file: recorded, durationMs, peaks }); }} />
          )}
          {voice && !recorderOpen && (
            <p className={styles.voiceReady}>
              {/* SRS-215.13 (#1560): the length, not just the weight. A student judges a recording by
                  how long it is; kilobytes were all the composer could say before the duration was
                  carried, and they are still worth saying because the size limit is in megabytes. */}
              Voice message recorded ({voiceDurationLabel(voice.durationMs) || `${Math.max(1, Math.round(voice.file.size / 1024))} KB`})
              <button type="button" className={styles.cameraButton} onClick={() => setVoice(null)}>Remove</button>
            </p>
          )}
          <form className={styles.composer} onSubmit={send}>
            {/* SRS-201.10: one button for emoji and GIFs. It used to be the emoji button and the GIF
                button stood beside it; two icons for "say this without typing" is one too many, and the
                library needed somewhere to live that was not a fourth icon. */}
            <button ref={emojiButton} type="button" className={styles.emojiToggle} onClick={() => setPicking((open) => !open)}
              aria-expanded={picking} aria-label="Choose an emoji or a GIF" title="Emoji and GIFs">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M8 14s1.5 2 4 2 4-2 4-2" /><path d="M9 9h.01" /><path d="M15 9h.01" /></svg>
            </button>
            {/* SRS-201.3 (#1013): a hidden file input, opened by the Photo button beside it. The
                accept hint is left wide here; narrowing it to the supported formats is SRS-201.4. */}
            <input ref={photoInput} id="message-photo" type="file" accept={PHOTO_ACCEPT} className={styles.srOnly}
              onChange={(event) => reviewPhoto(event.target.files)} disabled={sending} />
            <label htmlFor="message-photo" className={styles.photoToggle} title="Choose a photo">
              <span className={styles.srOnly}>Choose a photo</span>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="m21 15-5-5L5 21" /></svg>
            </label>
            {/* SRS-201.6 (#1025): take the photo instead of choosing one. capture asks a phone for its camera
                directly; a browser that has none ignores the hint and opens the picker, which is a reasonable
                thing for this button to do rather than an error. What comes back is judged by the same rules. */}
            <input ref={cameraInput} id="message-camera" type="file" accept={PHOTO_ACCEPT} capture="environment"
              className={styles.srOnly} onChange={(event) => reviewPhoto(event.target.files)} disabled={sending} />
            {/* SRS-201.22 (#1543): open a camera in the page where the browser can open one. capture= above
                only means something to a phone; on a laptop it falls through to the file picker, which is
                choosing a photo rather than taking one. Where getUserMedia is missing this still clicks
                that input, so SRS-201.6 is the fallback rather than something removed. */}
            <button type="button" className={styles.photoToggle} title="Take a photo" disabled={sending}
              onClick={() => {
                if (typeof navigator.mediaDevices?.getUserMedia === 'function') { setCameraOpen(true); return; }
                cameraInput.current?.click();
              }}>
              <span className={styles.srOnly}>Take a photo</span>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z" /><circle cx="12" cy="13" r="3.5" /></svg>
            </button>
            {/* SRS-215.5 (#1552): record a voice message. No hidden input behind this one -- unlike a photo
                there is nothing to fall back to but typing, so the recorder itself says when it cannot
                open a microphone rather than this button quietly disappearing. */}
            <button type="button" className={styles.photoToggle} title="Record a voice message" disabled={sending}
              onClick={() => setRecorderOpen(true)}>
              <span className={styles.srOnly}>Record a voice message</span>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="11" rx="3" /><path d="M5 10v1a7 7 0 0 0 14 0v-1" /><path d="M12 18v4" /></svg>
            </button>
            {/* SRS-201.12 (#1399): a third hidden input for a GIF. accept is image/gif only -- the photo
                button takes the other formats, and a GIF sent through that one would be stored under the
                wrong upload context. Sending what is chosen here is SRS-201.14.
                SRS-201.10: it has no icon of its own any more. "Upload a GIF from this device" inside the
                GIF tab clicks it, so the input stays here, inside the form, and the panel reaches it
                through the ref rather than through a label it would have to render twice. */}
            <input ref={gifInput} id="message-gif" type="file" accept={GIF_ACCEPT} className={styles.srOnly}
              onChange={(event) => reviewGif(event.target.files)} disabled={sending} />
            <label htmlFor="message-text" className={styles.srOnly}>Message</label>
            <input ref={messageInput} id="message-text" className={styles.input} value={text} onChange={(event) => setText(event.target.value)}
              placeholder={replyTarget ? `Reply to ${replyTargetSender}…` : photo ? 'Photo ready to send…' : gif ? 'GIF ready to send…' : voice ? 'Voice message ready to send…' : 'Message…'} maxLength={500} autoComplete="off" disabled={sending} />
            {/* SRS-201.6 (#1024): Send is available for a chosen photo as well as for typed text.
                SRS-201.14 (#1405): and for a chosen GIF. A GIF message carries no text -- the schema
                forbids it -- so without gif here the button stays disabled with a GIF waiting in the
                composer, and the only way to send one would be to submit the form some other way.
                SRS-215.10 (#1557): and for a recording, for exactly the same reason. Since #1552 a kept
                recording has sat in the composer with no way to send it; this is the arm that ends that. */}
            <button type="submit" className={styles.send} disabled={sending || (!text.trim() && !photo && !gif && !voice)}
              aria-label={photo ? 'Send photo' : gif ? 'Send GIF' : voice ? 'Send voice message' : 'Send message'}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 2 11 13" /><path d="M22 2 15 22l-4-9-9-4 20-7Z" /></svg>
            </button>
          </form>
          </>
          )}
          {error && <p className={styles.error} role="alert">{error}</p>}
        </div>
      </section>
  );
}
