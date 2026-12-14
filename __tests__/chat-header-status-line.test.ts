import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// SRS-214.5 (#1516): the conversation header's second line carries the friend's status instead of a
// notice that the live connection is healthy. vitest runs here with environment 'node' and there is no
// React testing library, so these read the source the way the other Chat tests do. What the status
// itself says -- expiry, labels, a game beating Online -- is covered in __tests__/online-presence.test.ts.
const root = process.cwd();
const read = (path: string) => readFileSync(root + '/' + path, 'utf8');
const page = read('app/messages/[conversationId]/page.tsx');
const css = read('app/messages/messages.module.css');

// The element between an opening tag and its closing tag, so a test can say WHERE something sits
// rather than only that the file mentions it somewhere.
function block(open: string, close: string): string {
  const start = page.indexOf(open);
  if (start < 0) throw new Error(`${open} is not in the conversation page`);
  const end = page.indexOf(close, start);
  if (end < 0) throw new Error(`${open} is never closed by ${close}`);
  return page.slice(start, end);
}
// The opening tag is matched without its closing '>' so that an attribute added later -- SRS-216.3
// put data-travel on the title for the travelling header -- does not stop this file from collecting.
const titleLine = block('<h2 className={styles.title}', '</h2>');
const statusLine = block('<p className={styles.subtitle}', '</p>');

describe('SRS-214.5 the header line under the name', () => {
  it("carries the friend's status", () => {
    expect(statusLine).toContain('<FriendStatus username={peer?.username} kind={info?.kind} />');
  });

  it('leaves the name line to the name', () => {
    // A game name is long. Beside the name it crowded it; on its own line it has room.
    expect(titleLine).toContain('{peer.name}');
    expect(titleLine, 'the status moved off the title line').not.toContain('FriendStatus');
  });

  it('is the only place the header draws a status', () => {
    expect(page.split('<FriendStatus').length - 1).toBe(1);
  });
});

describe('SRS-214.5 a working connection is not announced', () => {
  it('names the connection only when it is not healthy', () => {
    expect(statusLine).toContain("{live !== 'live' &&");
    // The old line drew a label on every state, healthy included.
    expect(page).not.toContain("live === 'live' ? styles.dotLive : styles.dot");
  });

  it('still tells the student when the connection is one they cannot rely on', () => {
    // Removing the reassurance must not remove the warning: a paused or unavailable stream means
    // messages may not be arriving, and that is the student's business.
    expect(statusLine).toContain('{liveLabels[live]}');
    for (const state of ['connecting', 'offline', 'unavailable', "'signed-out'"]) {
      expect(page, `${state} must still have a label`).toContain(state);
    }
  });

  it('no longer carries the healthy-connection wording', () => {
    expect(statusLine).not.toContain('Live updates on');
  });
});

describe('SRS-214.5 the other shapes of the line', () => {
  it('keeps the member count in a group and asks for no presence there', () => {
    expect(statusLine).toContain('info.memberCount');
    // FriendStatus itself returns null for a group; the header hands it the kind so it can.
    expect(statusLine).toContain('kind={info?.kind}');
  });

  it('separates the member count from a warning only when a warning follows it', () => {
    expect(statusLine).toContain("{live === 'live' ? '' : ' ·'}");
  });

  it('takes no room when there is nothing to say', () => {
    // A DM with a healthy connection and a friend who is hidden or quiet leaves this line empty.
    expect(css).toContain('.subtitle:empty { display: none; }');
  });

  it('leaves no dead style behind for the retired healthy dot', () => {
    expect(css).not.toContain('dotLive');
    expect(page).not.toContain('dotLive');
  });

  it('never writes the word Offline about a friend', () => {
    expect(statusLine.toLowerCase()).not.toContain('offline');
  });
});
