import { beforeEach, describe, expect, it, vi } from 'vitest';

// SRS-214.1 (#1495): the Online heartbeat for ordinary pages. What is tested is the account boundary --
// whose presence a request can touch, and what the route refuses -- not the database rules, which live in
// the migration and are pinned by __tests__/online-presence.test.ts.
const { getClient, getUser, rpc } = vi.hoisted(() => ({ getClient: vi.fn(), getUser: vi.fn(), rpc: vi.fn() }));
vi.mock('../../lib/supabase', () => ({ getSupabaseClient: getClient }));
import { GET, POST, DELETE } from '../../app/api/presence/online/route';

const token = 'header.' + Buffer.from(JSON.stringify({ iat: 1791849600, session_id: 'fixture' })).toString('base64url') + '.signature';
const sid = '10000000-0000-4000-8000-000000000001';
const later = () => new Date(Date.now() + 60000).toISOString();
const snapshot = (friends: unknown[] = []) => ({ visible: true, serverTime: new Date().toISOString(), friends });
const request = (method: string, body?: unknown, auth = token) =>
  new Request('http://localhost/api/presence/online', {
    method, headers: { Authorization: `Bearer ${auth}`, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'fixture');
  getClient.mockReturnValue({ auth: { getUser }, rpc });
  getUser.mockResolvedValue({ data: { user: { id: 'verified-owner', email_confirmed_at: '2026-12-01' } } });
  rpc.mockImplementation(async (name: string, args: Record<string, unknown>) => ({
    data: name === 'socialu_session_guard' ? true : args.p_action === 'read' ? snapshot() : { visible: true },
  }));
});

describe('SRS-214.1 the Online presence account boundary', () => {
  it('returns a snapshot nothing is allowed to cache', async () => {
    const response = await GET(request('GET'));
    expect(response.status).toBe(200);
    // A cached snapshot is a status that outlives the session it describes.
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('takes whose presence it is from the verified session, never from the body', async () => {
    expect((await POST(request('POST', { sessionId: sid, p_auth_id: 'victim', student_id: 9 }))).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('socialu_online_presence', { p_auth_id: 'verified-owner', p_action: 'heartbeat', p_session: sid });
  });

  it('leaves only the verified account session', async () => {
    expect((await DELETE(request('DELETE', { sessionId: sid }))).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('socialu_online_presence', { p_auth_id: 'verified-owner', p_action: 'leave', p_session: sid });
  });

  it.each([{ sessionId: 'invalid' }, { sessionId: 1 }, { sessionId: null }, {}, { sessionId: `${sid} ` }])
    ('refuses the heartbeat %j before the database is asked', async (body) => {
      expect((await POST(request('POST', body))).status).toBe(400);
      expect(rpc).not.toHaveBeenCalled();
    });

  it('never sends a location, because this route does not speak for games', async () => {
    await POST(request('POST', { sessionId: sid, location: 'jumpyland' }));
    const [, args] = rpc.mock.calls.find(([name]) => name === 'socialu_online_presence') ?? [];
    // SRS-214.3: a game comes from UR-630's own publisher. If this route could set one, a student could
    // claim to be playing from /messages.
    expect(args).not.toHaveProperty('p_location');
  });

  it('refuses a signed-out caller and an unverified one', async () => {
    expect((await GET(request('GET', undefined, ''))).status).toBe(401);
    getUser.mockResolvedValue({ data: { user: { id: 'x' } } });
    expect((await GET(request('GET'))).status).toBe(403);
  });

  it('refuses a revoked session before recording anything', async () => {
    rpc.mockResolvedValue({ data: false });
    expect((await POST(request('POST', { sessionId: sid }))).status).toBe(401);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it.each(['PGRST202', 'XX000', '42501', '22023'])('reports the database error %s honestly', async (code) => {
    rpc.mockImplementation(async (name: string) => (name === 'socialu_session_guard' ? { data: true } : { error: { code } }));
    const expected = code === '42501' ? 403 : code === '22023' ? 400 : 503;
    expect((await GET(request('GET'))).status).toBe(expected);
  });

  it.each([
    { visible: true, friends: [null] },
    { visible: true, serverTime: 'not a time', friends: [] },
    { visible: true, serverTime: new Date().toISOString(), friends: [{ username: 'a', name: 'A', status: 'offline', expiresAt: later() }] },
    { visible: true, serverTime: new Date().toISOString(), friends: [{ username: 'a', name: 'A', status: 'playing', expiresAt: later() }] },
    { visible: true, serverTime: new Date().toISOString(), friends: [{ username: 'a', name: 'A', status: 'playing', location: 'toString', expiresAt: later() }] },
  ])('refuses the malformed snapshot %j rather than showing a made-up status', async (data) => {
    rpc.mockImplementation(async (name: string) => ({ data: name === 'socialu_session_guard' ? true : data }));
    expect((await GET(request('GET'))).status).toBe(503);
  });
});
