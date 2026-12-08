import Link from 'next/link';
import styles from './points.module.css';
import type { ParticipationStatus } from '../../lib/game-participation-client';
export function RewardRules({ status }: { status: ParticipationStatus }) {
  const rates = status.earningRates;
  const next = status.milestones?.find(m => m.days > status.count);
  return <section className={styles.rules} aria-label="Points and streak rules">
    <p><Link href="/game-room/points">Review your points history</Link></p>
    {next ? <p>Next milestone: <strong>{next.days} qualifying days · {next.points.toLocaleString()} bonus points</strong></p>
      : status.count >= 30 ? <p>You reached the final 30-day milestone. No further milestone bonuses apply to this streak.</p>
      : <p>Milestone information is temporarily unavailable.</p>}
    <details><summary>How to earn points and keep your streak</summary>
      <ul>
        <li>Daily participation: {status.rewardPoints} points once per day after successfully opening a DormSpace hall or room, or starting a playable World Explorer level. Starting a legacy Jumpyland run also uses this same daily allowance. Reopening or using multiple activities gives no extra daily credit.</li>
        <li>Snipe: {rates?.snipe === undefined ? 'Rate temporarily unavailable' : `${rates.snipe} points per identity-verified tagged friend`}, credited to the photographer when everyone permits sharing and the photo is published. Requests expire after 24 hours; each photographer/friend pair has a 24-hour cooldown. Removing a published Snipe keeps its earned points.</li>
        <li>Jumpyland (legacy earning route): {rates?.level_completion === undefined ? 'Rate temporarily unavailable' : `${rates.level_completion} points`} for each new server-confirmed, started completion, including an eligible replay. Retrying delivery of one completion never awards twice. World Explorer participation gives the daily reward; it does not imply Jumpyland completion points.</li>
      </ul>
      <p>{status.timeZone ? `Your saved participation time zone is ${status.timeZone}. Each day runs from midnight (00:00) to the next midnight in that zone, even when you travel.` : 'Your first qualifying activity saves your participation time zone. Days then run from midnight (00:00) to the next midnight in that saved zone.'}</p>
      <p>Weeks run Sunday through Saturday in your saved zone. Up to three missed days in each week are forgiven and leave the qualifying-day count unchanged. The fourth missed day resets the streak. A new streak can earn its own milestones.</p>
      <h3>Shared streak milestone bonuses</h3>
      {status.milestones?.length ? <ul>{status.milestones.map(m => <li key={m.days}>{m.days} qualifying days: {m.points.toLocaleString()} points{m.awarded ? ' · awarded on this streak' : ''}</li>)}</ul> : <p>Bonus rates are temporarily unavailable.</p>}
      <p>Each threshold is awarded once per account and streak when reached. Forgiven days do not advance milestones. Existing days before milestone rewards were enabled are not backfilled. Points are shared across SocialU and cannot be converted to money.</p>
    </details>
  </section>;
}
