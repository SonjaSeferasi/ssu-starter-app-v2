'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Palette } from 'lucide-react';
import { currentDestination, isCurrentDestination, navigationDestinations } from '../../lib/navigation';
import styles from './social-shell.module.css';
import type { NavigationPosition } from '../../lib/game-room';
import { accessToken } from '../../lib/account/session';
import { MessageCountIcon, useMessageNotifications } from '../chat/message-notifications';
import type { ScreenTheme } from '../../lib/screen-themes';
import { PointsBadge } from './points-badge';
import { SearchForm } from './search-form';
import { AppearanceChoices, useAppearance } from './appearance-preferences';

type IconName = (typeof navigationDestinations)[number]['icon'] | 'profile' | 'search' | 'bell' | 'settings';

function NavigationIcon({ name }: { name: IconName }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" data-icon={name}>
      {name === 'home' && <path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z" />}
      {name === 'messages' && <><path d="M4 3h16a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-9l-6 4v-4H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" /><path d="M7 10h.01M12 10h.01M17 10h.01" strokeWidth="3" /></>}
      {name === 'game' && <><path d="M7 6h10c3 0 4 4 5 12 .2 2-2 3-3.5 1L16 16H8l-2.5 3C4 21 1.8 20 2 18 3 10 4 6 7 6Z" /><path d="M7 9v6M4 12h6M16 10h.01M19 13h.01" /></>}
      {name === 'invitations' && <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4M17 3v4M3 10h18M9 15l2 2 4-4" /></>}
      {name === 'events' && <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4M17 3v4M3 10h18M7 14h2M15 14h2M7 18h2" /></>}
      {name === 'profile' && <><circle cx="12" cy="7" r="4" /><path d="M4 21v-2a8 8 0 0 1 16 0v2Z" /></>}
      {name === 'bell' && <><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></>}
      {name === 'search' && <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>}
      {name === 'settings' && <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" /></>}
    </svg>
  );
}

type PlacementProps = { position?: NavigationPosition; onPositionChange?: (position: NavigationPosition) => void; saving?: boolean; preferenceError?: string; onRetry?: () => void };

export function SocialNavigation({ pathname, position = 'side', onPositionChange, saving, preferenceError, onRetry }: { pathname: string } & PlacementProps) {
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const createDialog = useRef<HTMLDialogElement>(null);
  const selected = currentDestination(pathname);
  return (
    <nav className={styles.navigation} aria-label="Main navigation">
      <ul className={styles.destinationList}>
        {navigationDestinations.map(({ label, href, icon, status, tag }) => (
          <li key={label}>
            {status === 'soon' ? (
              <span className={`${styles.destination} ${styles.destinationSoon}`} aria-disabled="true" title="Coming soon">
                <NavigationIcon name={icon} /><span>{label}</span><span className={styles.soonTag}>Soon</span>
              </span>
            ) : (
              <Link href={href} className={styles.destination} aria-current={href === selected ? 'page' : undefined}>
                {/* SRS-603.1: unread private/group messages, excluding invitations. */}
                {icon === 'messages' ? <MessageCountIcon unreadMessagesOnly><NavigationIcon name={icon} /></MessageCountIcon> : <NavigationIcon name={icon} />}<span>{label}</span>
                {tag === 'soon' ? <span className={styles.soonTag}>Soon</span> : null}
              </Link>
            )}
          </li>
        ))}
      </ul>
      <button className={styles.preferenceToggle} onClick={() => createDialog.current?.showModal()} aria-haspopup="dialog">
        <span aria-hidden="true">＋</span> Create
      </button>
      <dialog ref={createDialog} className={styles.createDialog} aria-labelledby="create-heading">
        <h2 id="create-heading">What would you like to create?</h2>
        {/* Native fragment links also reopen the composer when already on the feed. */}
        <a href="/#create-text-post" onClick={() => createDialog.current?.close()}>Text Post</a>
        <a href="/#create-photo-post" onClick={() => createDialog.current?.close()}>Photo Post</a>
        <Link href="/events/create" onClick={() => createDialog.current?.close()}>Event</Link>
        <button onClick={() => createDialog.current?.close()}>Cancel</button>
      </dialog>
      <div className={styles.preferences}>
        <button className={styles.preferenceToggle} onClick={() => setPreferencesOpen(!preferencesOpen)} aria-expanded={preferencesOpen} aria-controls="navigation-preferences">
          <NavigationIcon name="settings" /> Preferences
        </button>
        {preferencesOpen && <section id="navigation-preferences" className={styles.preferencePanel} aria-label="Navigation preferences">
          <p>Navigation placement</p>
          <div className={styles.placementChoices}>
            {(['side', 'bottom', 'top'] as const).map(choice => <button key={choice} aria-pressed={position === choice} disabled={saving || !onPositionChange} onClick={() => onPositionChange?.(choice)}>{choice === 'side' ? 'Side' : choice === 'bottom' ? 'Bottom' : 'Top'}</button>)}
          </div>
          {saving && <p role="status">Saving preference…</p>}
          {preferenceError && <p role="alert">{preferenceError} <button onClick={onRetry} disabled={saving}>Retry</button></p>}
          <AppearanceChoices />
          {/* "Customize Your Screen" (additional functionality, not in the
              official SRS): the canonical entry point lives here, not on
              Profile Settings, so it's discoverable from Preferences
              without a second, duplicate link elsewhere. */}
          <Link href="/profile/settings/customize" className={styles.customizeScreenLink}>
            <Palette size={18} aria-hidden="true" />
            <span><strong>Customize Your Screen</strong><small>Personalize your feed background and header style.</small></span>
          </Link>
          <button className={styles.closePreferences} onClick={() => setPreferencesOpen(false)}>Close</button>
        </section>}
      </div>
      <div className={styles.sidebarCard} aria-disabled="true">
        <p className={styles.sidebarCardTitle}>🏆 Weekly Leaderboard</p>
        <p className={styles.sidebarCardBody}>Coming soon — part of the points system.</p>
      </div>
      <p className={styles.sidebarNote}>Your campus.<br />Your people.</p>
    </nav>
  );
}

// SRS-114.7: header bell; the badge counts unread notifications and is hidden when there are none.
function NotificationBell({ pathname }: { pathname: string }) {
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const token = await accessToken();
        if (!token) return;
        const response = await fetch('/api/notifications', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
        if (!response.ok) return;
        const data = await response.json();
        if (active && typeof data.unread === 'number') setUnread(data.unread);
      } catch {
        // Keep the last count; the next refresh tries again.
      }
    }
    void load();
    const timer = window.setInterval(load, 30_000);
    window.addEventListener('socialu-notifications-changed', load);
    window.addEventListener('focus', load);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('socialu-notifications-changed', load);
      window.removeEventListener('focus', load);
    };
  }, [pathname]);
  // SRS-212.9 (LP, Chat): message notifications (unseen messages and group invitations) count on the bell too.
  // When they are the only new ones, the bell opens the Messages tab.
  const messages = useMessageNotifications().count;
  const total = unread + messages;
  const label = total ? `Notifications, ${total} unread` : 'Notifications';
  const href = !unread && messages ? '/notifications?tab=messages' : '/notifications';
  return <Link href={href} className={styles.profileLink} aria-current={isCurrentDestination(pathname, '/notifications') ? 'page' : undefined} aria-label={label}>
    <NavigationIcon name="bell" />
    {total > 0 && <span className={styles.notificationBadge} aria-hidden="true">{total > 9 ? '9+' : total}</span>}
  </Link>;
}

