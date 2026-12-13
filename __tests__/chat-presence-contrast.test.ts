import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrast } from '../lib/chat-backgrounds';

// SRS-214.2 / SRS-214.3 (#1657, #1659): a friend's status is a label, so it has to be readable.
//
// Found by walking every piece of text in Chat in the running app on 12 December and computing each one's
// contrast against what is actually behind it. One text failed in the message list -- the read receipt --
// and these failed everywhere they appear: 3.38:1 on a white row, 2.86:1 on the open row, 3.24:1 in the
// conversation header. The colours below replace them, and the ratios are computed here rather than
// trusted.

const css = readFileSync(`${process.cwd()}/components/presence/friend-status.module.css`, 'utf8');

/** What the status sits on, in each place Chat draws it. */
const BACKDROPS = {
  light: { 'a row': '#ffffff', 'the open row': '#dff0e6', 'the conversation header': '#f8fbf8' },
  dark: { 'the panel': '#16202c' },
};

const SHIPPED = {
  light: { online: '#17714c', playing: '#5a4bb3' },
  dark: { online: '#5fd39b', playing: '#b2a6f5' },
};

describe('SRS-214.2 a friend\'s status is legible wherever it is drawn', () => {
  it.each(Object.entries(BACKDROPS).flatMap(([appearance, places]) =>
    Object.entries(places).flatMap(([place, bg]) =>
      (['online', 'playing'] as const).map((kind) => [appearance, place, kind, bg] as const))))(
    '%s: %s, %s', (appearance, _place, kind, bg) => {
      const colour = SHIPPED[appearance as 'light' | 'dark'][kind];
      expect(contrast(bg, colour)).toBeGreaterThanOrEqual(4.5);
    });

  it('is the colour the stylesheet actually ships, in both appearances', () => {
    expect(css).toContain(`color: var(--chat-online, ${SHIPPED.light.online});`);
    expect(css).toContain(`.playing { color: var(--chat-playing, ${SHIPPED.light.playing}); }`);
    expect(css).toContain(`[data-appearance='dark']) .status { color: var(--chat-online, ${SHIPPED.dark.online}); }`);
    expect(css).toContain(`[data-appearance='dark']) .playing { color: var(--chat-playing, ${SHIPPED.dark.playing}); }`);
  });

  it('keeps the numbers that were wrong on record, so they are not reintroduced', () => {
    // The pair this shipped with. Both fail on a white row; the old green fails on every light backdrop.
    expect(contrast('#ffffff', '#2f9e68')).toBeLessThan(4.5);
    expect(contrast('#dff0e6', '#7c6bd6')).toBeLessThan(4.5);
    expect(css).not.toContain('#2f9e68');
    expect(css).not.toContain('#7c6bd6');
  });
});
