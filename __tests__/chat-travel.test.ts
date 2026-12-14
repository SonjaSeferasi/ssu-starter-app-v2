import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  AVATAR_NAME, TITLE_NAME, TRAVEL_MS, TRAVEL_TIMEOUT_MS,
  canTravel, name, unname, openWithTravel, waitFor, type TravelPair,
} from '../lib/chat-travel';

// SRS-216.3 (#1658): the row's name and picture move into the heading, inside 300 ms, and not at all under
// reduced motion.
//
// These drive the real functions with stand-ins for the document and the window, so what is tested is the
// behaviour rather than the shape of the source. The movement itself is the browser's; what this code owns
// is when it starts, which elements are named at which moment, and what happens when it cannot run.

const el = () => ({ style: {} as Record<string, string> }) as unknown as HTMLElement;
const pair = (): TravelPair => ({ avatar: el(), title: el() });
const styleOf = (e: HTMLElement | null) => (e as unknown as { style: Record<string, string> }).style.viewTransitionName;

/** A document whose startViewTransition runs the callback and resolves, like a browser that supports it.
 *  `onSnapshot` runs when the callback is done and the new snapshot would be taken -- the one moment at
 *  which the heading is supposed to be carrying the names. */
function supportingDoc(onSnapshot?: () => void) {
  const calls: Array<() => Promise<void> | void> = [];
  return {
    calls,
    doc: {
      startViewTransition(callback: () => Promise<void> | void) {
        calls.push(callback);
        const finished = Promise.resolve(callback()).then(() => { onSnapshot?.(); });
        return { finished };
      },
    },
  };
}

const win = (reduced: boolean) => ({ matchMedia: () => ({ matches: reduced }) });

describe('SRS-216.3 when anything moves at all', () => {
  it('moves when the browser can and the student has not asked otherwise', () => {
    expect(canTravel(supportingDoc().doc, win(false))).toBe(true);
  });

  it('does not move when the student asked for reduced motion', () => {
    expect(canTravel(supportingDoc().doc, win(true))).toBe(false);
  });

  it('does not move in a browser without view transitions', () => {
    expect(canTravel({}, win(false))).toBe(false);
  });

  it('moves when the browser cannot answer about motion at all', () => {
    // No matchMedia is not a request for stillness; only reduce is.
    expect(canTravel(supportingDoc().doc, {})).toBe(true);
  });

  it('is 300 milliseconds, the clause\'s number', () => {
    expect(TRAVEL_MS).toBe(300);
  });
});

describe('SRS-216.3 one element under each name at a time', () => {
  it('names the row, then hands the names to the heading', async () => {
    const from = pair();
    const to = pair();
    const seen: string[] = [];
    const atSnapshot: Record<string, string> = {};
    const { doc } = supportingDoc(() => {
      atSnapshot.headingAvatar = styleOf(to.avatar);
      atSnapshot.headingTitle = styleOf(to.title);
      atSnapshot.rowAvatar = styleOf(from.avatar);
    });
    await openWithTravel({
      doc, win: win(false), from,
      go: () => { seen.push('opened'); seen.push(`row:${styleOf(from.avatar)}`); },
      findTo: () => to,
    });
    expect(seen).toEqual(['opened', `row:${AVATAR_NAME}`]);
    // While the snapshot is taken the heading carries them and the row does not.
    expect(atSnapshot).toEqual({ headingAvatar: AVATAR_NAME, headingTitle: TITLE_NAME, rowAvatar: '' });
  });

  it('leaves nothing named once the journey is over', async () => {
    // The heading used to keep the names for good. The next row clicked was then named alongside it, and
    // the browser answered "Unexpected duplicate view-transition-name: chat-peer-avatar" and abandoned
    // the move -- so the journey ran exactly once per page load.
    const from = pair();
    const to = pair();
    await openWithTravel({ doc: supportingDoc().doc, win: win(false), from, go: () => {}, findTo: () => to });
    expect(styleOf(to.avatar), 'the heading still wears the name').toBe('');
    expect(styleOf(to.title)).toBe('');
    expect(styleOf(from.avatar)).toBe('');
    expect(styleOf(from.title)).toBe('');
  });

  it('a second journey names one element at a time, as the first did', async () => {
    // The real sequence that failed: open one conversation, then open another from the list beside it.
    const heading = pair();
    const firstRow = pair();
    const secondRow = pair();
    const { doc } = supportingDoc();
    await openWithTravel({ doc, win: win(false), from: firstRow, go: () => {}, findTo: () => heading });

    const named: string[][] = [];
    const record = () => named.push(
      [heading.avatar, firstRow.avatar, secondRow.avatar].map((e) => styleOf(e) || '-'));
    const second = supportingDoc(record);
    await openWithTravel({
      doc: second.doc, win: win(false), from: secondRow,
      go: record, findTo: () => heading,
    });
    // At the open, only the clicked row. At the snapshot, only the heading. Never two at once.
    expect(named).toEqual([['-', '-', AVATAR_NAME], [AVATAR_NAME, '-', '-']]);
  });

  it('takes the names off a heading that is still wearing them', async () => {
    // Belt and braces for a transition the browser abandoned part-way, which leaves the heading named
    // with no finally of ours having run.
    const heading = pair();
    name(heading);
    const row = pair();
    let namedAtOpen: string[] = [];
    await openWithTravel({
      doc: supportingDoc().doc, win: win(false), from: row,
      go: () => { namedAtOpen = [styleOf(heading.avatar) || '-', styleOf(row.avatar) || '-']; },
      findTo: () => heading,
    });
    expect(namedAtOpen).toEqual(['-', AVATAR_NAME]);
  });

  it('opens the conversation exactly once, whatever else happens', async () => {
    let opened = 0;
    await openWithTravel({
      doc: supportingDoc().doc, win: win(false), from: pair(),
      go: () => { opened += 1; }, findTo: () => pair(),
    });
    expect(opened).toBe(1);
  });

  it('opens it once with no transition to be had', async () => {
    let opened = 0;
    await openWithTravel({ doc: {}, win: win(false), from: pair(), go: () => { opened += 1; }, findTo: () => pair() });
    expect(opened).toBe(1);
  });

  it('leaves no name behind when the heading never arrives', async () => {
    const from = pair();
    let opened = 0;
    await openWithTravel({
      doc: supportingDoc().doc, win: win(false), from,
      go: () => { opened += 1; },
      findTo: () => ({ avatar: null, title: null }),
      schedule: (callback) => callback(),
      now: (() => { let n = 0; return () => (n += 600); })(),
      timeout: 1000,
    });
    expect(opened).toBe(1);
    expect(styleOf(from.avatar)).toBe('');
  });

  it('still opens the conversation when the browser refuses the transition', async () => {
    let opened = 0;
    const doc = { startViewTransition() { throw new Error('refused'); } };
    const from = pair();
    await openWithTravel({ doc, win: win(false), from, go: () => { opened += 1; }, findTo: () => pair() });
    expect(opened).toBe(1);
    expect(styleOf(from.avatar)).toBe('');
  });

  it('under reduced motion it opens with nothing named', async () => {
    const from = pair();
    let opened = 0;
    await openWithTravel({
      doc: supportingDoc().doc, win: win(true), from, go: () => { opened += 1; }, findTo: () => pair(),
    });
    expect(opened).toBe(1);
    expect(styleOf(from.avatar)).toBeUndefined();
  });
});

