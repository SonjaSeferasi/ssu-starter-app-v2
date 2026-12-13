'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { friendsRequest } from '../../components/friends/client';
import styles from './messages.module.css';

type Friend = { username: string; name: string | null };
type Student = { username: string; name: string | null };

// SRS-200.1 (#314): choose a current friend and open the private conversation with them, reusing it if it exists.
// This is the same workflow as the profile and Friends page Message button (POST /api/friends, action "message"),
// which checks the friendship and blocks and finds or creates the conversation on the server (#312, #313).
export function FriendPicker({ onClose, onOpened, initialQuery = '' }: {
  onClose: () => void; onOpened: () => void;
  /** What the student had already typed in the panel's one search field, carried in rather than retyped. */
  initialQuery?: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [friends, setFriends] = useState<Friend[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState('');
  const [opening, setOpening] = useState<string | null>(null);
  // SRS-216.4 (#1659, task #1674): the students who are not friends yet. Same route, other view.
  const [others, setOthers] = useState<Student[] | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [asked, setAsked] = useState<string[]>([]);

  // Current friends only (the server excludes blocked and deactivated students); searching waits for a short pause.
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      friendsRequest(`?view=friends&q=${encodeURIComponent(query.trim())}`)
        .then((data) => {
          if (!active) return;
          setFriends(data.students ?? []);
          setHasMore(Boolean(data.hasMore));
          setError('');
        })
        .catch((reason) => {
          if (!active) return;
          setFriends([]);
          setError(reason instanceof Error ? reason.message : 'Friends could not be loaded.');
        });
    }, query ? 250 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [query]);

  // SRS-216.4: everyone else at this school. The discover view is the one the Friends page uses to find
  // somebody new, so this adds no way of reaching a student that did not already exist.
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      friendsRequest(`?view=discover&q=${encodeURIComponent(query.trim())}`)
        .then((data) => { if (active) setOthers(data.students ?? []); })
        .catch(() => { if (active) setOthers([]); });
    }, query ? 250 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [query]);

  async function open(username: string) {
    if (opening) return;
    setOpening(username);
    setError('');
    try {
      const data = await friendsRequest('', { action: 'message', username });
      if (!data.conversation_id) throw new Error('This conversation could not be opened.');
      onOpened();
      router.push(`/messages/${encodeURIComponent(data.conversation_id)}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'This conversation could not be opened.');
    } finally {
      setOpening(null);
    }
  }

  // SRS-216.4: a student who is not a friend gets a friend request, never an offer to message them.
  // Message requests from non-friends are descoped (SRS-200.2 and its twelve siblings), so a Message
  // button here would compose something that has nowhere to go.
  async function addFriend(username: string) {
    if (asking) return;
    setAsking(username);
    setError('');
    try {
      await friendsRequest('', { action: 'send', username });
      setAsked((current) => [...current, username]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'That friend request could not be sent.');
    } finally {
      setAsking(null);
    }
  }

  return (
    <div className={styles.picker}>
      <div className={styles.pickerTop}>
        <label htmlFor="friend-search" className={styles.srOnly}>Search people at your school</label>
        <input id="friend-search" className={styles.pickerSearch} placeholder="Search people…" value={query}
          onChange={(event) => setQuery(event.target.value)} autoFocus autoComplete="off" maxLength={100} />
        <button type="button" className={styles.retry} onClick={onClose}>Cancel</button>
      </div>
      {error && <p className={styles.listError} role="alert">{error}</p>}
      {!friends ? (
        <p className={styles.emptyList}>Loading friends…</p>
      ) : friends.length === 0 ? (
        <p className={styles.emptyList}>
          {query.trim() ? 'No friends match that name.' : <>You don’t have any friends yet. <Link href="/friends">Find friends</Link> to start a conversation.</>}
        </p>
      ) : (
        <ul className={styles.conversationList} aria-label="Friends">
          {friends.map((friend) => {
            const name = friend.name?.trim() || friend.username;
            return (
              <li key={friend.username}>
                <button type="button" className={styles.conversationItem} onClick={() => open(friend.username)} disabled={Boolean(opening)}>
                  <span className={styles.itemAvatar} aria-hidden="true">{name.charAt(0).toUpperCase()}</span>
                  <span className={styles.itemText}>
                    <span className={styles.itemName}>{name}</span>
                    <span className={styles.itemLine}><span className={styles.itemPreview}>{opening === friend.username ? 'Opening…' : `@${friend.username}`}</span></span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {hasMore && <p className={styles.pickerHint}>Showing the first 20 friends. Type a name to find others.</p>}

      {/* SRS-216.4 (#1659): everyone else at this school, and the only thing offered for them. */}
      {others && others.length > 0 && (
        <>
          <h3 className={styles.sheetSubtitle}>Other students at your school</h3>
          <ul className={styles.conversationList} aria-label="Other students">
            {others.map((student) => {
              const name = student.name?.trim() || student.username;
              const sent = asked.includes(student.username);
              return (
                <li key={student.username}>
                  <div className={styles.conversationItem}>
                    <span className={styles.itemAvatar} aria-hidden="true">{name.charAt(0).toUpperCase()}</span>
                    <span className={styles.itemText}>
                      <span className={styles.itemName}>{name}</span>
                      <span className={styles.itemLine}><span className={styles.itemPreview}>@{student.username}</span></span>
                    </span>
                    <button type="button" className={styles.retry} disabled={sent || asking === student.username}
                      onClick={() => addFriend(student.username)}>
                      {sent ? 'Request sent' : asking === student.username ? 'Sending…' : 'Add friend'}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className={styles.pickerHint}>
            You can message a friend straight away. Anyone else gets a friend request first.
          </p>
        </>
      )}
    </div>
  );
}
