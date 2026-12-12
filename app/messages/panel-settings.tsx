'use client';
// SRS-216.4 (#1659, task #1673): the panel's settings, inside the panel.
//
// One switch, and what an accepted friend sees because of it. The switch is SRS-214.4's -- the same
// component, writing through the same PUT /api/game-room/presence, so there is one preference and Game
// Room's copy of it stays in step. Nothing here introduces a second one.
//
// The three states below are the whole of what presence can say (SRS-214.2 and SRS-214.3): Online, the
// game being played, or nothing. There is deliberately no Away, Busy or Offline -- a student who is
// hidden, opted out or simply gone has to look identical from outside, or the absence of a status
// becomes a status.
import { PresenceVisibility } from '../../components/presence/presence-visibility';
import styles from './messages.module.css';

export function PanelSettings({ onClose }: { onClose: () => void }) {
  return (
    <div className={styles.sheet} role="group" aria-labelledby="panel-settings-title">
      <div className={styles.sheetTop}>
        <h2 id="panel-settings-title" className={styles.sheetTitle}>Your status</h2>
        <button type="button" className={styles.retry} onClick={onClose}>Done</button>
      </div>
      <PresenceVisibility />
      <h3 className={styles.sheetSubtitle}>What an accepted friend can see</h3>
      <ul className={styles.statusList} aria-label="What an accepted friend can see">
        <li className={styles.statusRow}>
          <span className={`${styles.statusDot} ${styles.statusOnline}`} aria-hidden="true" />
          <span className={styles.statusText}>Online</span>
          <span className={styles.statusWhen}>while you are signed in</span>
        </li>
        <li className={styles.statusRow}>
          <span className={`${styles.statusDot} ${styles.statusPlaying}`} aria-hidden="true" />
          <span className={styles.statusText}>The game you are playing</span>
          <span className={styles.statusWhen}>instead of Online</span>
        </li>
        <li className={styles.statusRow}>
          <span className={styles.statusDot} aria-hidden="true" />
          <span className={styles.statusText}>Nothing at all</span>
          <span className={styles.statusWhen}>with the switch off</span>
        </li>
      </ul>
      <p className={styles.pickerHint}>
        Friends cannot tell the difference between the switch being off, you being signed out, and you having
        gone quiet. That is deliberate.
      </p>
    </div>
  );
}
