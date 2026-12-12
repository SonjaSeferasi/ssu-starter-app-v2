import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BACKGROUND_STORE, CHAT_BACKGROUNDS, DEFAULT_BACKGROUND,
  applyChoice, backgroundById, chosenFor, contrast, luminance, readChoice, writeChoice,
  type BackgroundChoice,
} from '../lib/chat-backgrounds';

// SRS-216.5 (#1660, task #1677): the backgrounds the application ships, and the rule that a message stays
// readable on any of them (task #1679's half that applies to presets).
//
// The contrast numbers here are computed, not remembered. Darken a preset and the arithmetic fails.

const store = () => {
  let value: string | null = null;
  return {
    getItem: () => value,
    setItem: (_key: string, next: string) => { value = next; },
    read: () => value,
    seed: (next: string | null) => { value = next; },
  };
};

describe('SRS-216.5 the shipped set', () => {
  it('ships six, each with a name a student could choose by', () => {
    expect(CHAT_BACKGROUNDS).toHaveLength(6);
    for (const background of CHAT_BACKGROUNDS) {
      expect(background.name.length).toBeGreaterThan(2);
      expect(background.css).toMatch(/gradient|#/);
    }
  });

  it('has no two with the same id', () => {
    expect(new Set(CHAT_BACKGROUNDS.map((b) => b.id)).size).toBe(CHAT_BACKGROUNDS.length);
  });

  it('falls back to the default rather than to nothing', () => {
    expect(backgroundById('not-a-background').id).toBe(DEFAULT_BACKGROUND);
    expect(backgroundById(null).id).toBe(DEFAULT_BACKGROUND);
    expect(backgroundById(undefined).id).toBe(DEFAULT_BACKGROUND);
  });
});

describe('SRS-216.5 the text stays readable on every one of them', () => {
  it('computes a ratio the way WCAG does', () => {
    // Black on white is 21:1, and a colour against itself is 1:1. If these are wrong, nothing below means
    // anything.
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 1);
    expect(contrast('#2d6b4a', '#2d6b4a')).toBeCloseTo(1, 5);
    expect(luminance('#ffffff')).toBeCloseTo(1, 5);
  });

  it.each(CHAT_BACKGROUNDS.map((b) => [b.id, b] as const))(
    '%s keeps a time or a status at 4.5 to 1 or better', (_id, background) => {
      // Against the chip it is drawn on, not against the paint. A gradient has no single contrast: in the
      // running app Night forest measured 11.09 against its darkest stop and 3.03 against its lightest,
      // with the same text. The chip is how this becomes a number anything can promise.
      expect(contrast(background.ink, background.chip)).toBeGreaterThanOrEqual(4.5);
    });

  it('draws that text on the chip rather than straight on the paint', () => {
    const css = readFileSync(`${process.cwd()}/app/messages/messages.module.css`, 'utf8');
    const rule = css.slice(css.indexOf('.messages[data-background] .messageMeta'));
    expect(rule.slice(0, 200)).toContain('background: var(--chat-chip)');
    expect(rule.slice(0, 200)).toContain('color: var(--chat-ink)');
  });

  it.each(CHAT_BACKGROUNDS.map((b) => [b.id, b] as const))(
    '%s leaves a bubble distinguishable from what it sits on', (_id, background) => {
      // Measured first: on the three light presets a bubble is within 1.25 of the background it sits on,
      // which is a bubble with no visible edge. That is true of the chat as it is today, too -- #e6efe9
      // on #f8fbf8 is 1.02 -- so this is not a regression, it is a floor nothing had before.
      //
      // A preset passes by being far enough from the bubble in lightness, or by the stylesheet drawing the
      // bubble an edge. The dark presets do the first; the light ones need the second.
      const byLightness = ['#e6efe9', '#d9f2e3']
        .every((bubble) => contrast(bubble, background.base) >= 1.4);
      const css = readFileSync(`${process.cwd()}/app/messages/messages.module.css`, 'utf8');
      const edge = /\.hasBackground \.bubble \{[^}]*border: 1px solid/.test(css);
      expect(byLightness || edge, 'this preset hides the bubble and nothing draws its edge').toBe(true);
    });

  it('a message\'s own text keeps the contrast it always had', () => {
    // #102c30 on #e6efe9 is the bubble as it is drawn today; a background cannot change it.
    expect(contrast('#102c30', '#e6efe9')).toBeGreaterThanOrEqual(4.5);
  });
});

describe('SRS-216.5 what the student chose', () => {
  it('reads nothing as no choice at all', () => {
    expect(readChoice(null)).toEqual({ byConversation: {} });
    const empty = store();
    expect(readChoice(empty)).toEqual({ byConversation: {} });
  });

  it('survives rubbish in storage rather than throwing', () => {
    const broken = store();
    broken.seed('{not json');
    expect(readChoice(broken)).toEqual({ byConversation: {} });
    broken.seed('{"all":42,"byConversation":"nope"}');
    expect(readChoice(broken)).toEqual({ all: undefined, byConversation: {} });
  });

  it('writes and reads back a choice', () => {
    const s = store();
    writeChoice(s, { byConversation: { '17': 'forest' } });
    expect(s.read()).toContain(BACKGROUND_STORE === 'socialu-chat-backgrounds' ? 'forest' : 'forest');
    expect(readChoice(s)).toEqual({ all: undefined, byConversation: { '17': 'forest' } });
  });

  it('does not throw when storage refuses, as in private browsing', () => {
    const refusing = { setItem: () => { throw new Error('QuotaExceededError'); } };
    expect(() => writeChoice(refusing, { byConversation: {} })).not.toThrow();
  });
});

describe('SRS-216.5 which background a conversation gets', () => {
  const choice: BackgroundChoice = { all: 'sand', byConversation: { '17': 'forest' } };

  it('prefers the conversation\'s own', () => {
    expect(chosenFor(choice, '17').id).toBe('forest');
  });

  it('falls back to the one applied to all', () => {
    expect(chosenFor(choice, '99').id).toBe('sand');
  });

  it('falls back to the default when there is neither', () => {
    expect(chosenFor({ byConversation: {} }, '17').id).toBe(DEFAULT_BACKGROUND);
  });
});

describe('SRS-216.5 applying one', () => {
  it('to this conversation, and to no other', () => {
    const next = applyChoice({ byConversation: {} }, 'dusk', 'conversation', '17');
    expect(next.byConversation).toEqual({ '17': 'dusk' });
    expect(next.all).toBeUndefined();
    expect(chosenFor(next, '18').id).toBe(DEFAULT_BACKGROUND);
  });

  it('to all of them, without disturbing one already set for a particular conversation', () => {
    // The clause says so in those words, and it is the easiest part of this to get wrong.
    const before: BackgroundChoice = { byConversation: { '17': 'forest' } };
    const after = applyChoice(before, 'sky', 'all', '18');
    expect(after.all).toBe('sky');
    expect(chosenFor(after, '17').id).toBe('forest');
    expect(chosenFor(after, '18').id).toBe('sky');
  });

  it('does not mutate what it was given', () => {
    const before: BackgroundChoice = { byConversation: { '17': 'forest' } };
    applyChoice(before, 'sky', 'conversation', '18');
    expect(before.byConversation).toEqual({ '17': 'forest' });
  });
});
