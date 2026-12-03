'use client';
// SRS-214.2 (#1496) / SRS-214.3 (#1497): whether a friend is reachable, beside their name in Chat.
//
// One snapshot per account, shared by every row and the conversation header through context, because the
// Messages list can hold many friends and a request per row would be a poll storm for one line of text.
//
// The browser decides nothing here. The server says who is visible and whether they are Online or in a
// game; this renders that and nothing else. A friend who is absent is simply not drawn -- they may be
// hidden, opted out or gone quiet, and SRS-214.2 says those three must look the same.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { accessToken } from '../../lib/account/session';
import { friendStatus, statusLabel, validOnlineSnapshot, type OnlineSnapshot } from '../../lib/online-presence';
import styles from './friend-status.module.css';

const endpoint = '/api/presence/online';
// Half the server's 60-second expiry, so a status that has gone stale disappears within one refresh.
const REFRESH_MS = 30000;

const SnapshotContext = createContext<OnlineSnapshot | null>(null);

export function FriendPresenceProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<OnlineSnapshot | null>(null);
  useEffect(() => {
    let disposed = false;
    let controller: AbortController | undefined;
    async function load() {
      if (disposed) return;
      controller?.abort();
      const current = new AbortController();
      controller = current;
      try {
        const token = await accessToken();
        if (disposed || !token) return;
        const response = await fetch(endpoint, {
          cache: 'no-store', signal: current.signal,
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await response.json();
        // A refusal or a malformed answer clears the board rather than leaving a stale status lit.
        if (!disposed) setSnapshot(response.ok && validOnlineSnapshot(data) ? data : null);
      } catch { if (!disposed) { /* Keep what we have; expiry in friendStatus still retires it. */ } }
    }
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    window.addEventListener('focus', load);
    return () => {
      disposed = true;
      clearInterval(timer);
      controller?.abort();
      window.removeEventListener('focus', load);
    };
  }, []);
  return <SnapshotContext.Provider value={snapshot}>{children}</SnapshotContext.Provider>;
}

// Re-reads the snapshot on a timer of its own so an expiring status disappears without a new request.
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

// SRS-214.2: groups get no status. The requirement names an accepted friend in a private conversation,
// and a row of statuses in a group would be the member roster this explicitly does not build.
export function FriendStatus({ username, kind }: { username: string | null | undefined; kind?: string | null }) {
  const snapshot = useContext(SnapshotContext);
  const now = useNow();
  const friend = useMemo(
    () => (kind && kind !== 'private' ? null : friendStatus(snapshot, username, now)),
    [snapshot, username, kind, now]);
  if (!friend) return null;
  const label = statusLabel(friend);
  return (
    <span className={friend.status === 'playing' ? `${styles.status} ${styles.playing}` : styles.status}>
      {/* The dot is decoration. The words are the status, for a screen reader and for anyone who cannot
          tell the colours apart. */}
      <span className={styles.dot} aria-hidden="true" />
      {label}
    </span>
  );
}
