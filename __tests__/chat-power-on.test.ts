import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { POWER_ON_MS, shouldPowerOn } from '../lib/chat-power-on';
import { contrast } from '../lib/chat-backgrounds';

const read = (path: string) => readFileSync(`${process.cwd()}/${path}`, 'utf8');
const css = read('app/messages/messages.module.css');
const panel = read('app/messages/conversation-list.tsx');

function fakeWindow(options: { reduced?: boolean } = {}) {
  return { matchMedia: (query: string) => ({ matches: options.reduced === true && query.includes('reduce') }) };
}
describe('SRS-216.1 the phone switching on', () => {
  it('plays on every arrival at Chat', () => {
    // Once per session at first; the owner asked for every arrival. The gate is the mount: this panel
    // mounts when a student comes from elsewhere in SocialU and stays mounted while they move between
    // conversations, so an arrival is the only thing that starts it.
    expect(shouldPowerOn(fakeWindow())).toBe(true);
    expect(shouldPowerOn(fakeWindow())).toBe(true);
    expect(panel).not.toContain('sessionStorage');
  });

  it('also plays when the tab is pressed from inside Chat, where nothing remounts', () => {
    // The panel lives in the layout, so pressing Messages while already in Messages changes nothing
    // React would notice. Found by trying it: the first version only played on arrival from elsewhere.
    expect(panel).toContain('a[href="/messages"]');
    expect(panel).toContain("document.addEventListener('click', onClick);");
    expect(panel).toContain("document.removeEventListener('click', onClick);");
    // Pressing it twice in quick succession restarts the sequence rather than ending it early.
    expect(panel).toContain('if (powerTimer.current) clearTimeout(powerTimer.current);');
  });
  it('is refused outright when the student has asked for reduced motion', () => {
    // Not a shorter version of it: this covers the panel for two and a half seconds, and SRS-216.3 settled
    // what to do for somebody who has asked for less movement.
    expect(shouldPowerOn(fakeWindow({ reduced: true }))).toBe(false);
    // Even on a first arrival, with nothing remembered.
    expect(shouldPowerOn(fakeWindow({ reduced: true }))).toBe(false);
  });

  it('uncovers the panel only once the sequence has finished', () => {
    // The overlay fades from 1500ms over 700ms; the rows land at 2340 + 400. POWER_ON_MS is when the
    // element leaves the DOM, and it must not come first -- a panel that un-blanks mid-animation is worse
    // than no animation at all.
    const fade = /animation: panelWake (\d+)ms ease-out (\d+)ms/.exec(css);
    expect(fade).not.toBeNull();
    const overlayDone = Number(fade![1]) + Number(fade![2]);
    const rise = /animation: panelRise (\d+)ms ease-out (\d+)ms backwards/.exec(css);
    // Every delay in the stagger, not the first one that matches: the last row is the one that decides.
    const delays = [...css.matchAll(/animation-delay: (\d+)ms;/g)].map((m) => Number(m[1]));
    const rowsDone = Math.max(Number(rise![2]), ...delays) + Number(rise![1]);
    expect(POWER_ON_MS).toBeGreaterThanOrEqual(overlayDone);
    expect(POWER_ON_MS).toBeGreaterThanOrEqual(rowsDone);
    expect(POWER_ON_MS).toBe(2500);
  });

  it('is drawn only where motion is welcome, which is the second lock', () => {
    const guarded = css.slice(css.indexOf('@media (prefers-reduced-motion: no-preference) {'));
    expect(guarded).toContain('.powerOn {');
    expect(guarded).toContain('.powerFlash {');
    expect(guarded).toContain('.powerMark {');
    expect(guarded).toContain("[data-powering='true'] .panelHeader");
  });

  it('has a screen for each appearance, both of them legible', () => {
    // A black rectangle in the middle of a light page is a fault rather than a phone. Light is the
    // default and dark is the override, the way the rest of the stylesheet is written.
    const screens = {
      light: { screen: '#f4faf6', ink: '#0f2e22', mark: '#17714c' },
      dark: { screen: '#060d0a', ink: '#ffffff', mark: '#38b07a' },
    };
    for (const [appearance, pair] of Object.entries(screens)) {
      expect(contrast(pair.screen, pair.ink)).toBeGreaterThanOrEqual(4.5);
      // The U is the one at risk: the app's own green is 3.30:1 on the light screen, under the bar.
      expect(contrast(pair.screen, pair.mark)).toBeGreaterThanOrEqual(4.5);
      expect(appearance).toMatch(/light|dark/);
    }
    expect(contrast('#f4faf6', '#2f9b6b')).toBeLessThan(4.5);

    expect(css).toMatch(/\.powerOn \{[^}]*background: #f4faf6/);
    expect(css).toContain("[data-appearance='dark']) .powerOn { background: #060d0a; }");
    expect(css).toContain("[data-appearance='dark']) .powerMark b { color: #38b07a; }");
  });

  it('never stands between the student and the list', () => {
    expect(css).toMatch(/\.powerOn \{[^}]*pointer-events: none/);
    expect(panel).toContain('<div className={styles.powerOn} aria-hidden="true">');
    // It is mounted, not merely hidden: a decoration that outlives its animation is a decoration in the way.
    expect(panel).toContain('{powering && (');
    expect(panel).toContain('setTimeout(() => setPowering(false), POWER_ON_MS)');
  });

  it('decides after the first paint, not during it', () => {
    // The server cannot know what this browser has seen or asked for; deciding during render would make
    // the first paint disagree with the second.
    expect(panel).toContain('const [powering, setPowering] = useState(false);');
    const effect = panel.slice(panel.indexOf('if (!shouldPowerOn(window)) return;'));
    expect(effect.slice(0, 200)).toContain('setPowering(true)');
  });
});
