// UR-600: one shared destination list, including one combined Events and Trending page.
// `status: 'soon'` entries are layout placeholders for a teammate's not-yet-built
// feature (visual only, per MS's SRS-301-304 work) — not real routes.
// `tag: 'soon'` on a `status: 'live'` entry keeps the real, working route
// clickable but visually marks it as a teammate's feature, not MS's.
// Snipe is deliberately absent: it is played inside group chats, not from the navbar.
type NavigationDestination = {
  label: string; href: string; icon: 'home' | 'messages' | 'game' | 'invitations' | 'events';
  status: 'live' | 'soon'; tag: 'soon' | undefined;
};

export const navigationDestinations: readonly NavigationDestination[] = [
  { label: 'Campus Feed', href: '/', icon: 'home', status: 'live', tag: undefined },
  { label: 'Messages', href: '/messages', icon: 'messages', status: 'live', tag: 'soon' },
  { label: 'Game Room', href: '/game-room', icon: 'game', status: 'live', tag: 'soon' },
  // Event invitations: upcoming events the student is invited to, with Accept and Decline (UR-402/UR-403).
  { label: 'Invitations', href: '/events/invitations', icon: 'invitations', status: 'live', tag: undefined },
  { label: 'Events', href: '/events', icon: 'events', status: 'live', tag: 'soon' },
];

export function isCurrentDestination(pathname: string, href: string) {
  return pathname === href || (href !== '/' && pathname.startsWith(`${href}/`));
}

// The one destination to highlight: the most specific match, so /events/invitations selects Invitations, not Events.
export function currentDestination(pathname: string) {
  return navigationDestinations
    .filter(({ status, href }) => status === 'live' && isCurrentDestination(pathname, href))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

export function isGamePage(pathname: string) {
  return ['/game-1', '/wordle', '/game-room/game-1', '/game-room/wordle', '/dev/jumpyland']
    .some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

export function isStandalonePage(pathname: string) {
  return isGamePage(pathname) || ['/world-explorer', '/login', '/register', '/verify-email', '/forgot-password', '/reset-password', '/account/security', '/dev/navigation', '/dev/game-room']
    .some((path) => pathname === path || pathname.startsWith(`${path}/`));
}
