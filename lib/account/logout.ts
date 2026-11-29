import { accessToken, clearSession } from './session';

// Called only by the confirmation's destructive action, never by its trigger.
export async function endCurrentSession() {
  const token = await accessToken();
  if (token) {
    const response = await fetch('/api/auth/logout', {
      method: 'POST', headers: { Authorization: `Bearer ${token}` }, cache: 'no-store',
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || result?.signedOut !== true) {
      throw new Error('Unable to end your session. Please try again.');
    }
  }
  // Keep local credentials on a failed server logout so it can be retried.
  clearSession();
}
