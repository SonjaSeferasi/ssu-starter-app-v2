import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// SRS-216.6: Invite friends and Members open under the conversation header, at the top of the box.
//
// Both panels are written as `position: absolute; top: calc(100% + Npx)`, which measures 100% of their
// containing block -- the nearest positioned ancestor. They were written on 26 and 27 October while
// .header was `position: sticky`, so 100% was the header and they opened just below it. On 12 December
// d17b7a7 made .conversation a sticky box and daef9ec unstuck .header, and with no positioned ancestor
// left inside the box the panels began measuring .conversation instead: `top: 100%` became the bottom of
// the whole conversation, past the composer and outside the box's `overflow: hidden`.
//
// So the thing to hold is not a pixel figure but the relationship: .header stays the positioned ancestor
// of anything that hangs off it. vitest runs with environment 'node', so these read the stylesheet the
// way the other Chat tests do.

const css = readFileSync(`${process.cwd()}/app/messages/messages.module.css`, 'utf8');
const declarations = css.replace(/\/\*[\s\S]*?\*\//g, '');

/** One rule's declarations, by its selector at the start of a line. */
function rule(selector: string): string {
  const at = declarations.indexOf(`\n${selector} {`);
  if (at < 0) throw new Error(`no rule for ${selector}`);
  return declarations.slice(at + 1, declarations.indexOf('}', at) + 1);
}

/** The z-index a rule sets, or null. */
function zIndex(selector: string): number | null {
  const found = /z-index:\s*(-?\d+)/.exec(rule(selector));
  return found ? Number(found[1]) : null;
}

describe('the panels that hang off the conversation header', () => {
  it('measures them against the header, which is positioned for exactly that reason', () => {
    expect(rule('.header')).toMatch(/position:\s*relative/);
  });

  it('keeps both panels hanging off the bottom edge of whatever holds them', () => {
    for (const selector of ['.invitePanel', '.memberPanel']) {
      expect(rule(selector)).toMatch(/position:\s*absolute/);
      expect(rule(selector)).toMatch(/top:\s*calc\(100% \+ \d+px\)/);
    }
  });

  it('does not re-stick the header, which was the wrong half of the old rule', () => {
    // It stuck to var(--header-height) when the conversation was a column of page. In a box of its own
    // height it is the first row, and that offset pushed it down the inside of the box with nothing above.
    expect(rule('.header')).not.toMatch(/position:\s*sticky/);
  });

  it('paints the header above the composer, so a tall panel is not cut off by it', () => {
    // .invitePanel is up to 440px tall and starts under an ~92px header, so in a short window it reaches
    // the composer. Equal z-index would hand the overlap to .footer, which comes later in the file.
    const header = zIndex('.header');
    const footer = zIndex('.footer');
    expect(header).not.toBeNull();
    expect(footer).not.toBeNull();
    expect(header as number).toBeGreaterThan(footer as number);
  });

  it('leaves the conversation clipping its own corners', () => {
    // The panels are inside the box now, so `overflow: hidden` is free to keep the rounded corners.
    expect(rule('.conversation')).toMatch(/overflow:\s*hidden/);
  });
});
