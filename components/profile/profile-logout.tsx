'use client';

import { useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { endCurrentSession } from '../../lib/account/logout';
import styles from './profile.module.css';
import dialogStyles from './profile-logout.module.css';

export function ProfileLogout() {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState('');
  const title = useId();
  const description = useId();

  // Cancellation changes only the modal: keep both session stores and the URL.
  function cancelLogout() {
    if (pending.current) return;
    setError('');
    dialog.current?.close();
  }

  async function confirmLogout() {
    if (!dialog.current?.open || pending.current) return;
    pending.current = true;
    setLoggingOut(true);
    setError('');
    try {
      await endCurrentSession();
      dialog.current?.close();
      router.replace('/login');
    } catch {
      setError('Unable to end your session. Please try again.');
    } finally {
      pending.current = false;
      setLoggingOut(false);
    }
  }

  return <>
    <button type="button" className={`${styles.button} ${styles.secondary}`} disabled={loggingOut}
      aria-haspopup="dialog" onClick={() => { setError(''); dialog.current?.showModal(); }}>
      Log out
    </button>
    <dialog ref={dialog} className={dialogStyles.dialog} aria-labelledby={title} aria-describedby={description}
      onCancel={event => { event.preventDefault(); cancelLogout(); }}>
      <h2 id={title}>Log out of SocialU?</h2>
      <p id={description}>You will need to sign in again on this device.</p>
      {error && <p className={dialogStyles.error} role="alert">{error}</p>}
      <div className={dialogStyles.actions}>
        <button type="button" className={`${styles.button} ${styles.secondary}`} disabled={loggingOut}
          onClick={cancelLogout} autoFocus>Cancel</button>
        <button type="button" className={styles.button} disabled={loggingOut} onClick={confirmLogout}>
          {loggingOut ? 'Logging out…' : 'Log out'}
        </button>
      </div>
    </dialog>
  </>;
}
