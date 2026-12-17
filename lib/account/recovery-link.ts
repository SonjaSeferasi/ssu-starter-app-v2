/** Keep recovery links on the reset screen when Supabase falls back to its Site URL. */
export function recoveryLinkTarget(location: { pathname: string; search: string; hash: string }): string | null {
  if (location.pathname === '/reset-password' || location.pathname === '/reset-password/') return null;
  const query = new URLSearchParams(location.search);
  const fragment = new URLSearchParams(location.hash.replace(/^#/, ''));
  if (fragment.get('type') === 'recovery' && fragment.get('access_token')) {
    return '/reset-password' + location.hash;
  }
  if (query.get('type') === 'recovery' && query.get('token_hash')) {
    return '/reset-password?' + new URLSearchParams({ type: 'recovery', token_hash: query.get('token_hash')! });
  }
  return null;
}
