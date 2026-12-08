'use client';
// SRS-214.4 (#1510): turn your own presence on or off without leaving Chat.
//
// SRS-214.1-214.3 put a friend's status in Chat, but the opt-in governing it is a checkbox inside Game
// Room's "Friends playing now" panel. A student who sees no statuses in Chat had nowhere in Chat to find
// out why. This is a second PLACE for the same setting, never a second setting: it writes through SS's
// existing PUT /api/game-room/presence, so there is one preference row and one meaning.
//
// Both switches stay in step. Saving announces 'socialu-presence-changed' -- the event her panel already
// listens to -- and this listens for it too, so changing it in either place updates the other without a
// reload, in this tab and in others.
import { useCallback, useEffect, useRef, useState } from 'react';
import { accessToken, storedAccessToken } from '../../lib/account/session';
import styles from './presence-visibility.module.css';

const endpoint = '/api/game-room/presence';
const CHANGED = 'socialu-presence-changed';
const TIMEOUT_MS = 10000;

function announce() {
  window.dispatchEvent(new Event(CHANGED));
  try { localStorage.setItem(CHANGED, crypto.randomUUID()); } catch { /* Storage may be disabled. */ }
}

export function PresenceVisibility() {
  // null means "not known yet". The switch is disabled until the server has told us, so it never shows
  // a guess that the account might not actually be in.
  const [visible, setVisible] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const busy = useRef(false);

  const read = useCallback(async () => {
    if (busy.current) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const token = await accessToken();
      if (!token) return;
      const response = await fetch(endpoint, { cache: 'no-store', signal: controller.signal, headers: { Authorization: `Bearer ${token}` } });
      const data = await response.json();
      if (response.ok && typeof data.visible === 'boolean' && !busy.current) { setVisible(data.visible); setProblem(''); }
    } catch { /* Leave the last confirmed value alone; a failed read is not a change. */ }
    finally { clearTimeout(timer); }
  }, []);

  useEffect(() => {
    void read();
    const storage = (event: StorageEvent) => { if (event.key === CHANGED) void read(); };
    window.addEventListener(CHANGED, read);
    window.addEventListener('focus', read);
    window.addEventListener('storage', storage);
    return () => {
      window.removeEventListener(CHANGED, read);
      window.removeEventListener('focus', read);
      window.removeEventListener('storage', storage);
    };
  }, [read]);

  async function save(next: boolean) {
    if (busy.current) return;
    const token = storedAccessToken();
    if (!token) { setProblem('Sign in to change your visibility.'); return; }
    busy.current = true; setSaving(true); setProblem('');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetch(endpoint, {
        method: 'PUT', cache: 'no-store', signal: controller.signal,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ visible: next }),
      });
      const data = await response.json();
      // The switch moves only on a confirmation. Anything else and it stays where it was, and says so --
      // a switch that shows a setting the account is not in is worse than one that admits it failed.
      if (!response.ok || data.visible !== next) throw new Error('unconfirmed');
      setVisible(next);
      announce();
    } catch {
      setProblem('That was not saved. The switch shows your last confirmed setting - try again.');
    } finally { clearTimeout(timer); busy.current = false; setSaving(false); }
  }

  return (
    <div className={styles.row}>
      <label className={styles.toggle}>
        <input type="checkbox" checked={visible === true} disabled={visible === null || saving}
          onChange={(event) => void save(event.target.checked)} />
        Show me as online
      </label>
      <p className={styles.hint}>Only accepted friends see this, in Chat and in Game Room.</p>
      {saving && <p role="status" className={styles.note}>Saving...</p>}
      {problem && <p role="alert" className={styles.note}>{problem}</p>}
    </div>
  );
}
