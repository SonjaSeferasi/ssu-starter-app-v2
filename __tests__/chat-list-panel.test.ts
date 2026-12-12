import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// SRS-216.1 (#1655): one list, in one panel, beside the open conversation.
//
// What was wrong before this card: `/messages` and `/messages/[conversationId]` each rendered a
// ConversationListPanel of their own. On a wide window that looked right, but opening a conversation
// unmounted one list and mounted another -- a refetch and a lost scroll position on every open. And the list
// was hidden below 1081 pixels, so a 1024px laptop window showed a conversation with no list beside it,
// which is the thing this requirement exists to stop.
//
// vitest runs with environment 'node' and there is no React testing library, so these read the files the way
// the other Chat tests do.

const root = process.cwd();
const read = (path: string) => readFileSync(`${root}/${path}`, 'utf8');

const layout = read('app/messages/layout.tsx');
const index = read('app/messages/page.tsx');
const conversation = read('app/messages/[conversationId]/page.tsx');
const css = read('app/messages/messages.module.css');

/** The body of one @media block, so a test can say which width it is talking about. */
function mediaBlock(query: string): string {
  const start = css.indexOf(`@media (${query}) {`);
  if (start < 0) throw new Error(`no @media (${query}) in the stylesheet`);
  const end = css.indexOf('\n}', start);
  if (end < 0) throw new Error(`@media (${query}) is never closed`);
  return css.slice(start, end);
}

describe('SRS-216.1 one list, owned by the Chat layout', () => {
  it('the layout renders the panel and the route beside it', () => {
    expect(layout).toContain('<ConversationListPanel />');
    expect(layout).toContain('{children}');
    expect(layout).toMatch(/className=\{`\$\{styles\.page\}/);
  });

  it('neither page renders a list of its own', () => {
    for (const [name, source] of [['index', index], ['conversation', conversation]] as const) {
      expect(source, `${name} still renders a list`).not.toContain('<ConversationListPanel');
      expect(source, `${name} still imports the panel`).not.toContain('ConversationListPanel }');
    }
  });

  it('exactly one file in the app renders the panel', () => {
    const renders = ['app/messages/layout.tsx', 'app/messages/page.tsx', 'app/messages/[conversationId]/page.tsx']
      .filter((path) => read(path).includes('<ConversationListPanel'));
    expect(renders).toEqual(['app/messages/layout.tsx']);
  });

  it('the grid is the layout\'s, so neither page opens a <main> of its own', () => {
    expect(layout).toContain('<main');
    expect(index).not.toContain('<main');
    expect(conversation).not.toContain('<main');
  });

  it('one presence provider still wraps the whole area', () => {
    expect(layout).toContain('<FriendPresenceProvider>');
    expect(index).not.toContain('FriendPresenceProvider');
    expect(conversation).not.toContain('FriendPresenceProvider');
  });

  it('the layout knows a conversation is open from the address', () => {
    expect(layout).toContain('usePathname');
    expect(layout).toMatch(/\/\^\\\/messages\\\/\[\^\/\]\+\//);
    expect(layout).toContain('styles.withConversation');
  });

  it('the signed-out notice is shown once, by the layout', () => {
    expect(layout).toContain('<SessionNotice');
    expect(index).not.toContain('<SessionNotice');
  });
});

describe('SRS-216.1 the panel is drawn as a phone', () => {
  it('has a header of its own, dark, edge to edge', () => {
    expect(css).toMatch(/\.panelHeader \{[^}]*background: #0f4b31/);
    expect(css).toMatch(/\.panelHeader \{[^}]*color: #ffffff/);
    expect(css).toMatch(/\.listPanel \{ padding: 0; overflow: hidden/);
  });

  // SRS-216.4 (#1659) replaced the switch in this header with the control that opens it. The heading and
  // the student's own business are still what the header carries; the switch is one tap further in.
  it('puts the heading and the student\'s own controls inside that header', () => {
    const list = read('app/messages/conversation-list.tsx');
    const header = list.slice(list.indexOf('styles.panelHeader'), list.indexOf('styles.panelBody'));
    expect(header).toContain('styles.heading');
    expect(header).toContain('aria-label="Your status"');
    expect(header).toContain('aria-label="New message"');
  });

  it('keeps the heading readable on the dark header', () => {
    expect(css).toMatch(/\.heading \{[^}]*color: #ffffff/);
  });
});

describe('SRS-216.1 the two are shown together down to 768 pixels', () => {
  it('narrows the list rather than hiding it between 768 and 1080', () => {
    const block = mediaBlock('max-width: 1080px');
    expect(block).toContain('grid-template-columns: minmax(0, 240px) minmax(0, 1fr)');
    expect(block, 'the list is still hidden above 768').not.toContain('.listPanel { display: none');
    expect(block).not.toContain('.withConversation .listPanel');
  });

  it('shows one of the two below 768, with a way back to the list', () => {
    const block = mediaBlock('max-width: 767px');
    expect(block).toContain('.withConversation .listPanel, .emptyConversation { display: none; }');
    expect(block).toContain('.backButton { display: grid; }');
  });

  it('no longer turns at 900, the width that used to hide the list', () => {
    expect(css).not.toContain('@media (max-width: 900px)');
  });

  it('the clause\'s number appears in the stylesheet, so it can be found', () => {
    expect(css).toContain('SRS-216.1');
    expect(css).toMatch(/768/);
  });
});
