import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// SRS-214.4 (#1510): turning your own presence on or off from Chat.
//
// The point of the card is that this is a second PLACE for one setting, never a second setting. These
// read the component, the way the other chat tests do, and the thing they guard hardest is that the
// switch can only ever show what the server confirmed.
const root = process.cwd();
const read = (path: string) => readFileSync(root + '/' + path, 'utf8');
const nude = (text: string) => text.split(/\r?\n/).map((line) => line.replace(/\/\/.*/, '')).join('\n');

const source = read('components/presence/presence-visibility.tsx');
const bare = nude(source);

describe('SRS-214.4 one setting, a second place to set it', () => {
  it('writes through the existing Game Room route instead of a route of its own', () => {
    expect(bare).toContain("const endpoint = '/api/game-room/presence'");
    expect(bare).toContain("method: 'PUT'");
    // A second endpoint would mean a second preference, and two switches that disagree.
    expect(bare).not.toContain('/api/presence/online');
  });

  it('introduces no preference of its own', () => {
    expect(bare).not.toMatch(/localStorage\.setItem\(['"](?!socialu-presence-changed)/);
    expect(bare).not.toContain('useState<boolean>(false)');
  });

  it('keeps both switches in step, in this tab and in others', () => {
    // Her panel already listens for this event; announcing it means changing the setting in either place
    // updates the other without a reload.
    expect(bare).toContain("const CHANGED = 'socialu-presence-changed'");
    expect(bare).toContain('window.dispatchEvent(new Event(CHANGED))');
    expect(bare).toContain('localStorage.setItem(CHANGED');
    expect(bare).toContain('window.addEventListener(CHANGED, read)');
    expect(bare).toMatch(/if \(event\.key === CHANGED\) void read\(\)/);
  });
});

describe('SRS-214.4 the switch shows only what the server confirmed', () => {
  it('starts unknown and disabled rather than guessing', () => {
    expect(bare).toContain('useState<boolean | null>(null)');
    expect(bare).toContain('disabled={visible === null || saving}');
  });

  it('moves only on a confirmation, and says so when there is none', () => {
    // A switch showing a setting the account is not in is worse than one that admits it failed.
    expect(bare).toMatch(/if \(!response\.ok \|\| data\.visible !== next\) throw new Error\('unconfirmed'\)/);
    const save = bare.slice(bare.indexOf('async function save'));
    const setTrue = save.indexOf('setVisible(next)');
    const check = save.indexOf("throw new Error('unconfirmed')");
    expect(check, 'the confirmation must be checked before the switch moves').toBeLessThan(setTrue);
    expect(bare).toContain('role="alert"');
  });

  it('does not overwrite a confirmed value from a failed read', () => {
    expect(bare).toMatch(/catch \{ \}\s*$|Leave the last confirmed value/);
    expect(source).toContain('Leave the last confirmed value alone');
  });

  it('gives every request a timeout', () => {
    expect(bare).toContain('TIMEOUT_MS = 10000');
    expect((bare.match(/setTimeout\(\(\) => controller\.abort\(\), TIMEOUT_MS\)/g) ?? []).length).toBe(2);
  });
});

describe('SRS-214.4 where it sits and how it reads', () => {
  // SRS-216.4 (#1659) moved the switch from the panel's header into the panel's settings sheet, which the
  // header's gear opens. SRS-214.4 asks for it "from where it is read" -- the sheet is inside the panel,
  // beside the conversations, so the requirement is unchanged and this test follows the control.
  it('is in the Chat panel, in the settings its header opens', () => {
    const settings = read('app/messages/panel-settings.tsx');
    expect(settings).toContain('<PresenceVisibility />');
    const list = read('app/messages/conversation-list.tsx');
    expect(list).toContain('<PanelSettings onClose=');
    expect(list).toContain('aria-label="Your status"');
    // One switch, and one way in: the panel must not grow a second copy of it.
    expect(list).not.toContain('<PresenceVisibility');
  });

  it('is a labelled checkbox, so it works by keyboard and reads to a screen reader', () => {
    expect(bare).toMatch(/<label className=\{styles\.toggle\}>[\s\S]{0,200}<input type="checkbox"/);
    expect(bare).toContain('Show me as online');
  });

  it('says who can see the presence, and names both places', () => {
    expect(bare).toContain('Only accepted friends see this, in Chat and in Game Room.');
  });

  it('never renders a literal escape sequence', () => {
    // JSX text does not process \u escapes; one slipped in while writing this file.
    // A \u escape renders literally in JSX text. Write the character, not the escape,
    // and then there is no way to get it wrong in either place.
    expect(bare).not.toContain(String.fromCharCode(92) + "u");
  });
});
