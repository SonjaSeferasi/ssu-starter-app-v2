// SRS-214.1 (#1495): the Online half of presence, for every page that is not a supported game.
//
// Deliberately a route of its own beside app/api/game-room/presence. That one is UR-630's (SS) and speaks
// for the four games; this one speaks for ordinary pages and never writes her tables. The two answers are
// merged by socialu_online_presence on the server, so Chat makes one call and the browser decides nothing.
import { AccountError, accountClient, accountResponse, jsonBody, verifiedUser } from '../../../../lib/socialu-account';
import { validOnlineSnapshot } from '../../../../lib/online-presence';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function perform(request: Request, action: string, args: Record<string, unknown> = {}) {
  const user = await verifiedUser(request);
  const { data, error } = await accountClient().rpc('socialu_online_presence', { p_auth_id: user.id, p_action: action, ...args });
  if (error) {
    throw new AccountError(
      error.code === 'PGRST202' ? 'Online status needs its database update. Please try again after the update.' : 'Presence could not be loaded or saved. Please try again.',
      error.code === '42501' ? 403 : error.code === '22023' ? 400 : 503);
  }
  // A malformed snapshot must not reach the page; nothing is invented to paper over it.
  if (typeof data?.visible !== 'boolean' || (action === 'read' && !validOnlineSnapshot(data))) {
    throw new AccountError('Presence is temporarily unavailable.', 503);
  }
  return Response.json(data, { headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(request: Request) {
  try { return await perform(request, 'read'); } catch (error) { return accountResponse(error); }
}

// The session id is the browser's, but it identifies a tab, never a student: whose presence this is comes
// from the bearer token alone, so no caller can heartbeat on somebody else's behalf.
async function session(request: Request, action: 'heartbeat' | 'leave') {
  try {
    const body = await jsonBody(request);
    if (typeof body.sessionId !== 'string' || !UUID.test(body.sessionId)) {
      throw new AccountError('Invalid presence session.', 400);
    }
    return await perform(request, action, { p_session: body.sessionId });
  } catch (error) { return accountResponse(error); }
}

export const POST = (request: Request) => session(request, 'heartbeat');
export const DELETE = (request: Request) => session(request, 'leave');
