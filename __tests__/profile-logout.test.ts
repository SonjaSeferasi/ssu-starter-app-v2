import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement, type ReactNode } from 'react';
import { createRequire } from 'node:module';
const { renderToStaticMarkup } = createRequire(import.meta.url)('react-dom/server') as { renderToStaticMarkup(node: ReactNode): string };
const { token, clear } = vi.hoisted(() => ({ token: vi.fn(), clear: vi.fn() }));
vi.mock('../lib/account/session', () => ({ accessToken: token, clearSession: clear }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));
import { endCurrentSession } from '../lib/account/logout';
import { ProfileLogout } from '../components/profile/profile-logout';

beforeEach(() => { vi.resetAllMocks(); token.mockResolvedValue('owner-token'); });
afterEach(() => vi.unstubAllGlobals());

describe('SRS-108.1 confirmation and logout acknowledgement', () => {
  it('renders a closed, labelled confirmation without ending the session', () => {
    const request = vi.fn(); vi.stubGlobal('fetch', request);
    const html = renderToStaticMarkup(createElement(ProfileLogout));
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('Log out of SocialU?');
    expect(html).toMatch(/<dialog[^>]+aria-labelledby=/);
    expect(html).not.toMatch(/<dialog[^>]*\sopen(?:[\s=>])/);
    expect(token).not.toHaveBeenCalled(); expect(request).not.toHaveBeenCalled(); expect(clear).not.toHaveBeenCalled();
  });
  it('clears credentials only after the existing endpoint acknowledges logout', async () => {
    let release!: (response: Response) => void;
    const request = vi.fn(() => new Promise<Response>(resolve => { release = resolve; }));
    vi.stubGlobal('fetch', request);
    const operation = endCurrentSession();
    await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
    expect(clear).not.toHaveBeenCalled();
    release(Response.json({ signedOut: true })); await operation;
    expect(request).toHaveBeenCalledWith('/api/auth/logout', expect.objectContaining({ method: 'POST', headers: { Authorization: 'Bearer owner-token' } }));
    expect(clear).toHaveBeenCalledOnce();
  });
  it.each([Response.json({ signedOut: false }), Response.json({}), new Response('not JSON'), Response.json({ error: 'private provider detail' }, { status: 503 })])
    ('preserves credentials on an unsuccessful or unconfirmed response', async response => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
      await expect(endCurrentSession()).rejects.toThrow('Unable to end your session');
      expect(clear).not.toHaveBeenCalled();
    });
  it('preserves credentials if the request is interrupted', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await expect(endCurrentSession()).rejects.toThrow(); expect(clear).not.toHaveBeenCalled();
  });
  it('cleans stale local state when no access token remains', async () => {
    token.mockResolvedValue(null); const request = vi.fn(); vi.stubGlobal('fetch', request);
    await endCurrentSession(); expect(request).not.toHaveBeenCalled(); expect(clear).toHaveBeenCalledOnce();
  });
});
