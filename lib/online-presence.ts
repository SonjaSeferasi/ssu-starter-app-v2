// SRS-214.1 / SRS-214.2 / SRS-214.3: whether a friend is reachable in Chat right now.
//
// Pure, for the same reason lib/chat-send-status.ts is: vitest runs here with environment 'node' and there
// is no React testing library, so a rule written inside a component could not be covered by a test.
//
// The shape of the thing. The server returns the friends it is willing to talk about -- opted in, accepted,
// not blocked, not expired -- and each carries a status of its own. A friend who is NOT in the list is
// hidden, opted out, or has gone quiet, and nothing here may tell those three apart. There is no 'offline'
// in this file and there must never be one: SRS-214.2 says an absent status is unknown, not away.
//
// Game labels come from lib/game-presence.ts, which is SS's (UR-630). This file reads them and adds none.

import { presenceLabels, type PresenceLocation } from './game-presence';

export type PresentFriend = {
  username: string;
  name: string;
  // SRS-214.3: a live game session wins over a plain heartbeat. The server decides it, not the browser.
  status: 'online' | 'playing';
  location?: PresenceLocation;
  expiresAt: string;
};

export type OnlineSnapshot = { visible: boolean; serverTime: string; friends: PresentFriend[] };

// The Chat page renders from this, so a malformed answer must not reach it. Mirrors validPresence.
export function validOnlineSnapshot(data: unknown): data is OnlineSnapshot {
  const snapshot = data as OnlineSnapshot;
  return !!snapshot
    && typeof snapshot.visible === 'boolean'
    && Number.isFinite(Date.parse(snapshot.serverTime))
    && Array.isArray(snapshot.friends)
    && snapshot.friends.every((friend) =>
      !!friend
      && typeof friend.username === 'string'
      && typeof friend.name === 'string'
      && (friend.status === 'online' || friend.status === 'playing')
      // A playing friend must say which game, and an online one must not claim a game it is not in.
      && (friend.status === 'playing'
        ? Object.prototype.hasOwnProperty.call(presenceLabels, friend.location as string)
        : friend.location === undefined || friend.location === null)
      && Number.isFinite(Date.parse(friend.expiresAt)));
}

// SRS-214.3: the words beside the name. 'game-room' is the one that does not already read as a sentence --
// presenceLabels calls it 'Game Room', which alone beside a name looks like a place, not an activity.
export function statusLabel(friend: PresentFriend): string {
  if (friend.status !== 'playing' || !friend.location) return 'Online';
  return friend.location === 'game-room' ? 'In Game Room' : presenceLabels[friend.location];
}

// What to show beside one person, or null for nothing to show.
//
// Expiry is checked here as well as on the server, because a snapshot sits in the page between refreshes
// and a stale one must not keep somebody lit up after their session has gone (SRS-214.3).
export function friendStatus(
  snapshot: OnlineSnapshot | null | undefined,
  username: string | null | undefined,
  now: Date = new Date(),
): PresentFriend | null {
  if (!snapshot || !username) return null;
  const friend = snapshot.friends.find((candidate) => candidate.username === username);
  if (!friend) return null;
  return Date.parse(friend.expiresAt) > now.getTime() ? friend : null;
}
