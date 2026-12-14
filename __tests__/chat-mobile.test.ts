import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// SRS-216.1, the second half: on a narrower window Chat shows one of the two with a way back to the
// list. These cover what that has to mean on a real phone, each one measured in the running app at
// 375 x 812 with the navigation on the side, where the rail takes 84px and leaves the phone 259.
//
// vitest runs with environment 'node' and there is no React testing library, so these read the
// stylesheet the way the other Chat tests do.

const css = readFileSync(`${process.cwd()}/app/messages/messages.module.css`, 'utf8');
/** The stylesheet without its comments, for asking what it DOES rather than what it says. */
const declarations = css.replace(/\/\*[\s\S]*?\*\//g, '');

/** The body of one @container block. */
function containerBlock(name: string, query: string): string {
  const start = css.indexOf(`@container ${name} (${query}) {`);
  if (start < 0) throw new Error(`no @container ${name} (${query}) in the stylesheet`);
  const end = css.indexOf('\n}', start);
  if (end < 0) throw new Error(`@container ${name} (${query}) is never closed`);
  return css.slice(start, end);
}

/** One rule's declarations, by its selector at the start of a line. */
function rule(selector: string): string {
  const at = css.indexOf(`\n${selector} {`);
  if (at < 0) throw new Error(`no rule for ${selector}`);
  return css.slice(at + 1, css.indexOf('}', at) + 1);
}

describe('SRS-216.1 the phone fits what the window gives it', () => {
  it('sizes the panel heading from the panel, not from a step someone guessed', () => {
    // A 375px phone leaves the panel 259 -- between the 290 and 250 steps that used to carry this --
    // so the heading kept the size meant for 290 and the gear was drawn through the word Messages.
    const heading = rule('.heading');
    expect(heading).toContain('100cqi');
    expect(heading).toContain('var(--heading-overhead)');
    expect(heading, 'never bigger than the design size').toContain('min(30px,');
    // The steps must not set a size of their own again, or the fault returns at the width between them.
    for (const q of ['max-width: 290px', 'max-width: 250px', 'max-width: 215px']) {
      expect(containerBlock('phone', q), `${q} sets the heading size again`).not.toMatch(/\.heading \{[^}]*font-size/);
    }
  });

  it('cuts the heading short rather than letting a control land on it', () => {
    const heading = rule('.heading');
    expect(heading).toContain('overflow: hidden');
    expect(heading).toContain('text-overflow: ellipsis');
    expect(heading).toContain('white-space: nowrap');
  });

  it('moves the room the heading has with the controls that take it', () => {
    // The gear and plus shrink at 250 and again at 215; a single constant was right on one side only.
    expect(rule('.panelHeader')).toContain('--heading-overhead: 138px');
    expect(containerBlock('phone', 'max-width: 250px')).toContain('--heading-overhead: 118px');
    expect(containerBlock('phone', 'max-width: 215px')).toContain('--heading-overhead: 110px');
  });
});

describe('SRS-216.1 the message box on a phone', () => {
  it('wraps rather than squeezing the field out of existence', () => {
    // Measured at 375: the four tools, the field and Send want 318px and the row has 197. The field was
    // flexed to 0px wide -- a student could type and see nothing -- and Send hung 33px off the phone.
    const composer = rule('.composer');
    expect(composer).toContain('flex-wrap: wrap');
    expect(composer).toContain('row-gap');
  });

  it('keeps the field and Send on the same line as each other', () => {
    // The basis decides where the line breaks: too large and Send drops to a third line, too small and
    // a 1024px window stops fitting on one line, which it used to.
    expect(rule('.input')).toContain('flex: 1 1 90px');
  });
});

describe('SRS-216.1 nothing is drawn outside the phone', () => {
  it('limits a GIF by its bubble rather than by the window', () => {
    // 70vw of a 375px screen is 262px, inside a phone 259px wide: the GIF hung over the edge.
    expect(rule('.gifBubble')).toContain('max-width: min(260px, 100%)');
    expect(declarations, 'no viewport width should decide a size inside the phone').not.toContain('70vw');
  });
});

describe('SRS-216.1 what sits below the phone can be reached', () => {
  const phone = containerBlock('chat', 'max-width: 700px');

  it('lets the panel move with the page so Snipe is not buried under it', () => {
    // One column puts the Snipe section below the panel. Pinned, the panel covered all 67px of it:
    // elementFromPoint over Snipe answered with the conversation list.
    expect(phone).toContain('.listPanel { position: relative; }');
  });

  it('keeps the panel a containing block, so the power-on stays inside the phone', () => {
    // static here let the boot screen take its bounds from the viewport instead: 375 x 812, playing
    // over the navigation and the page behind it.
    expect(phone, 'static would free the absolutely positioned power-on').not.toContain('position: static');
    // The overlay has no size of its own: it takes the panel's, and only while the panel is positioned.
    expect(css).toMatch(/\.powerOn \{\s*\n?\s*position: absolute; inset: 0;/);
  });

  it('does not trap a swipe made over the list', () => {
    // The list is not scrollable with a few conversations, but overscroll containment still stopped the
    // page scrolling the 83px needed to bring Snipe into view -- and the phone is the whole screen.
    expect(rule('.conversationList')).not.toContain('overscroll-behavior');
    // The conversation's own list keeps it: there the page has nowhere to go.
    expect(rule('.messages')).toContain('overscroll-behavior: contain');
  });
});

describe('SRS-216.1 the conversation header on a phone', () => {
  it('spends one row on a direct message', () => {
    // 120px for the name asked for more than the row had, so a back arrow, a face, a name and one
    // button took two rows and 129px of a phone's height, the second holding one icon alone. 81px now.
    expect(containerBlock('chat', 'max-width: 700px')).toContain('.headerText { flex: 1 1 64px; }');
  });
});
