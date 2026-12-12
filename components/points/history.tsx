'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { accessToken } from '../../lib/account/session';
import { historyCategories, readHistoryPage, type PointsHistoryEntry } from '../../lib/points-history';
import { useNavigationSession } from '../navigation/social-shell';
import { SessionNotice } from '../navigation/section-page';
import styles from './points.module.css';

export function PointsHistory() {
  const session = useNavigationSession();
  return session === 'signed-in' ? <PointsHistoryContent /> : <SessionNotice state={session} redirectTo="/game-room/points" />;
}
export function PointsHistoryContent() {
  const [entries, setEntries] = useState<PointsHistoryEntry[]>([]);
  const [balance, setBalance] = useState<number | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [request, setRequest] = useState<{ before: string | null; attempt: number }>({ before: null, attempt: 0 });
  const epoch = useRef(0);
  useEffect(() => {
    const reset = () => { epoch.current++; setEntries([]); setBalance(null); setCursor(null); setError('');
      setRequest(previous => ({ before: null, attempt: previous.attempt + 1 })); };
    const storage = (event: StorageEvent) => { if (!event.key || event.key === 'access_token') reset(); };
    window.addEventListener('socialu-session-changed', reset); window.addEventListener('storage', storage);
    window.addEventListener('socialu-points-changed', reset); window.addEventListener('focus', reset);
    return () => {
      epoch.current++;
      window.removeEventListener('socialu-session-changed', reset); window.removeEventListener('storage', storage);
      window.removeEventListener('socialu-points-changed', reset); window.removeEventListener('focus', reset);
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController(); const current = ++epoch.current;
    setLoading(true); setError('');
    void (async () => {
      try {
        const token = await accessToken();
        if (controller.signal.aborted || epoch.current !== current) return;
        if (!token) throw new Error('Sign in to see your points history.');
        const response = await fetch('/api/points/history' + (request.before ? '?before=' + encodeURIComponent(request.before) : ''), {
          headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: controller.signal,
        });
        const body = await response.json(); const page = readHistoryPage(body);
        if (!response.ok || !page) throw new Error(typeof body?.error === 'string' ? body.error : 'Points history could not be loaded.');
        if (!controller.signal.aborted && epoch.current === current) {
          setEntries(previous => request.before ? [...previous, ...page.entries] : page.entries);
          setBalance(page.balance); setCursor(page.nextCursor);
        }
      } catch (failure) {
        if (!controller.signal.aborted && epoch.current === current) setError(failure instanceof Error ? failure.message : 'Points history could not be loaded.');
      } finally { if (!controller.signal.aborted && epoch.current === current) setLoading(false); }
    })();
    return () => controller.abort();
  }, [request]);
  return <main className={styles.page}>
    <Link href="/game-room">Back to Game Room</Link><h1>Your points history</h1>
    <p>Review every confirmed earning and purchase. Dates follow your device's local time.</p>
    <p role="status">{balance === null ? 'Balance unavailable until history loads.' : `Shared balance: ${balance.toLocaleString()} points${error ? ' · last confirmed' : ''}`}</p>
    <button disabled={loading} onClick={() => { setEntries([]); setBalance(null); setCursor(null); setRequest(p => ({ before: null, attempt: p.attempt + 1 })); }}>Refresh newest activity</button>
    {error && <p role="alert">{error} <button disabled={loading} onClick={() => setRequest(p => ({ ...p, attempt: p.attempt + 1 }))}>Retry</button></p>}
    {entries.length > 0 && <div className={styles.tableScroll} role="region" aria-label="Points history table" tabIndex={0}><table><caption>Confirmed balance changes, newest first</caption>
      <thead><tr><th scope="col">Date and time</th><th scope="col">Category</th><th scope="col">Source</th><th scope="col">Change</th><th scope="col">Balance after</th></tr></thead>
      <tbody>{entries.map(entry => <tr key={entry.id}>
        <td><time dateTime={entry.recordedAt}>{new Date(entry.recordedAt).toLocaleString()}</time></td>
        <td>{historyCategories[entry.category]}</td><td>{entry.source}</td>
        <td>{entry.change >= 0 ? '+' : ''}{entry.change.toLocaleString()}</td><td>{entry.balance.toLocaleString()}</td>
      </tr>)}</tbody></table></div>}
    {loading && <p role="status">Loading points history…</p>}
    {!loading && !error && balance !== null && entries.length === 0 && <p>No points activity yet. Your first confirmed reward or purchase will appear here.</p>}
    {cursor && !error && <button disabled={loading} onClick={() => setRequest(p => ({ before: cursor, attempt: p.attempt + 1 }))}>Load older activity</button>}
  </main>;
}
