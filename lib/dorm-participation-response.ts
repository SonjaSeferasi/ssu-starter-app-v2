import { gameParticipation } from './game-participation-server';
/** Reward only a successfully authorized and decoded entry, never lookup/denial. */
export async function dormParticipationResponse(request: Request, accountId: string, body: unknown) {
  const headers: Record<string, string> = { 'Cache-Control': 'no-store' };
  const zone = request.headers.get('x-socialu-participation-zone');
  if (zone && zone.length <= 100) {
    try { await gameParticipation(accountId, 'dormspace', zone); headers['X-SocialU-Participation-Recorded'] = '1'; }
    catch { console.warn('DormSpace participation could not be recorded.'); }
  }
  return Response.json(body, { headers });
}
