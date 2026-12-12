import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CHAT_BACKGROUNDS, DARK_CHIP, DARK_INK, DEFAULT_BACKGROUND, LIGHT_CHIP, LIGHT_INK,
  NO_CHOICE, applyChoice, backgroundById, chosenFor, contrast, luminance, pickedFor, readChoice,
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
      // Chat draws its own artwork in the theme's colours: the screen's 546 x 301 raster is a banner, and
      // a conversation is tall enough to blur it however it is fitted.
      expect(offered!.image).toBe(`/theme-assets/chat/${theme.id}.svg`);
    }
  });

  it('invents nothing of its own', () => {
    const extra = CHAT_BACKGROUNDS
      // 'upload' is the student's own picture, which is theirs rather than a set anyone invented.
      .filter((background) => !['follow', 'none', 'upload'].includes(background.id))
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

describe('SRS-216.5 a picture of the student\'s own', () => {
  it('is offered alongside the nine, and carries no artwork of its own', () => {
    const upload = backgroundById('upload');
    expect(upload.id).toBe('upload');
    // Its picture is whatever that student uploaded, so there is nothing to ship.
    expect(upload.image).toBeNull();
  });

  it('draws the signed link the choice came with', () => {
    const chosen: BackgroundChoice = {
      byConversation: { '17': { background: 'upload', url: 'https://signed/mine.jpg?token=abc' } },
    };
    expect(pickedFor(chosen, '17').image).toBe('https://signed/mine.jpg?token=abc');
    expect(chosenFor(chosen, '17', 'night_mode').image).toBe('https://signed/mine.jpg?token=abc');
  });

  it('falls back to the plain panel when the link is missing rather than drawing a broken image', () => {
    const noLink: BackgroundChoice = { byConversation: { '17': { background: 'upload' } } };
    expect(pickedFor(noLink, '17').id).toBe('none');
    expect(pickedFor(noLink, '17').image).toBeNull();
  });

  it('still reads a plain string, which is what the first migration returned', () => {
    // A browser loaded before the second migration is applied should see its background, not a blank
    // conversation and a console error.
    expect(readChoice({ all: 'leaves', byConversation: { '17': 'none' } })).toEqual({
      all: { background: 'leaves' }, byConversation: { '17': { background: 'none' } },
    });
  });

  it('carries the link through applyChoice, for this conversation and for all of them', () => {
    const one = applyChoice(NO_CHOICE, 'upload', 'conversation', '17', 'https://signed/a.jpg');
    expect(one.byConversation['17']).toEqual({ background: 'upload', url: 'https://signed/a.jpg' });
    const every = applyChoice(NO_CHOICE, 'upload', 'all', '17', 'https://signed/b.jpg');
    expect(every.all).toEqual({ background: 'upload', url: 'https://signed/b.jpg' });
  });

  it('draws a time on white over an arbitrary photograph, which has no palette to read', () => {
    const upload = backgroundById('upload');
    expect(upload.chip).toBe(LIGHT_CHIP);
    // The chip is opaque, so the ratio is the chip's and not the picture's. #1679 settles the photograph.
    expect(contrast(upload.chip, upload.ink)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('SRS-216.5 the artwork Chat draws', () => {
  it.each(SCREEN_THEMES.map((theme) => [theme.id] as const))('%s has a chat background of its own', (id) => {
    const svg = readFileSync(`${process.cwd()}/public/theme-assets/chat/${id}.svg`, 'utf8');
    expect(svg).toContain('<svg');
    // Slices to whatever shape the conversation is, without stretching the drawing.
    expect(svg).toContain('preserveAspectRatio="xMidYMid slice"');
    expect(svg).toMatch(/viewBox="0 0 \d+ \d+"/);
  });

  it('is a vector, so nothing is upscaled at any size a conversation takes', () => {
    for (const theme of SCREEN_THEMES) {
      expect(backgroundById(theme.id).image).toMatch(/\.svg$/);
    }
  });

  it('keeps each theme\'s own colour rather than one palette for all of them', () => {
    const fills = SCREEN_THEMES.map((theme) =>
      readFileSync(`${process.cwd()}/public/theme-assets/chat/${theme.id}.svg`, 'utf8')
        .match(/stop-color="(#[0-9a-f]{6})"/)?.[1]);
    expect(new Set(fills).size).toBe(SCREEN_THEMES.length);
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
    expect(chosenFor(none, '17', 'night_mode').image).toBe('/theme-assets/chat/night_mode.svg');
  });

  it('is the plain panel for a student who has chosen no screen theme', () => {
    expect(chosenFor(none, '17', null).id).toBe('none');
    expect(chosenFor(none, '17', undefined).image).toBeNull();
  });

  it('ignores a screen theme that no longer exists', () => {
    expect(chosenFor(none, '17', 'retired_theme' as never).id).toBe('none');
  });

  it('a pinned background wins over the screen', () => {
    const pinned: BackgroundChoice = { byConversation: { '17': { background: 'leaves' } } };
    expect(chosenFor(pinned, '17', 'night_mode').id).toBe('leaves');
    expect(chosenFor(pinned, '18', 'night_mode').id).toBe('night_mode');
  });

  it('None means none, even when a screen theme is set', () => {
    const off: BackgroundChoice = { byConversation: { '17': { background: 'none' } } };
    expect(chosenFor(off, '17', 'night_mode').id).toBe('none');
  });

  it('pickedFor says what was chosen, before the screen is consulted', () => {
    expect(pickedFor(none, '17').id).toBe('follow');
  });
});

describe('SRS-216.5 what the server says the student chose', () => {
  it('reads nothing as no choice at all', () => {
    expect(readChoice(null)).toEqual({ all: undefined, byConversation: {} });
    expect(readChoice({})).toEqual({ all: undefined, byConversation: {} });
  });

  it('reads what the RPC returns', () => {
    expect(readChoice({
      all: { background: 'leaves' },
      byConversation: { '17': { background: 'upload', url: 'https://signed/one.jpg' } },
    })).toEqual({
      all: { background: 'leaves' },
      byConversation: { '17': { background: 'upload', url: 'https://signed/one.jpg' } },
    });
  });

  it('survives a shape it did not expect rather than throwing', () => {
    // The route is ours, but a proxy, an outage page or an old client can put anything on the wire.
    expect(readChoice({ all: 42, byConversation: 'nope' })).toEqual({ all: undefined, byConversation: {} });
    expect(readChoice('not an object')).toEqual({ all: undefined, byConversation: {} });
  });
});
describe('SRS-216.5 applying one', () => {
  it('to this conversation, and to no other', () => {
    const next = applyChoice({ byConversation: {} }, 'leaves', 'conversation', '17');
    expect(next.byConversation).toEqual({ '17': { background: 'leaves' } });
    expect(next.all).toBeUndefined();
    expect(chosenFor(next, '18', null).id).toBe('none');
  });

  it('to all of them, without disturbing one already set for a particular conversation', () => {
    const before: BackgroundChoice = { byConversation: { '17': { background: 'leaves' } } };
    const after = applyChoice(before, 'sky_clouds', 'all', '18');
    expect(after.all).toEqual({ background: 'sky_clouds' });
    expect(chosenFor(after, '17', null).id).toBe('leaves');
    expect(chosenFor(after, '18', null).id).toBe('sky_clouds');
  });

  it('does not mutate what it was given', () => {
    const before: BackgroundChoice = { byConversation: { '17': { background: 'leaves' } } };
    applyChoice(before, 'sky_clouds', 'conversation', '18');
    expect(before.byConversation).toEqual({ '17': { background: 'leaves' } });
  });
});
