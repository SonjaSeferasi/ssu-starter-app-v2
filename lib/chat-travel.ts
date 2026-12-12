// SRS-216.3 (#1658): the row's name and picture move into the conversation's heading rather than being
// drawn again, inside 300 milliseconds, and not at all when the student has asked for reduced motion.
//
// This is hand-written rather than framework-provided on purpose: React is 18.3.1 here, so there is no
// <ViewTransition> component, and next 16.4.6's config schema has no viewTransition flag. Both were checked
// rather than assumed. What is left is the browser's own API, driven from the click.
//
// The hard part is that a view transition pairs an old element with a new one BY NAME, and a name may appear
// only once in each snapshot. The naive version -- naming the header in CSS and the rows in CSS -- puts two
// elements under one name the moment a conversation is already open, and the browser abandons the
// transition. So the names are applied by hand, to exactly one element at a time:
//
//   1. before the transition starts, the clicked row is named. The open conversation's header is not.
//   2. the callback navigates, then waits for the new header to exist.
//   3. the row's names come off and the header's go on, before the new snapshot is taken.
//
// Everything here degrades to a plain navigation: no startViewTransition, reduced motion, a header that
// never arrives, or a transition that throws all end in the student simply being on the conversation.

export const TRAVEL_MS = 300;
export const AVATAR_NAME = 'chat-peer-avatar';
export const TITLE_NAME = 'chat-peer-title';

/** How long to wait for the opened conversation's header before giving up on the movement. */
export const TRAVEL_TIMEOUT_MS = 1200;

type Win = {
  matchMedia?: (query: string) => { matches: boolean };
};

type Doc = {
  startViewTransition?: (callback: () => Promise<void> | void) => { finished: Promise<void> };
};

/**
 * Whether this student, in this browser, should see anything move.
 *
 * Checked at the moment of the move rather than once at load, so a student who turns reduced motion on
 * mid-session is obeyed on their next click.
 */
export function canTravel(doc: Doc, win: Win): boolean {
  if (typeof doc.startViewTransition !== 'function') return false;
  const reduced = win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  return reduced !== true;
}

/** The two elements of a row, or of a header, that take part in the movement. */
export type TravelPair = { avatar: HTMLElement | null; title: HTMLElement | null };

export function name(pair: TravelPair): void {
  if (pair.avatar) pair.avatar.style.viewTransitionName = AVATAR_NAME;
  if (pair.title) pair.title.style.viewTransitionName = TITLE_NAME;
}

export function unname(pair: TravelPair): void {
  if (pair.avatar) pair.avatar.style.viewTransitionName = '';
  if (pair.title) pair.title.style.viewTransitionName = '';
}

/** Resolves once `find` returns a pair with something in it, or after `timeout`. Null means it never came. */
export function waitFor(
  find: () => TravelPair,
  timeout: number,
  schedule: (callback: () => void, ms: number) => unknown,
  now: () => number,
): Promise<TravelPair | null> {
  const started = now();
  return new Promise((resolve) => {
    const look = () => {
      const found = find();
      if (found.avatar || found.title) { resolve(found); return; }
      if (now() - started >= timeout) { resolve(null); return; }
      schedule(look, 16);
    };
    look();
  });
}

export type TravelOptions = {
  doc: Doc;
  win: Win;
  /** The row that was clicked. */
  from: TravelPair;
  /** Opens the conversation. Called exactly once, whether or not anything moves. */
  go: () => void;
  /** Finds the opened conversation's heading; polled until it exists. */
  findTo: () => TravelPair;
  schedule?: (callback: () => void, ms: number) => unknown;
  now?: () => number;
  timeout?: number;
};

/**
 * Open a conversation, moving the row's name and picture into the heading if that is possible and wanted.
 *
 * Resolves when the movement is over, or at once when there is none. `go` always runs.
 */
export async function openWithTravel(options: TravelOptions): Promise<void> {
  const { doc, win, from, go, findTo } = options;
  const schedule = options.schedule ?? ((callback, ms) => setTimeout(callback, ms));
  const now = options.now ?? (() => Date.now());
  const timeout = options.timeout ?? TRAVEL_TIMEOUT_MS;

  if (!canTravel(doc, win)) { go(); return; }

  name(from);
  let transition: { finished: Promise<void> };
  try {
    transition = doc.startViewTransition!(async () => {
      go();
      const to = await waitFor(findTo, timeout, schedule, now);
      // The row gives the names up before the heading takes them: two elements under one name in the same
      // snapshot is what makes a browser abandon the transition.
      unname(from);
      if (to) name(to);
    });
  } catch {
    // A browser that has the method but refuses the call still has to open the conversation.
    unname(from);
    go();
    return;
  }
  try {
    await transition.finished;
  } catch {
    // A transition can be skipped -- another one starting, the tab hidden. Nothing to undo but the names.
  } finally {
    unname(from);
  }
}
