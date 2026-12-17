import { describe, expect, it } from 'vitest';
import { recoveryLinkTarget } from '../lib/account/recovery-link';

describe('recovery links that fall back to the configured Site URL', () => {
  it.each(['/login', '/forgot-password', '/', '/verify-email'])('routes a recovery session from %s to the password form', pathname => {
    expect(recoveryLinkTarget({ pathname, search: '?redirect=https://example.com', hash: '#access_token=synthetic&type=recovery&refresh_token=fixture' }))
      .toBe('/reset-password#access_token=synthetic&type=recovery&refresh_token=fixture');
  });

  it('preserves a direct recovery token but drops unrelated query parameters', () => {
    expect(recoveryLinkTarget({ pathname: '/', search: '?token_hash=synthetic&type=recovery&redirect=https://example.com', hash: '' }))
      .toBe('/reset-password?type=recovery&token_hash=synthetic');
  });

  it.each(['/reset-password', '/reset-password/'])('does not loop on %s', pathname => {
    expect(recoveryLinkTarget({ pathname, search: '', hash: '#access_token=synthetic&type=recovery' })).toBeNull();
  });

  it.each(['', '#access_token=synthetic&type=signup', '#access_token=synthetic&type=magiclink', '#type=recovery'])('does not treat an unrelated or incomplete link as recovery (%s)', hash => {
    expect(recoveryLinkTarget({ pathname: '/login', search: '', hash })).toBeNull();
  });
});
