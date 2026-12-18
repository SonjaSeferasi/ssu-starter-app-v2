import { createElement, type ReactNode } from 'react';
import { createRequire } from 'node:module';
import { expect, it } from 'vitest';
import { RewardRules } from '../components/points/reward-rules';
import type { ParticipationStatus } from '../lib/game-participation-client';
const { renderToStaticMarkup } = createRequire(import.meta.url)('react-dom/server') as { renderToStaticMarkup(node: ReactNode): string };
const status: ParticipationStatus = {
  count: 6, qualifiedToday: true, forgivenRemaining: 3, rewardPoints: 10, earnedPointsToday: 10,
  timeZone: 'America/New_York', leaderboards: {}, earningRates: { snipe: 25, level_completion: 25 },
  milestones: [{ days: 7, points: 50, awarded: false }, { days: 14, points: 100, awarded: false }, { days: 30, points: 250, awarded: false }],
};
it('explains the next milestone, all rates, saved-zone boundary, reset and history destination', () => {
  const html = renderToStaticMarkup(createElement(RewardRules, { status }));
  expect(html).toContain('7 qualifying days · 50 bonus points');
  expect(html).toContain('14 qualifying days: 100 points');
  expect(html).toContain('30 qualifying days: 250 points');
  expect(html).toContain('America/New_York'); expect(html).toContain('midnight (00:00)');
  expect(html).toContain('Sunday through Saturday'); expect(html).toContain('fourth missed day resets');
  expect(html).toContain('href="/game-room/points"'); expect(html).toContain('<summary>');
});
it('stops promising a next award after the final milestone', () => {
  const html = renderToStaticMarkup(createElement(RewardRules, { status: { ...status, count: 31 } }));
  expect(html).toContain('No further milestone bonuses'); expect(html).not.toContain('Next milestone:');
});
it('reports unavailable configuration instead of inventing earning rates', () => {
  const html = renderToStaticMarkup(createElement(RewardRules, { status: { ...status, milestones: undefined, earningRates: undefined } }));
  expect(html).toContain('Bonus rates are temporarily unavailable');
  expect(html).toContain('Rate temporarily unavailable'); expect(html).not.toContain('50 bonus points');
});
