import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { friendStatus, statusLabel, validOnlineSnapshot, type OnlineSnapshot, type PresentFriend } from '../lib/online-presence';

const root = process.cwd();
const strip = (text: string) => text.split(/\r?\n/).map((line) => line.replace(/--.*/, '')).join('\n');
const at = (ms: number) => new Date(Date.now() + ms).toISOString();
const friend = (over: Partial<PresentFriend> = {}): PresentFriend =>
  ({ username: 'sam', name: 'Sam', status: 'online', expiresAt: at(60000), ...over });
const snap = (friends: PresentFriend[]): OnlineSnapshot =>
  ({ visible: true, serverTime: new Date().toISOString(), friends });

describe('SRS-214.1 what counts as a presence snapshot', () => {
  it('accepts a plain online friend and a playing one', () => {
    expect(validOnlineSnapshot(snap([friend(), friend({ status: 'playing', location: 'jumpyland' })]))).toBe(true);
  });

  it.each([
    ['a null friend', [null]],
    ['an unknown status', [{ ...friend(), status: 'offline' }]],
    ['playing with no game', [{ ...friend(), status: 'playing' }]],
    ['playing an inherited property', [{ ...friend(), status: 'playing', location: 'toString' }]],
    ['online that also claims a game', [{ ...friend(), location: 'dormspace' }]],
    ['an unparseable expiry', [{ ...friend(), expiresAt: 'soon' }]],
  ])('rejects %s', (_name, friends) => {
    expect(validOnlineSnapshot({ visible: true, serverTime: new Date().toISOString(), friends })).toBe(false);
  });

  it('has no notion of offline anywhere in the module', () => {
    // SRS-214.2: an absent friend is hidden, opted out or expired, and those are indistinguishable.
    // The moment this file can say "offline" it is guessing about somebody's whereabouts.
    const source = readFileSync(root + '/lib/online-presence.ts', 'utf8')
      .split(/\r?\n/).map((line) => line.replace(/\/\/.*/, '')).join('\n');
    expect(source.toLowerCase()).not.toContain("'offline'");
    expect(source.toLowerCase()).not.toContain('"offline"');
  });
});

describe('SRS-214.3 the words beside the name', () => {
  it.each([
    ['jumpyland', 'Playing Jumpyland'],
    ['dormspace', 'Playing DormSpace'],
    ['world-explorer', 'Playing World Explorer'],
    ['game-room', 'In Game Room'],
  ] as const)('labels %s as %s', (location, expected) => {
    expect(statusLabel(friend({ status: 'playing', location }))).toBe(expected);
  });

  it('calls a friend with no game Online', () => {
    expect(statusLabel(friend())).toBe('Online');
  });

  it('will not call someone Playing when the game is missing', () => {
    // A malformed row reaching this far should read as Online, never as a game nobody named.
    expect(statusLabel({ ...friend(), status: 'playing' })).toBe('Online');
  });
});

describe('SRS-214.2 reading one person out of the snapshot', () => {
  it('finds the friend by username', () => {
    expect(friendStatus(snap([friend()]), 'sam')?.name).toBe('Sam');
  });

  it.each([
    ['nobody is asked about', null],
    ['the friend is not in it', 'casey'],
  ])('shows nothing when %s', (_name, username) => {
    expect(friendStatus(snap([friend()]), username)).toBeNull();
  });

  it('shows nothing from an empty or missing snapshot', () => {
    expect(friendStatus(null, 'sam')).toBeNull();
    expect(friendStatus(snap([]), 'sam')).toBeNull();
  });

  it('drops a status whose session has run out', () => {
    // The page keeps a snapshot between refreshes. Without this check a stale one keeps somebody lit up
    // after their last heartbeat, which is exactly the false Online SRS-214.3 forbids.
    expect(friendStatus(snap([friend({ expiresAt: at(-1000) })]), 'sam')).toBeNull();
    expect(friendStatus(snap([friend({ expiresAt: at(1000) })]), 'sam')).not.toBeNull();
  });

  it('judges expiry against the clock it is given', () => {
    const soon = snap([friend({ expiresAt: at(30000) })]);
    expect(friendStatus(soon, 'sam', new Date(Date.now() + 10000))).not.toBeNull();
    expect(friendStatus(soon, 'sam', new Date(Date.now() + 90000))).toBeNull();
  });
});

describe('SRS-214.1 the migration behind it', () => {
  const sql = strip(readFileSync(root + '/supabase/migrations/20261203120000_online_presence.sql', 'utf8'));

  it('keeps its own sessions table rather than widening the game one', () => {
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS socialu.online_presence_sessions');
    // UR-630 is SS's. Altering her constraint would put non-game friends in "Friends playing now".
    expect(sql).not.toMatch(/ALTER TABLE socialu\.game_presence_sessions/);
    expect(sql).not.toMatch(/DROP CONSTRAINT/);
  });

  it('writes nothing of UR-630, and reads only what it must', () => {
    expect(sql).not.toMatch(/(INSERT INTO|UPDATE|DELETE FROM)\s+socialu\.game_presence_(sessions|preferences)/);
    expect(sql).toMatch(/SELECT visible INTO enabled FROM socialu\.game_presence_preferences/);
    expect(sql).toMatch(/FROM socialu\.game_presence_sessions/);
  });

  it('records nothing while visibility is off', () => {
    expect(sql).toMatch(/ELSIF enabled THEN[\s\S]{0,200}INSERT INTO socialu\.online_presence_sessions/);
  });

  it('expires a session sixty seconds after its last heartbeat', () => {
    expect((sql.match(/interval '60 seconds'/g) ?? []).length).toBeGreaterThanOrEqual(3);
  });

  it('lets a live game win over a plain heartbeat, on the server', () => {
    expect(sql).toMatch(/CASE WHEN game\.seen_at IS NOT NULL THEN 'playing' ELSE 'online' END/);
  });

  it('returns only a current, accepted, unblocked friend', () => {
    expect(sql).toContain('socialu.are_friends(me, s.student_id)');
    expect(sql).toContain('NOT socialu.is_blocked(me, s.student_id)');
    expect(sql).toContain('s.is_active');
    expect(sql).toContain('s.email_verified_at IS NOT NULL');
    expect(sql).toContain('NOT s.reverification_required');
  });

  it('answers a mutation about the caller alone', () => {
    expect(sql).toMatch(/RETURN jsonb_build_object\('visible', enabled\);/);
  });

  it('is server-only and never says offline', () => {
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.socialu_online_presence/);
    expect(sql).toContain('TO service_role');
    expect(sql.toLowerCase()).not.toContain('offline');
  });
});

describe('SRS-214.1 the publisher', () => {
  const source = readFileSync(root + '/components/presence/online-publisher.tsx', 'utf8');
  const shell = readFileSync(root + '/components/navigation/social-shell.tsx', 'utf8');

  it('stays silent on a supported game path', () => {
    // Otherwise one student is both Playing and Online, and the Chat precedence becomes a coin toss.
    expect(source).toMatch(/if \(presenceLocation\(pathname\)\) return;/);
  });

  it('beats inside the server expiry window', () => {
    expect(source).toMatch(/BEAT_MS = 30000/);
  });

  it('releases the session when the tab goes away', () => {
    expect(source).toContain("window.addEventListener('pagehide', leave)");
    expect(source).toContain('keepalive: true');
  });

  it('never beats from a signed-out page', () => {
    expect(shell).toContain("{session === 'signed-in' ? <OnlinePresencePublisher pathname={pathname} /> : null}");
    expect(source).toMatch(/if \(disposed \|\| current\.signal\.aborted \|\| !next\) return;/);
  });
});
