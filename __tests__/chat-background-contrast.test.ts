import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BUBBLE_EDGES, CHAT_BACKGROUNDS, DARK_CHIP, DARK_INK, LIGHT_CHIP, LIGHT_INK,
  NO_CHOICE, UPLOAD_SCRIM, applyChoice, backgroundById, chosenFor, contrast, over, pickedFor,
  type BackgroundChoice,
} from '../lib/chat-backgrounds';
import { SCREEN_THEMES } from '../lib/screen-themes';

const read = (path: string) => readFileSync(`${process.cwd()}/${path}`, 'utf8');
const css = read('app/messages/messages.module.css');

/** Every colour the artwork actually paints, read out of the vector rather than guessed at. */
function stopsOf(id: string): string[] {
  const svg = read(`public/theme-assets/chat/${id}.svg`);
  return [...svg.matchAll(/(?:stop-color|fill)="(#[0-9a-f]{6})"/g)].map((m) => m[1]);
}

const WHITEST_PHOTO = '#ffffff';
const BLACKEST_PHOTO = '#000000';

describe('SRS-216.5 a time and a status, on every background the app ships', () => {
  it.each(CHAT_BACKGROUNDS.map((b) => [b.id] as const))('%s clears 4.5:1', (id) => {
    const background = backgroundById(id);
    const ratio = contrast(background.chip, background.ink);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });

  it('reaches those ratios because the chip is opaque, not because the artwork is kind', () => {
    // The point of the chip, in numbers: against the artwork's own extremes the same ink swings wildly,
    // and on one theme it fails outright. This is the measurement the chip exists because of.
    const swings = SCREEN_THEMES.map((theme) => {
      const background = backgroundById(theme.id);
      const stops = stopsOf(theme.id);
      const ratios = stops.map((stop) => contrast(background.ink, stop));
      return {
        id: theme.id,
        onChip: contrast(background.chip, background.ink),
        worstOnArtwork: Math.min(...ratios),
        bestOnArtwork: Math.max(...ratios),
      };
    });

    const failing = swings.filter((s) => s.worstOnArtwork < 4.5);
    expect(failing.length).toBeGreaterThan(0);
    for (const swing of swings) {
      expect(swing.onChip).toBeGreaterThanOrEqual(4.5);
      // The chip is never worse than the artwork's luckiest spot by accident: it is always at least 4.5,
      // whereas the artwork's worst spot is whatever the picture happens to be.
      expect(swing.onChip).toBeGreaterThan(swing.worstOnArtwork);
    }
  });

  it('pairs a dark picture with the dark chip and a light one with the light chip', () => {
    for (const theme of SCREEN_THEMES) {
      const background = backgroundById(theme.id);
      expect(background.chip).toBe(theme.isDark ? DARK_CHIP : LIGHT_CHIP);
      expect(background.ink).toBe(theme.isDark ? DARK_INK : LIGHT_INK);
    }
  });
});

