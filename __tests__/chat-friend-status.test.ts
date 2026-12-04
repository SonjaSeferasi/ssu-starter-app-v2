import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// SRS-214.2 (#1496): the status beside a friend's name in Chat. vitest runs here with environment 'node'
// and there is no React testing library, so these read the components the way the chat tests already do.
// The behaviour they draw from -- expiry, labels, precedence -- is covered in __tests__/online-presence.test.ts.
const root = process.cwd();
const read = (path: string) => readFileSync(root + '/' + path, 'utf8');
const nude = (text: string) => text.split(/\r?\n/).map((line) => line.replace(/\/\/.*/, '')).join('\n');

describe('SRS-214.2 one snapshot for the whole of Chat', () => {
  const layout = read('app/messages/layout.tsx');

  it('provides it from the Chat layout, not from each page', () => {
    // /messages/[conversationId] renders the conversation list too; a provider in both pages would mean
    // two fetches and two timers for one line of text.
    expect(layout).toContain('FriendPresenceProvider');
    expect(nude(read('app/messages/page.tsx'))).not.toContain('FriendPresenceProvider');
    expect(nude(read('app/messages/[conversationId]/page.tsx'))).not.toContain('FriendPresenceProvider');
  });

  it('refreshes on a bounded timer and on focus, never per row', () => {
    const source = read('components/presence/friend-status.tsx');
    expect(source).toMatch(/REFRESH_MS = 30000/);
    expect(source).toContain("window.addEventListener('focus', load)");
    // One context for every row and the header. A fetch inside FriendStatus would be a poll per friend.
    expect(nude(source)).toMatch(/useContext\(SnapshotContext\)/);
    const component = nude(source).slice(nude(source).indexOf('export function FriendStatus'));
    expect(component, 'FriendStatus must not fetch on its own').not.toContain('fetch(');
  });

  it('clears the board rather than leaving a stale status when the answer is refused or malformed', () => {
    expect(read('components/presence/friend-status.tsx'))
      .toContain('setSnapshot(response.ok && validOnlineSnapshot(data) ? data : null)');
  });
});

describe('SRS-214.2 where the status appears', () => {
  it('sits beside the name on a Messages-list row', () => {
    const list = read('app/messages/conversation-list.tsx');
    expect(list).toContain('<FriendStatus username={conversation.username} kind={conversation.kind} />');
  });

  // SRS-214.5 (#1516) moved this from the title line to the line under the name. The requirement of
  // SRS-214.2 is that the status is in the open conversation's header, which it still is.
  it('appears in the open conversation header', () => {
    const page = read('app/messages/[conversationId]/page.tsx');
    expect(page).toContain('<FriendStatus username={peer?.username} kind={info?.kind} />');
  });

  it('shows nothing in a group', () => {
    // SRS-214.2 names an accepted friend in a private conversation. A status per member would be the
    // group roster the requirement explicitly does not build.
    const source = read('components/presence/friend-status.tsx');
    expect(source).toMatch(/kind && kind !== 'private' \? null :/);
  });
});

describe('SRS-214.2 the status is readable, not just coloured', () => {
  const source = read('components/presence/friend-status.tsx');
  const css = read('components/presence/friend-status.module.css');

  it('puts the words in the element and leaves the dot to decoration', () => {
    expect(source).toMatch(/<span className=\{styles\.dot\} aria-hidden="true" \/>/);
    expect(source).toMatch(/\{label\}/);
  });

  it('takes its words from statusLabel rather than writing its own', () => {
    expect(source).toContain('const label = statusLabel(friend);');
  });

  it('keeps a long game name from pushing the name out of a narrow row', () => {
    expect(css).toContain('text-overflow: ellipsis');
    expect(css).toMatch(/@media \(max-width: 480px\)/);
  });

  it('never renders the word Offline', () => {
    expect(nude(source).toLowerCase()).not.toContain('offline');
    expect(css.toLowerCase()).not.toContain('offline');
  });
});
