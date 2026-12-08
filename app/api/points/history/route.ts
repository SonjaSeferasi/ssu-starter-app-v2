import { AccountError, accountClient, accountResponse, verifiedUser } from '../../../../lib/socialu-account';
import { historyCursor, readHistoryPage } from '../../../../lib/points-history';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  try {
    const user = await verifiedUser(request);
    const params = new URL(request.url).searchParams;
    const before = params.get('before');
    if (!historyCursor(before)) throw new AccountError('Choose a valid history page.', 400);
    const { data, error } = await accountClient().rpc('socialu_points_history', { p_auth_id: user.id, p_before: before, p_limit: 30 });
    if (error?.code === '42501') throw new AccountError('A verified, active university account is required.', 403);
    const page = readHistoryPage(data);
    if (error || !page) throw new AccountError('Your points history could not be loaded. Please try again.', 503);
    return Response.json(page, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return accountResponse(error); }
}
