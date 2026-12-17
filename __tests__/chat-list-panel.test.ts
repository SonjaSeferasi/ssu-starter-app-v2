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

/** The body of one @container block, so a test can say which width of WHICH element it means. */
function containerBlock(name: string, query: string): string {
  const start = css.indexOf(`@container ${name} (${query}) {`);
  if (start < 0) throw new Error(`no @container ${name} (${query}) in the stylesheet`);
  const end = css.indexOf('\n}', start);
  if (end < 0) throw new Error(`@container ${name} (${query}) is never closed`);
  return css.slice(start, end);
}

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
    // The flat #0f4b31 became a gradient in the 12 December restyle; what the test is for is that the
    // header is dark, light-on-dark, and runs to the panel's edges.
    expect(css).toMatch(/\.panelHeader \{[^}]*background: linear-gradient\(170deg, #11543a/);
    expect(css).toMatch(/\.panelHeader \{[^}]*color: #ffffff/);
    expect(css).toMatch(/\.listPanel \{\s*container-type: inline-size;/);
    expect(css).toMatch(/\.listPanel \{[\s\S]{0,120}padding: 0 0 14px; overflow: hidden/);
  });

  // SRS-216.4 (#1659) replaced the switch in this header with the control that opens it. The heading and
  // the student's own business are still what the header carries; the switch is one tap further in.
  it('puts the heading and the student\'s own controls inside that header', () => {
    const list = read('app/messages/conversation-list.tsx');
    const header = list.slice(list.indexOf('styles.panelHeader'), list.indexOf('styles.panelBody'));
    expect(header).toContain('styles.heading');
    expect(header).toContain('aria-label="Your status"');
    expect(header).toContain("aria-label={tab === 'groups' ? 'New group' : 'New message'}");
  });

  it('keeps the heading readable on the dark header', () => {
    expect(css).toMatch(/\.heading \{[^}]*color: #ffffff/);
  });
});

describe('SRS-216.1 the two are shown together until they no longer fit', () => {
  it('gives the panel a phone\'s proportions when there is room', () => {
    // At 300px against a box as tall as the window -- 948px at 1080 -- the panel read as a strip, not a
    // phone. 360 brings it to about 1:2.6. The breakpoint below has to move with it: the pair needs
    // 360 + 16 + the conversation's own 500px minimum, plus 56 of padding, which is 932.
    expect(css).toContain('grid-template-columns: minmax(0, 360px) minmax(500px, 1fr)');
    expect(css).toContain('@container chat (max-width: 940px) {');
  });

  it('narrows the list rather than hiding it while both still fit', () => {
    const block = containerBlock('chat', 'max-width: 940px');
    expect(block).toContain('grid-template-columns: minmax(0, 240px) minmax(0, 1fr)');
    expect(block, 'both are still shown here').not.toContain('.listPanel { display: none');
    expect(block).not.toContain('.withConversation .listPanel');
  });

  it('shows one of the two below that, with a way back to the list', () => {
    const block = containerBlock('chat', 'max-width: 700px');
    expect(block).toContain('.withConversation .listPanel, .emptyConversation { display: none; }');
    expect(block).toContain('.backButton { display: grid; }');
  });

  it('leaves the window nothing to say about the layout', () => {
    // Both rule sets used to carry the same properties at nearly the same widths -- the frame's queries
    // and a @media block at 767 -- and source order decided which won. At a 767px window with the
    // navigation on top the frame is still wide, so the window's rules produced a full-width column
    // instead of the phone, and at 768 with the side rail the frame is narrow and they disagreed the
    // other way. The frame's own width is what the student sees, so it decides alone.
    const block = mediaBlock('max-width: 767px');
    expect(block).toContain('.page { padding: 16px; }');
    for (const owned of ['grid-template-columns', '.listPanel', '.conversationList', '.backButton',
                         '.closeButton', '.header {', '.emptyConversation']) {
      expect(block, `${owned} belongs to the frame's queries now`).not.toContain(owned);
    }
    expect(css, 'the 1080px block said 240px columns too').not.toContain('@media (max-width: 1080px)');
  });

  it('wraps the phone header from the frame, so a narrow phone is not a narrow window', () => {
    // SRS-510.1 (#622): one header row left the title about 0px wide at this size.
    const block = containerBlock('chat', 'max-width: 700px');
    expect(block).toContain('.header { flex-wrap: wrap;');
    expect(block).toContain('.headerText { flex: 1 1 64px; }');
  });

  it('no longer turns at 900, the width that used to hide the list', () => {
    expect(css).not.toContain('@media (max-width: 900px)');
  });

  it('the clause\'s number appears in the stylesheet, so it can be found', () => {
    expect(css).toContain('SRS-216.1');
    expect(css).toMatch(/768/);
  });
});

describe('SRS-216.1 the conversation is a box, not a column of page', () => {
  it('is the same height as the phone beside it, and sticks there', () => {
    // Both take the window less the application header and the page's own padding, from the same
    // expression, so the two columns are the same length whatever the window is.
    // One formula, in variables, because the navigation moves: side, top or bottom (Preferences). Both
    // boxes read the same three.
    const height = 'height: calc(100dvh - var(--chat-chrome-top) - var(--chat-chrome-bottom) - 2 * var(--chat-gap))';
    expect(css).toMatch(new RegExp(`\\.listPanel \\{[^}]*${height.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    expect(css).toMatch(new RegExp(`\\.conversation \\{[^}]*${height.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    expect(css).toMatch(/\.conversation \{[^}]*position: sticky/);

    // The chrome each placement actually takes, measured in the app: a 61px row on top, an 85px bar
    // along the bottom. Before this the boxes subtracted the header only, so on top the conversation ran
    // 33px past the window and took the composer with it.
    expect(css).toContain("[data-navigation='top']) .page { --chat-chrome-top: calc(var(--header-height, 76px) + 61px); }");
    expect(css).toContain("[data-navigation='bottom']) .page { --chat-chrome-bottom: 85px; }");
    // And the composer needs no allowance of its own now; it was being shoved 85px up the inside.
    expect(css).not.toMatch(/\[data-navigation='bottom'\]\) \.footer \{ bottom:/);
  });

  it('scrolls the messages inside itself, not the page', () => {
    // It used to be as tall as its messages, so reading one scrolled the whole page and the composer
    // walked off the bottom. min-height: 0 is what lets a flex child actually scroll.
    expect(css).toMatch(/\.conversation \{[^}]*overflow: hidden/);
    expect(css).toMatch(/\.messages \{ flex: 1; min-height: 0;[^}]*overflow-y: auto/);
  });

  it('holds the picture against the box while the messages move over it', () => {
    // fixed was the answer when the box was as tall as the page; with a box of its own height, the
    // default pins the picture to the box, which is what was wanted all along.
    expect(css).toContain('background-attachment: scroll;');
    expect(css).not.toContain('background-attachment: fixed;');
  });

  it('keeps the header and the composer as rows of the box, not stuck to the window', () => {
    // The header stuck at var(--header-height), which in a box of its own height pushed it 77px down the
    // inside with nothing above it. The composer stays positioned, because Jump to latest hangs off it.
    // SRS-216.6: the header is positioned again, but relative rather than sticky -- Invite friends and
    // Members hang off it and need it as their containing block. __tests__/chat-panels-anchor.test.ts
    // holds that end; what matters here is only that it is not stuck to the window again.
    expect(css).toMatch(/\.header \{ position: relative;/);
    expect(css).not.toMatch(/\.header \{ position: sticky/);
    expect(css).toMatch(/\.footer \{ position: relative;/);
    // And the offset the Snipe bar reads is zero now, for the same reason.
    expect(css).toContain('--below-header: 0px;');
  });

  it('leaves the Snipe section room on the Messages home', () => {
    // .conversation is a box as tall as the window less the application header. The empty column shares
    // its look, and when it took that height too, the Snipe section underneath went off the bottom.
    expect(css).toMatch(/\.emptyConversation \{[^}]*position: static; height: auto; flex: 1 1 auto/);
    const column = readFileSync(
      `${process.cwd()}/components/snipe/snipe-sharing-permissions.module.css`, 'utf8');
    expect(column).toMatch(/\.column \{[^}]*height: 100%/);
  });

  it('fills the column it shares with Snipe rather than its own sentence', () => {
    // align-self: start comes from .conversation, where it stops the GRID stretching the box down the
    // page. Inside the Snipe column's flex column the same property works across instead: measured at
    // 1920, the panel shrank to 413px in a 908px column while the Snipe bar below ran the full width.
    expect(css).toMatch(/\.emptyConversation \{[^}]*align-self: stretch/);
  });

  it('switches layout on Chat\'s own width, not the window\'s', () => {
    // The navigation rail takes 300px of a side-navigation window, so a 940px window leaves Chat 640 --
    // and the conversation was crushed into a column one letter wide while the media query, looking at
    // the window, saw plenty of room. A container cannot style itself, hence the frame.
    expect(css).toContain('.chatFrame { container-type: inline-size; container-name: chat; }');
    const layout = readFileSync(`${process.cwd()}/app/messages/layout.tsx`, 'utf8');
    expect(layout).toContain('<div className={styles.chatFrame}>');

    expect(css).toContain('@container chat (max-width: 940px) {');
    expect(css).toContain('@container chat (max-width: 700px) {');
    // Below the narrow one there is one phone, not two squeezed columns, and it keeps the panel's width.
    const narrow = css.slice(css.indexOf('@container chat (max-width: 700px) {'));
    expect(narrow).toContain('.page { grid-template-columns: minmax(0, 1fr); justify-items: center; }');
    expect(narrow).toMatch(/max-width: 420px;/);
    expect(narrow).toContain('.withConversation .listPanel, .emptyConversation { display: none; }');
    expect(narrow).toContain('.backButton { display: grid; }');
    // Drawn as the phone it replaces.
    expect(narrow).toMatch(/\.conversation \{ border-radius: 34px/);
  });

  it('declares those queries after the rules they have to beat', () => {
    // Same weight, so source order decides: written earlier in the file, the 34px radius lost to the
    // plain .conversation rule and the phone came out with 16px corners.
    expect(css.indexOf('@container chat (max-width: 700px) {')).toBeGreaterThan(css.indexOf('.listPanel, .conversation { border'));
  });

  it('sizes the header from the panel rather than the window', () => {
    // The grid gives this column 360px at one window size and 240 at another, so a heading sized from
    // the viewport put the gear through the word Messages in between. The panel is the container.
    expect(css).toContain('container-name: phone;');
    expect(css).toContain('@container phone (max-width: 290px) {');
    expect(css).toContain('@container phone (max-width: 250px) {');
    expect(css).toContain('@container phone (max-width: 215px) {');
    expect(css).not.toContain('clamp(22px, 2.2vw');
    // And the heading and the controls are a row, so neither can land on the other at any width.
    expect(css).toContain('.panelTitleRow { display: flex; align-items: center; justify-content: space-between;');
    expect(css).toMatch(/\.panelActions \{ display: flex; flex-shrink: 0;/);
  });

  it('opens settings from a gear', () => {
    const panel = readFileSync(`${process.cwd()}/app/messages/conversation-list.tsx`, 'utf8');
    const status = panel.slice(panel.indexOf('aria-label="Your status"'), panel.indexOf('</button>', panel.indexOf('aria-label="Your status"')));
    // It was a brightness glyph, which said something this control does not do.
    expect(status).toContain('<circle cx="12" cy="12" r="3.1" />');
  });

  it('asks the message list where it is, not the window', () => {
    const page = readFileSync(`${process.cwd()}/app/messages/[conversationId]/page.tsx`, 'utf8');
    // Once the conversation became a box, window.scrollY stopped moving: the page was always at the
    // bottom, so Jump to latest never appeared and nothing scrolled to a new message.
    expect(page).toContain('const messagesRef = useRef<HTMLOListElement>(null);');
    expect(page).toContain('list.scrollTop + list.clientHeight >= list.scrollHeight - 120');
    expect(page).toContain("list.addEventListener('scroll', onScroll, { passive: true });");
    const scroller = page.slice(page.indexOf('function scrollToLatest'), page.indexOf('useEffect', page.indexOf('function scrollToLatest')));
    expect(scroller).toContain('list.scrollTo({ top: list.scrollHeight, behavior })');
    expect(scroller).not.toContain('window.scrollTo');
  });

  it('re-pins to the newest message when a picture finishes loading', () => {
    const page = readFileSync(`${process.cwd()}/app/messages/[conversationId]/page.tsx`, 'utf8');
    // Measured: a conversation opened 129 pixels short of its last message, because the list grew after
    // it had been scrolled. No scroll happens then, so no scroll event says so.
    expect(page).toContain("list.addEventListener('load', onContentLoad, true);");
    expect(page).toContain("list.addEventListener('loadedmetadata', onContentLoad, true);");
    expect(page).toContain("list.removeEventListener('load', onContentLoad, true);");
  });

  it('opens a sheet over the conversation rather than above the first message', () => {
    // Choosing a background used to mean scrolling to the top of a page-tall column to find the picker.
    expect(css).toMatch(/\.conversation > \.sheet \{[^}]*position: absolute/);
    expect(css).toMatch(/\.conversation > \.sheet \{[^}]*top: 50%/);
    expect(css).toMatch(/\.conversation > \.sheet \{[^}]*max-height: calc\(100% - 40px\)/);
  });
});

describe('SRS-216.1 the panel drawn as a phone', () => {
  const panel = readFileSync(`${process.cwd()}/app/messages/conversation-list.tsx`, 'utf8');

  it('shows a real clock, not a time from the mockup', () => {
    // The mockup says 12:06. A panel that always says 12:06 is a picture of a phone, not a phone.
    expect(panel).not.toContain('12:06');
    expect(panel).toContain("new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })");
    expect(panel).toContain('setInterval(tick');
  });

  it('takes the school from the student\'s own session, and leaves it out when there is none', () => {
    // Hard-coding a university name would be wrong in the only way that matters: for somebody else.
    expect(panel).not.toMatch(/['"`]Salem State/);
    expect(panel).toContain("fetch('/api/auth/session'");
    // The endpoint returns community as an object. Reading it as a string is why the school was blank the
    // first time this was looked at in the running app, and the shell has always read it this way.
    expect(panel).toContain('session?.community?.name');
    expect(panel).toContain('{community && <span className={styles.panelSchool}>{community}</span>}');
  });

  it('says only what the presence switch says, and nothing before the server answers', () => {
    // SRS-214.4: show only the setting's own state. Null until it is known, so the line is absent rather
    // than optimistic.
    expect(panel).toContain('{visible !== null && (');
    expect(panel).toContain("{visible ? \"You're online\" : 'Your status is hidden'}");
    expect(panel).toContain("fetch('/api/game-room/presence'");
  });

  it('searches the list already on screen, without asking the server', () => {
    const search = panel.slice(panel.indexOf('const needle'), panel.indexOf('const shown') + 700);
    expect(search).toContain('.toLowerCase().includes(needle)');
    // Finding people is the plus, which does ask the server; this field must not become a second one.
    expect(search).not.toContain('fetch(');
  });

  it('tells an empty filter apart from an empty list', () => {
    expect(panel).toContain('Nothing here matches');
    expect(panel).toContain('No direct messages yet.');
  });

  it('puts no number in the unread pill, because nothing counts them', () => {
    // The list RPC says whether a conversation is unread, not how many are waiting. The mockup shows a 3.
    expect(panel).toContain('<span className={styles.unreadDot}>');
    expect(panel).toContain('<span className={styles.srOnly}>Unread messages</span>');
    expect(css).toContain('.unreadDot { flex-shrink: 0; width: 22px; height: 10px; border-radius: 999px;');
  });

  it('declares the selected tab once, so the later rule cannot undo the pill', () => {
    // There were two .tab[aria-pressed='true'] rules, and the older green one came last and won. Found by
    // looking at light appearance in the running app, not by reading the file.
    // Unscoped declarations, which are the ones that can quietly override each other by order.
    const rules = css.match(/^\.tab\[aria-pressed='true'\] \{/gm) ?? [];
    expect(rules).toHaveLength(1);
    // The dark-appearance one is allowed, because it is scoped to the header, which is dark either way.
    expect(css).toContain("[data-appearance='dark']) .panelHeader .tab[aria-pressed='true'] { background: #ffffff;");
    expect(css).toContain("'true'] { background: #ffffff; color: #0f3d2b; font-weight: 700;");
  });

  it('puts the tabs in the header, where the mockup has them', () => {
    const panel = readFileSync(`${process.cwd()}/app/messages/conversation-list.tsx`, 'utf8');
    const header = panel.slice(panel.indexOf('<div className={styles.panelHeader}>'),
      panel.indexOf('<div className={styles.panelBody}>'));
    expect(header).toContain('<div className={styles.tabs}>');
    // Drawn for a dark background rather than a light card.
    expect(css).toContain('.tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; margin: 14px 0 2px; padding: 5px; border-radius: 999px; background: rgba(255, 255, 255, .13); }');
  });

  it('asks once, in one field, and carries the words across when the answer is a person', () => {
    const panel = readFileSync(`${process.cwd()}/app/messages/conversation-list.tsx`, 'utf8');
    // Two search affordances became one: the field narrows the conversations, and what it cannot answer
    // is one button away, with the same words carried into the picker rather than asked for twice.
    expect(panel).toContain('placeholder="Find a conversation or a person..."');
    expect(panel).toContain('Search students for');
    expect(panel).toContain('<FriendPicker initialQuery={filter.trim()}');
    // And the big buttons that crowded the panel are gone, their work folded into the one plus.
    expect(panel).not.toContain('New message' + '\n');
    expect(panel).not.toContain('href="/friends"');
    expect(panel).toContain('Choose + to start one with a friend.');
  });

  it('hides the home indicator from anything that reads the page aloud', () => {
    expect(panel).toMatch(/<span className=\{styles\.homeBar\} aria-hidden="true" \/>/);
    expect(css).toContain('.homeBar {');
  });

  it('keeps the two controls the clause needs, as the round buttons', () => {
    // The restyle must not quietly remove a requirement: SRS-216.4's status sheet and new-message control
    // are the two things in the header.
    expect(panel).toContain('aria-label="Your status"');
    expect(panel).toContain("aria-label={tab === 'groups' ? 'New group' : 'New message'}");
    expect(css).toContain('.panelAction:last-child { background: #2f9b6b;');
  });
});
