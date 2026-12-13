import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// SRS-216.4 (#1659): the student's own two things -- their status, and finding somebody to talk to --
// done from inside the panel.
//
// Both are built on what exists. The switch is SRS-214.4's component, through the same route, so there is
// one preference. The search is GET /api/friends, the route the Friends page already uses: view=friends for
// people who can be messaged now, view=discover for everyone else.
//
// Two things this must not do, and both are tested here rather than trusted: no second presence preference
// and no status SRS-214.2 forbids; no offer to message a student who is not a friend, because message
// requests are descoped (SRS-200.2 and its twelve siblings) and that message would have nowhere to go.

const root = process.cwd();
const read = (path: string) => readFileSync(`${root}/${path}`, 'utf8');
const list = read('app/messages/conversation-list.tsx');
const settings = read('app/messages/panel-settings.tsx');
const picker = read('app/messages/friend-picker.tsx');
const css = read('app/messages/messages.module.css');

/** The file with its comments taken out: a comment that names Away or a route is not the code doing it. */
const bare = (text: string) => text.split(/\r?\n/).map((line) => line.replace(/\/\/.*/, '')).join('\n');
const settingsCode = bare(settings);

describe('SRS-216.4 the two ways in', () => {
  const header = list.slice(list.indexOf('styles.panelHeader'), list.indexOf('styles.panelBody'));

  it('the header carries a status control and a new-message control', () => {
    expect(header).toContain('aria-label="Your status"');
    // The one plus does what the tab is about, so its label says which: the big New message and New group
    // buttons were taken out on 12 December to stop the panel being crowded.
    expect(header).toContain("aria-label={tab === 'groups' ? 'New group' : 'New message'}");
  });

  it('each says whether its sheet is open', () => {
    expect(header).toContain('aria-expanded={settingsOpen}');
    expect(header).toContain("aria-expanded={tab === 'groups' ? confirmingGroup : picking}");
  });

  it('opening one closes the other, so the panel shows one thing at a time', () => {
    const status = header.slice(header.indexOf('aria-label="Your status"'));
    expect(status).toContain('setPicking(false)');
    const message = header.slice(header.indexOf("aria-label={tab === 'groups'"));
    expect(message).toContain('setSettingsOpen(false)');
  });

  it('both sheets open inside the panel, not over the page', () => {
    const body = list.slice(list.indexOf('styles.panelBody'));
    expect(body).toContain('<PanelSettings onClose=');
    expect(body).toContain('<FriendPicker');
    expect(css).not.toContain('position: fixed');
  });
});

describe('SRS-216.4 one preference, and three things a friend can see', () => {
  it('shows SRS-214.4\'s switch rather than a second one', () => {
    expect(settings).toContain("import { PresenceVisibility } from '../../components/presence/presence-visibility'");
    expect(settings).toContain('<PresenceVisibility />');
    // A second checkbox in the sheet would be a second preference by another name.
    expect(settingsCode).not.toMatch(/<input[^>]*type="checkbox"/);
    expect(settingsCode).not.toContain('/api/game-room/presence');
  });

  it('previews only what presence can say', () => {
    expect(settings).toContain('Online');
    expect(settings).toContain('The game you are playing');
    expect(settings).toContain('Nothing at all');
  });

  it('offers no status SRS-214.2 forbids', () => {
    for (const forbidden of ['Away', 'Busy', 'Offline', 'Do not disturb', 'Invisible']) {
      expect(settingsCode, `${forbidden} is not a status this app has`).not.toContain(forbidden);
    }
  });

  it('says the three absences are indistinguishable', () => {
    expect(settings).toContain('cannot tell the difference');
  });
});

describe('SRS-216.4 finding people', () => {
  it('searches friends and everyone else from one field', () => {
    expect(picker).toContain('?view=friends&q=');
    expect(picker).toContain('?view=discover&q=');
    expect(picker).toContain('placeholder="Search people…"');
    expect((picker.match(/id="friend-search"/g) ?? []).length).toBe(1);
  });

  it('shows what the discover search returns rather than asking and discarding it', () => {
    // A mutation that kept the request and threw the answer away passed everything else in this file.
    const discover = picker.slice(picker.indexOf('?view=discover&q='), picker.indexOf('?view=discover&q=') + 320);
    expect(discover).toContain('setOthers(data.students');
    expect(picker).toContain('{others.map((student) => {');
  });

  it('a friend row opens the conversation', () => {
    const open = picker.slice(picker.indexOf('async function open('), picker.indexOf('async function addFriend('));
    expect(open).toContain("action: 'message'");
    expect(open).toContain('router.push(`/messages/');
  });

  it('anyone else gets a friend request, and never an offer to message', () => {
    const add = picker.slice(picker.indexOf('async function addFriend('), picker.indexOf('<div className={styles.picker}>'));
    expect(add).toContain("action: 'send'");
    const others = picker.slice(picker.indexOf('aria-label="Other students"'));
    expect(others).toContain('Add friend');
    expect(others).not.toContain("action: 'message'");
    expect(others).not.toMatch(/>\s*Message\s*</);
  });

  it('tells the student which of the two a row is', () => {
    expect(picker).toContain('You can message a friend straight away. Anyone else gets a friend request first.');
  });

  it('does not ask twice while a request is in flight, and says when it has gone', () => {
    expect(picker).toContain("if (asking) return;");
    expect(picker).toContain("'Request sent'");
    expect(picker).toContain('disabled={sent || asking === student.username}');
  });

  it('adds no route of its own: this is the Friends API the rest of the app uses', () => {
    expect(picker).toContain("friendsRequest(");
    expect(picker).not.toContain('/api/students');
    expect(picker).not.toContain('fetch(');
  });
});