describe('SRS-216.3 waiting for the heading', () => {
  it('resolves as soon as it exists', async () => {
    let tries = 0;
    const to = pair();
    const found = await waitFor(() => (tries++ < 2 ? { avatar: null, title: null } : to), 1000,
      (callback) => callback(), () => 0);
    expect(found).toBe(to);
    expect(tries).toBe(3);
  });

  it('gives up after the timeout rather than waiting forever', async () => {
    let now = 0;
    const found = await waitFor(() => ({ avatar: null, title: null }), 100,
      (callback) => callback(), () => (now += 60));
    expect(found).toBeNull();
  });

  it('has a timeout at all', () => {
    expect(TRAVEL_TIMEOUT_MS).toBeGreaterThan(0);
  });
});

describe('SRS-216.3 naming helpers', () => {
  it('sets and clears both names, and tolerates a missing element', () => {
    const one = { avatar: el(), title: null };
    name(one);
    expect(styleOf(one.avatar)).toBe(AVATAR_NAME);
    unname(one);
    expect(styleOf(one.avatar)).toBe('');
  });
});

describe('SRS-216.3 where the movement is declared', () => {
  const css = readFileSync(`${process.cwd()}/app/messages/messages.module.css`, 'utf8');
  const list = readFileSync(`${process.cwd()}/app/messages/conversation-list.tsx`, 'utf8');
  const conversation = readFileSync(`${process.cwd()}/app/messages/[conversationId]/page.tsx`, 'utf8');

  it('declares 300 ms once, and only outside reduced motion', () => {
    const guard = css.slice(css.indexOf('@media (prefers-reduced-motion: no-preference) {'));
    expect(guard).toContain('animation-duration: 300ms');
    expect(css.match(/::view-transition-group/g)?.length).toBe(2);
    const outside = css.slice(0, css.indexOf('@media (prefers-reduced-motion: no-preference) {'));
    expect(outside).not.toContain('::view-transition-group');
  });

  it('both ends of the journey are marked', () => {
    expect(list).toContain('data-travel="row-avatar"');
    expect(list).toContain('data-travel="row-title"');
    expect(conversation).toContain('data-travel="header-avatar"');
    expect(conversation).toContain('data-travel="header-title"');
  });

  it('a modified click is left to the browser', () => {
    const handler = list.slice(list.indexOf('function openRow'), list.indexOf('function openRow') + 900);
    expect(handler).toContain('event.metaKey || event.ctrlKey || event.shiftKey || event.altKey');
    expect(handler).toContain('event.button !== 0');
    expect(handler).toContain('if (!canTravel(document, window)) return;');
  });
});
