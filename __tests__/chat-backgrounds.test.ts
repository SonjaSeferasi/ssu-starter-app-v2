import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BACKGROUND_STORE, CHAT_BACKGROUNDS, DARK_CHIP, DARK_INK, DEFAULT_BACKGROUND, LIGHT_CHIP, LIGHT_INK,
  applyChoice, backgroundById, chosenFor, contrast, luminance, pickedFor, readChoice, writeChoice,
  type BackgroundChoice,
} from '../lib/chat-backgrounds';
import { SCREEN_THEMES } from '../lib/screen-themes';

// SRS-216.5 (#1660, task #1677): what a conversation is drawn on.
//
// The set is not Chat's own: it is the nine "Customize Your Screen" themes the student already chooses from
// for their home screen. Six invented presets shipped here first and were replaced -- a student who chose
// Sunset Gradient for their screen should be offered Sunset Gradient in Chat, under the same name, as the
// same picture, not something a chat feature made up that looks a bit like it.
//
// The contrast numbers below are computed, not remembered.

const store = () => {
  let value: string | null = null;
  return {
    getItem: () => value,
    setItem: (_key: string, next: string) => { value = next; },
    read: () => value,
    seed: (next: string | null) => { value = next; },
  };
};

describe('SRS-216.5 the set is the app\'s, not Chat\'s own', () => {
  it('offers every screen theme, under the same name and picture', () => {
    for (const theme of SCREEN_THEMES) {
      const offered = CHAT_BACKGROUNDS.find((background) => background.id === theme.id);
      expect(offered, `${theme.id} is not offered in Chat`).toBeTruthy();
      expect(offered!.label).toBe(theme.label);
      expect(offered!.description).toBe(theme.description);
      expect(offered!.image).toBe(theme.image);
    }
  });

  it('invents nothing of its own', () => {
    const extra = CHAT_BACKGROUNDS
      .filter((background) => !['follow', 'none'].includes(background.id))
      .filter((background) => !SCREEN_THEMES.some((theme) => theme.id === background.id));
    expect(extra.map((background) => background.id)).toEqual([]);
  });

  it('puts Follow my screen first, and defaults to it', () => {
    expect(CHAT_BACKGROUNDS[0].id).toBe('follow');
    expect(CHAT_BACKGROUNDS[1].id).toBe('none');
    expect(DEFAULT_BACKGROUND).toBe('follow');
  });

  it('falls back to following the screen rather than to nothing', () => {
    expect(backgroundById('not-a-background').id).toBe('follow');
    expect(backgroundById(null).id).toBe('follow');
  });
});

describe('SRS-216.5 a time or a status stays readable on a picture', () => {
  it('computes a ratio the way WCAG does', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 1);
    expect(luminance('#ffffff')).toBeCloseTo(1, 5);
  });

  it('both chips carry their ink at 4.5 to 1 or better', () => {
    // A picture has no single contrast: measured in the running app, one gradient gave 11.09:1 against its
    // dark end and 3.03:1 against its light end with the same text. The text sits on a chip instead.
    expect(contrast(DARK_INK, DARK_CHIP)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(LIGHT_INK, LIGHT_CHIP)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(CHAT_BACKGROUNDS.map((b) => [b.id, b] as const))(
    '%s carries a pair that passes', (_id, background) => {
      expect(contrast(background.ink, background.chip)).toBeGreaterThanOrEqual(4.5);
    });

  it('takes the chip from the theme\'s own isDark rather than guessing', () => {
    for (const theme of SCREEN_THEMES) {
      const offered = backgroundById(theme.id);
      expect(offered.chip).toBe(theme.isDark ? DARK_CHIP : LIGHT_CHIP);
      expect(offered.ink).toBe(theme.isDark ? DARK_INK : LIGHT_INK);
    }
  });

  it('draws that text on the chip rather than straight on the picture', () => {
    const css = readFileSync(`${process.cwd()}/app/messages/messages.module.css`, 'utf8');
    const at = css.indexOf('.messages[data-background] .messageMeta');
    expect(at).toBeGreaterThan(-1);
    const rule = css.slice(at, at + 200);
    expect(rule).toContain('background: var(--chat-chip)');
    expect(rule).toContain('color: var(--chat-ink)');
  });
});

describe('SRS-216.5 following the screen', () => {
  const none: BackgroundChoice = { byConversation: {} };

  it('a conversation looks like the rest of SocialU until the student says otherwise', () => {
    expect(chosenFor(none, '17', 'sunset_gradient').id).toBe('sunset_gradient');
    expect(chosenFor(none, '17', 'night_mode').image).toBe(backgroundById('night_mode').image);
  });

  it('is the plain panel for a student who has chosen no screen theme', () => {
    expect(chosenFor(none, '17', null).id).toBe('none');
    expect(chosenFor(none, '17', undefined).image).toBeNull();
  });

  it('ignores a screen theme that no longer exists', () => {
    expect(chosenFor(none, '17', 'retired_theme' as never).id).toBe('none');
  });

  it('a pinned background wins over the screen', () => {
    const pinned: BackgroundChoice = { byConversation: { '17': 'leaves' } };
    expect(chosenFor(pinned, '17', 'night_mode').id).toBe('leaves');
    expect(chosenFor(pinned, '18', 'night_mode').id).toBe('night_mode');
  });

  it('None means none, even when a screen theme is set', () => {
    const off: BackgroundChoice = { byConversation: { '17': 'none' } };
    expect(chosenFor(off, '17', 'night_mode').id).toBe('none');
  });

  it('pickedFor says what was chosen, before the screen is consulted', () => {
    expect(pickedFor(none, '17').id).toBe('follow');
  });
});

describe('SRS-216.5 what the student chose', () => {
  it('reads nothing as no choice at all', () => {
    expect(readChoice(null)).toEqual({ byConversation: {} });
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
    writeChoice(s, { byConversation: { '17': 'leaves' } });
    expect(s.read()).toContain('leaves');
    expect(readChoice(s)).toEqual({ all: undefined, byConversation: { '17': 'leaves' } });
    expect(BACKGROUND_STORE).toBe('socialu-chat-backgrounds');
  });

  it('does not throw when storage refuses, as in private browsing', () => {
    const refusing = { setItem: () => { throw new Error('QuotaExceededError'); } };
    expect(() => writeChoice(refusing, { byConversation: {} })).not.toThrow();
  });
});

describe('SRS-216.5 applying one', () => {
  it('to this conversation, and to no other', () => {
    const next = applyChoice({ byConversation: {} }, 'leaves', 'conversation', '17');
    expect(next.byConversation).toEqual({ '17': 'leaves' });
    expect(next.all).toBeUndefined();
    expect(chosenFor(next, '18', null).id).toBe('none');
  });

  it('to all of them, without disturbing one already set for a particular conversation', () => {
    const before: BackgroundChoice = { byConversation: { '17': 'leaves' } };
    const after = applyChoice(before, 'sky_clouds', 'all', '18');
    expect(after.all).toBe('sky_clouds');
    expect(chosenFor(after, '17', null).id).toBe('leaves');
    expect(chosenFor(after, '18', null).id).toBe('sky_clouds');
  });

  it('does not mutate what it was given', () => {
    const before: BackgroundChoice = { byConversation: { '17': 'leaves' } };
    applyChoice(before, 'sky_clouds', 'conversation', '18');
    expect(before.byConversation).toEqual({ '17': 'leaves' });
  });
});
