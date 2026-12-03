'use client';
// SRS-214.1 (#1495): says "I am here" from ordinary SocialU pages, so an opted-in friend can be Online
// in Chat and not only inside a game.
//
// It stays out of the way of UR-630. On a supported game path presenceLocation() names the game and
// GamePresencePublisher is already beating; this publisher does nothing there, so one student is never
// both Playing and separately Online, and leaving a game cannot clear a game session this file never made.
//
// Nothing here asserts a status. The server records a heartbeat only while visibility is ON, and every
// session expires 60 seconds after its last beat, so a closed laptop goes quiet by itself.
import { useEffect } from 'react';
import { accessToken } from '../../lib/account/session';
import { presenceLocation } from '../../lib/game-presence';

const endpoint = '/api/presence/online';
// The same cadence as the game publisher, comfortably inside the server's 60-second expiry.
const BEAT_MS = 30000;
const TIMEOUT_MS = 10000;
const changed = 'socialu-presence-changed';

export function OnlinePresencePublisher({ pathname }: { pathname: string }) {
  useEffect(() => {
    // A supported game is SS's to publish. Anything else is ours.
    if (presenceLocation(pathname)) return;
    const sessionId = crypto.randomUUID();
    let disposed = false;
    let busy = false;
    let token: string | null = null;
    let controller: AbortController | undefined;

    function leave() {
      controller?.abort();
      // keepalive so closing the tab still releases the session instead of waiting for it to expire.
      if (token) {
        void fetch(endpoint, {
          method: 'DELETE', keepalive: true,
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId }),
        }).catch(() => {});
      }
    }

    async function beat() {
      if (disposed || busy) return;
      busy = true;
      const current = new AbortController();
      controller = current;
      const timer = setTimeout(() => current.abort(), TIMEOUT_MS);
      try {
        const next = await accessToken();
        // Signed out: no token, no heartbeat, and the session expires on its own.
        if (disposed || current.signal.aborted || !next) return;
        token = next;
        await fetch(endpoint, {
          method: 'POST', cache: 'no-store', signal: current.signal,
          headers: { Authorization: `Bearer ${next}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId }),
        });
      } catch { /* A failed beat is silence, never an invented status. The session expires server-side. */ }
      finally { clearTimeout(timer); busy = false; }
    }

    const storage = (event: StorageEvent) => { if (event.key === changed) void beat(); };
    void beat();
    const interval = setInterval(() => void beat(), BEAT_MS);
    window.addEventListener(changed, beat);
    window.addEventListener('focus', beat);
    window.addEventListener('pageshow', beat);
    window.addEventListener('pagehide', leave);
    window.addEventListener('storage', storage);
    return () => {
      disposed = true;
      clearInterval(interval);
      leave();
      window.removeEventListener(changed, beat);
      window.removeEventListener('focus', beat);
      window.removeEventListener('pageshow', beat);
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('storage', storage);
    };
  }, [pathname]);
  return null;
}
