import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { presenceLabels, type PresenceLocation } from '../lib/game-presence';
import { friendStatus, statusLabel, type OnlineSnapshot, type PresentFriend } from '../lib/online-presence';

// SRS-214.3 (#1497): a friend who is in a game is shown playing it, not merely Online.
//
// The mechanism is shared with SRS-214.2 on purpose: the labels are SS's (lib/game-presence.ts) and the
// precedence is decided by socialu_online_presence. Nothing is duplicated here. What these tests pin is
// that Chat actually carries a game through to the screen, and that it can never invent one.
const root = process.cwd();
const read = (path: string) => readFileSync(root + '/' + path, 'utf8');
const at = (ms: number) => new Date(Date.now() + ms).toISOString();
const playing = (location: PresenceLocation, expiresIn = 60000): PresentFriend =>
  ({ username: 'sam', name: 'Sam', status: 'playing', location, expiresAt: at(expiresIn) });
const snap = (friends: PresentFriend[]): OnlineSnapshot =>
  ({ visible: true, serverTime: new Date().toISOString(), friends });
const shown = (friends: PresentFriend[], now = new Date()) => {
  const friend = friendStatus(snap(friends), 'sam', now);
  return friend ? statusLabel(friend) : null;
};

describe('SRS-214.3 every supported game reaches the screen', () => {
  it.each(Object.keys(presenceLabels) as PresenceLocation[])('shows a friend in %s', (location) => {
    const label = shown([playing(location)]);
    expect(label).toBeTruthy();
    expect(label).not.toBe('Online');
  });

  it.each([
    ['jumpyland', 'Playing Jumpyland'],
    ['dormspace', 'Playing DormSpace'],
    ['world-explorer', 'Playing World Explorer'],
    ['game-room', 'In Game Room'],
  ] as const)('reads %s as "%s"', (location, expected) => {
    expect(shown([playing(location)])).toBe(expected);
  });

  it('covers every game SS supports, so a new one cannot be silently missed', () => {
    // If UR-630 gains a game, presenceLabels gains a key and this count moves with it.
    expect(Object.keys(presenceLabels)).toHaveLength(4);
  });
});

describe('SRS-214.3 playing beats Online, and the browser does not decide it', () => {
  it('shows the game when the server says playing', () => {
    expect(shown([playing('dormspace')])).toBe('Playing DormSpace');
  });

  it('falls back to Online when the game ends but a heartbeat remains', () => {
    expect(shown([{ username: 'sam', name: 'Sam', status: 'online', expiresAt: at(60000) }])).toBe('Online');
  });

  it('shows nothing once the session has run out', () => {
    // Not "Offline", and not a stale game. Nothing.
    expect(shown([playing('jumpyland', -1000)])).toBeNull();
  });

  it('never promotes an Online friend to playing on the client', () => {
    const source = read('components/presence/friend-status.tsx') + read('lib/online-presence.ts');
    // The only place 'playing' may be decided is the migration's CASE. If the client could set it,
    // a student could appear to be in a game they are not in.
    expect(source).not.toMatch(/status\s*=\s*'playing'/);
    expect(read('supabase/migrations/20261203120000_online_presence.sql'))
      .toMatch(/CASE WHEN game\.seen_at IS NOT NULL THEN 'playing' ELSE 'online' END/);
  });

  it('takes its labels from SS\u2019s module instead of keeping a second list', () => {
    const source = read('lib/online-presence.ts');
    expect(source).toContain("from './game-presence'");
    expect(source).toContain('presenceLabels[friend.location]');
  });
});

describe('SRS-214.3 showing a status is not an invitation to the game', () => {
  const source = read('components/presence/friend-status.tsx');

  it('renders a span, never a link or a button', () => {
    // "navigation does not accidentally launch/open the game merely by showing status."
    const component = source.slice(source.indexOf('export function FriendStatus'));
    expect(component).not.toMatch(/<Link\b/);
    expect(component).not.toMatch(/<a\b/);
    expect(component).not.toMatch(/<button\b/);
    expect(component).not.toContain('href');
  });

  it('marks a game differently from a plain Online, in style as well as words', () => {
    expect(source).toContain("friend.status === 'playing' ? `${styles.status} ${styles.playing}`");
    expect(read('components/presence/friend-status.module.css')).toContain('.playing');
  });
});

describe('SRS-214.3 the two publishers do not overlap', () => {
  it('leaves a game path to UR-630 and takes everything else', () => {
    // On a game path only GamePresencePublisher beats, so a student is never both Playing and Online,
    // and leaving the game cannot be cleared by a session this side never made.
    expect(read('components/presence/online-publisher.tsx')).toMatch(/if \(presenceLocation\(pathname\)\) return;/);
    expect(read('components/game-room/friend-presence.tsx')).toMatch(/if \(!location\) return;/);
  });
});
