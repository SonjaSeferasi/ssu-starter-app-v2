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

type Win = {
  matchMedia?: (query: string) => { matches: boolean } | null;
};

/**
 * Whether to play it now.
 *
 * It plays on every arrival at Chat -- the panel mounts when a student comes from somewhere else in
 * SocialU, and not when they move between conversations, so this is once per visit to Messages rather
 * than once per click of anything. It was once per session first; the owner asked for every arrival.
 *
 * Reduced motion is checked here rather than left to CSS, because the sequence is not only movement: it
 * covers the panel for two and a half seconds. SRS-216.3 settled this for the conversation travel and the
 * answer is the same one -- a student who has asked for less movement has usually asked because movement
 * makes them ill, and showing them a shorter version of it is not the point.
 */
export function shouldPowerOn(win: Win): boolean {
  return win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches !== true;
}
