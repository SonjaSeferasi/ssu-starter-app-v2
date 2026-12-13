// SRS-216.1 (#1655): the panel wakes like a phone being switched on.
//
// The list is drawn as a phone, so the first time a student reaches Chat in a session it behaves like one:
// a hairline of light, the SocialU mark, then the panel itself arriving. After that it is a panel, and a
// student who crosses Chat ten times in an afternoon sees it once.
//
// Nothing here decides what it looks like -- that is messages.module.css -- only whether it plays, and for
// how long. The two are kept in step by __tests__/chat-power-on.test.ts, which reads both.

/** The whole sequence, start to finish. Chosen with the mockup in front of us, not derived. */
export const POWER_ON_MS = 2500;

/** One per session, not one per visit: sessionStorage, so a new tab is a new arrival. */
export const POWER_ON_KEY = 'socialu-chat-power-on';

type Win = {
  matchMedia?: (query: string) => { matches: boolean } | null;
  sessionStorage?: { getItem(key: string): string | null; setItem(key: string, value: string): void };
};

/**
 * Whether to play it now.
 *
 * Reduced motion is checked here rather than left to CSS, because the sequence is not only movement: it
 * covers the panel for two and a half seconds. SRS-216.3 settled this for the conversation travel and the
 * answer is the same one -- a student who has asked for less movement has usually asked because movement
 * makes them ill, and showing them a shorter version of it is not the point.
 *
 * A browser with no sessionStorage (private modes have refused it) plays it and moves on: the fallback is
 * the animation, not an error.
 */
export function shouldPowerOn(win: Win): boolean {
  if (win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true) return false;
  try {
    if (win.sessionStorage?.getItem(POWER_ON_KEY) === 'done') return false;
  } catch {
    return true;
  }
  return true;
}

/** Remember it, so the rest of the session is just Chat. */
export function rememberPowerOn(win: Win): void {
  try {
    win.sessionStorage?.setItem(POWER_ON_KEY, 'done');
  } catch {
    // A browser that refuses storage sees it once per page instead of once per session. That is the whole
    // consequence, and it is not worth a failed render.
  }
}