// "Customize Your Screen" (additional functionality, not in the official
// SRS): backgroundTheme, when set (only while on Campus Feed, computed by
// SocialShell), paints a full-viewport fixed backdrop behind the ENTIRE
// shell -- header, sidebar nav, and content alike -- not just the feed's
// own content column. The shell's chrome itself becomes a translucent
// "glass" surface (social-shell.module.css's [data-theme-active] rules)
// so the scene shows through continuously everywhere.
//
// Also used by the development-only preview; no session or private data lives here.
export function NavigationFrame({ pathname, children, community, position = 'side', backgroundTheme, ...preferences }: { pathname: string; children: React.ReactNode; community?: string | null; backgroundTheme?: ScreenTheme | null } & PlacementProps) {
  const appearance = useAppearance();
  return (
    <div className={styles.shell} data-navigation={position} data-theme-active={backgroundTheme ? 'true' : undefined} data-theme-dark={(appearance ? appearance.theme === 'dark' : backgroundTheme?.isDark) ? 'true' : undefined} data-profile={pathname === '/friends' || pathname === '/profile' || pathname.startsWith('/profile/') || pathname.startsWith('/students/') ? 'true' : undefined}>
      {backgroundTheme ? (
        <div
          className={styles.themeBackdrop}
          style={{ backgroundImage: `url(${backgroundTheme.image})`, backgroundColor: backgroundTheme.background, backgroundSize: 'cover', backgroundPosition: 'center' }}
          aria-hidden="true"
        />
      ) : null}
      <a className={styles.skipLink} href="#socialu-content">Skip to content</a>
      <header className={styles.header}>
        <Link href="/" className={styles.brand} aria-label="SocialU home">Social<span>U</span></Link>
        <span className={styles.tagline}>{community || 'Your campus community'}</span>
        <SearchForm className={styles.searchBox} />
        <div className={styles.headerActions}>
          <Link href="/search" className={`${styles.profileLink} ${styles.mobileSearch}`} aria-label="Search your campus"><NavigationIcon name="search" /></Link>
          <PointsBadge pathname={pathname} />
          <NotificationBell pathname={pathname} />
          <Link href="/profile" className={styles.profileLink} aria-current={isCurrentDestination(pathname, '/profile') ? 'page' : undefined} aria-label="Your profile">
            <NavigationIcon name="profile" />
          </Link>
        </div>
      </header>
      <SocialNavigation pathname={pathname} position={position} {...preferences} />
      <div id="socialu-content" tabIndex={-1} className={styles.content}>{children}</div>
    </div>
  );
}
