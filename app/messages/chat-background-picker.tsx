'use client';
// SRS-216.5 (#1660, task #1677): choosing one of the backgrounds the application ships.
//
// Only the student who chooses it sees it. Nothing here is sent anywhere -- a shipped background is a name,
// and the name lives on this device until task #1678 moves it to the account. The upload tile the mockups
// show arrives with that task too, and is deliberately absent rather than present and dead.
import { useState } from 'react';
import { CHAT_BACKGROUNDS, backgroundById, type ChatBackground } from '../../lib/chat-backgrounds';
import styles from './messages.module.css';

export function ChatBackgroundPicker({
  current, onApply, onClose,
}: {
  current: ChatBackground;
  onApply: (id: string, scope: 'conversation' | 'all') => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState(current.id);
  const [scope, setScope] = useState<'conversation' | 'all'>('conversation');
  return (
    <div className={styles.sheet} role="group" aria-labelledby="chat-background-title">
      <div className={styles.sheetTop}>
        <h2 id="chat-background-title" className={styles.sheetTitle}>Chat background</h2>
        <button type="button" className={styles.retry} onClick={onClose}>Close</button>
      </div>
      <p className={styles.pickerHint}>Only you see it. The other person keeps theirs.</p>
      <ul className={styles.backgroundGrid} aria-label="Backgrounds">
        {CHAT_BACKGROUNDS.map((background) => (
          <li key={background.id}>
            <button type="button" className={styles.backgroundSwatch}
              style={background.image
                ? { backgroundImage: `url(${background.image})`, backgroundSize: 'cover', backgroundPosition: 'center', backgroundColor: background.fallback ?? undefined }
                : undefined}
              aria-pressed={picked === background.id} onClick={() => setPicked(background.id)}>
              <span className={styles.srOnly}>{background.label}. {background.description}</span>
              {!background.image && <span className={styles.swatchWord} aria-hidden="true">{background.label}</span>}
              {picked === background.id && (
                <span className={styles.backgroundTick} aria-hidden="true">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m5 13 4 4 10-10" /></svg>
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
      <p className={styles.pickerHint}>{backgroundById(picked).label} — {backgroundById(picked).description}</p>
      <div className={styles.scopeChoice}>
        <label className={styles.scopeOption}>
          <input type="radio" name="background-scope" value="conversation" checked={scope === 'conversation'}
            onChange={() => setScope('conversation')} />
          Only this conversation
        </label>
        <label className={styles.scopeOption}>
          <input type="radio" name="background-scope" value="all" checked={scope === 'all'}
            onChange={() => setScope('all')} />
          Apply to all chats
        </label>
      </div>
      <button type="button" className={styles.newGroup} onClick={() => onApply(picked, scope)}>Set background</button>
    </div>
  );
}