describe('SRS-216.5 an uploaded photograph, which could be anything', () => {
  it('cannot be made safe by a scrim at any strength a student would accept', () => {
    // The card asked for a scrim strong enough to put ink straight onto any photograph. This is the
    // derivation that says what that costs, and it is why the floor is built from the chip instead.
    const needed = (scrim: string, ink: string) => {
      for (let alpha = 0; alpha <= 1.0001; alpha += 0.005) {
        const worst = Math.min(
          contrast(ink, over(scrim, alpha, WHITEST_PHOTO)),
          contrast(ink, over(scrim, alpha, BLACKEST_PHOTO)));
        if (worst >= 4.5) return alpha;
      }
      return null;
    };

    // A dark veil with light ink needs to be most of the way to opaque.
    const darkVeil = needed(UPLOAD_SCRIM.light.colour, DARK_INK);
    expect(darkVeil).not.toBeNull();
    expect(darkVeil!).toBeGreaterThan(0.5);
    // And a dark veil with dark ink never gets there at all, however far it is pushed.
    expect(needed(UPLOAD_SCRIM.light.colour, LIGHT_INK)).toBeNull();
    // What ships is far lighter than either, deliberately: it calms a photograph, it does not hide one.
    expect(UPLOAD_SCRIM.light.alpha).toBeLessThan(darkVeil! / 2);
  });

  it('is survived by the chip instead, at both ends of what a photograph can be', () => {
    const upload = backgroundById('upload');
    for (const photo of [WHITEST_PHOTO, BLACKEST_PHOTO]) {
      const scrimmed = over(UPLOAD_SCRIM.light.colour, UPLOAD_SCRIM.light.alpha, photo);
      // The chip is opaque, so what is under it changes nothing -- which is the whole point.
      expect(contrast(upload.chip, upload.ink)).toBeGreaterThanOrEqual(4.5);
      expect(scrimmed).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('leaves every bubble its own edge, chosen against its fill and not against the picture', () => {
    for (const edge of BUBBLE_EDGES) {
      // WCAG 1.4.11: 3:1 for the boundary of a component. Against the bubble, so no photograph can
      // take it away.
      expect(contrast(edge.fill, edge.outline)).toBeGreaterThanOrEqual(3);
    }

    // And the pairing is per bubble rather than per appearance because of one measurement: a dark
    // outline on the own-message green is 2.90:1, under the bar.
    expect(contrast('#39775e', '#0d2a20')).toBeLessThan(3);
  });

  it('draws those outlines and that scrim in the stylesheet, at the values measured here', () => {
    expect(css).toContain('.hasBackground .bubble { border: 1px solid #0d2a20; }');
    expect(css).toContain('.hasBackground .bubbleOwn { border-color: #eaf3ee; }');
    expect(css).toContain(":global(html[data-appearance='dark']) .hasBackground .bubble { border-color: #eaf3ee; }");
    const light = UPLOAD_SCRIM.light;
    expect(css).toContain(`linear-gradient(rgba(10, 20, 16, .${String(light.alpha).slice(2)})`);
    const dark = UPLOAD_SCRIM.dark;
    expect(css).toContain(`linear-gradient(rgba(244, 250, 246, .${String(dark.alpha).slice(2)})`);
  });

  it('draws the scrim after the rule it has to beat, since the two weigh the same', () => {
    // Both selectors are a class and an attribute, so source order decides. Written the other way round
    // the scrim was silently dropped in light appearance -- found by measuring the running app, where
    // only the dark-appearance override was taking effect.
    const generic = css.indexOf('.messages[data-background] {');
    const upload = css.indexOf(".messages[data-background='upload'] {");
    expect(generic).toBeGreaterThan(-1);
    expect(upload).toBeGreaterThan(generic);
  });

  it('gives the read receipt the ink too, under the name the markup actually uses', () => {
    // The rule named .sentStatus, which is in no component. The class is .messageSent, so over a picture
    // the receipt kept its own grey: 2.33:1 on the dark chip, measured in the running app and the only
    // text in Chat under the bar.
    const page = read('app/messages/[conversationId]/page.tsx');
    expect(page).toMatch(/styles\.message(Read|Sent)/);
    // By being on the chip, not by being named: a list of class names goes stale the next time someone
    // adds one to the line, which is exactly how the receipt was missed.
    expect(css).toContain('.messages[data-background] .messageMeta *');
    expect(css).not.toContain('.sentStatus) { color: var(--chat-ink); }');
    // And the ink clears the bar on both chips, which is what the receipt now inherits.
    expect(contrast(DARK_CHIP, DARK_INK)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(LIGHT_CHIP, LIGHT_INK)).toBeGreaterThanOrEqual(4.5);
  });

  it('puts the chip behind the two things that had no surface of their own', () => {
    // Measured in the running app: with messages loaded, none of 104 text nodes sat on the picture --
    // but the line that stands in for messages did, and a big emoji has no fill at all.
    expect(css).toContain('.messages[data-background] .emptyMessages {');
    expect(css).toContain('.hasBackground .bubble.emojiBubble { background: var(--chat-chip);');
  });

  it('puts it behind the sender\'s name as well, which that count missed', () => {
    // A name only appears in a group, above a message from somebody else, so a direct message shows
    // none -- which is why it survived the sweep above. It is coloured by the APPEARANCE while the paint
    // is chosen by the STUDENT, and the two need not agree: measured against the darkest and lightest
    // pixel of each shipped background, 16 of the 18 background-and-appearance pairs came out under 4.5,
    // the worst being light appearance on Emerald Gradient at 1.02 -- a name that is not there at all.
    expect(css).toContain('.messages[data-background] .senderName {');
    const rule = css.slice(css.indexOf('.messages[data-background] .senderName {'));
    expect(rule.slice(0, rule.indexOf('}'))).toContain('background: var(--chat-chip); color: var(--chat-ink);');
  });

  it('gives the row\'s own controls the ink too', () => {
    // React and reply sit on the paint beside the bubble, with a grey picked for a white page. They are
    // controls rather than text, so the bar is 3:1, but the ink that clears 4.5 clears that as well.
    expect(css).toContain('.messages[data-background] :is(.reactButton, .replyButton) { color: var(--chat-ink); }');
  });

  it('that chip and ink follow the background, not the appearance', () => {
    // This is what makes one rule enough for both appearances: the pair comes from the background's own
    // isDark, so a student reading in light appearance over Night Mode gets the dark chip and light ink
    // exactly as a student in dark appearance does. Measured in the running app on both: 15.45.
    expect(contrast(DARK_CHIP, DARK_INK)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(LIGHT_CHIP, LIGHT_INK)).toBeGreaterThanOrEqual(4.5);
    const lib = readFileSync(`${process.cwd()}/lib/chat-backgrounds.ts`, 'utf8');
    expect(lib).toContain('chip: theme.isDark ? DARK_CHIP : LIGHT_CHIP');
    expect(lib).toContain('ink: theme.isDark ? DARK_INK : LIGHT_INK');
  });
});

describe('SRS-216.5 whose background it is, and which conversations it covers', () => {
  it('pins one conversation without touching the others', () => {
    const next = applyChoice(NO_CHOICE, 'leaves', 'conversation', '17');
    expect(pickedFor(next, '17').id).toBe('leaves');
    expect(pickedFor(next, '18').id).toBe('follow');
  });

  it('applies to all without disturbing one already pinned', () => {
    const pinned = applyChoice(NO_CHOICE, 'night_mode', 'conversation', '17');
    const everywhere = applyChoice(pinned, 'sky_clouds', 'all', '18');
    expect(pickedFor(everywhere, '17').id).toBe('night_mode');
    expect(pickedFor(everywhere, '18').id).toBe('sky_clouds');
    expect(pickedFor(everywhere, '19').id).toBe('sky_clouds');
  });

  it('is one student\'s own: nothing in a choice names anybody else', () => {
    const mine: BackgroundChoice = applyChoice(
      applyChoice(NO_CHOICE, 'upload', 'conversation', '17', 'https://signed/mine.jpg'),
      'leaves', 'all', '17');
    // A choice carries a background and a link, and no student at all -- there is no field through which
    // one student's choice could reach another's screen. The database says the same thing, from the other
    // side, in __tests__/database/chat-backgrounds.test.ts.
    const keys = new Set<string>();
    for (const picked of [mine.all, ...Object.values(mine.byConversation)]) {
      for (const key of Object.keys(picked ?? {})) keys.add(key);
    }
    expect([...keys].sort()).toEqual(['background', 'url']);
  });

  it('follows the screen until the student says otherwise, and only then stops', () => {
    expect(chosenFor(NO_CHOICE, '17', 'sunset_gradient').id).toBe('sunset_gradient');
    const off = applyChoice(NO_CHOICE, 'none', 'conversation', '17');
    expect(chosenFor(off, '17', 'sunset_gradient').id).toBe('none');
  });
});
