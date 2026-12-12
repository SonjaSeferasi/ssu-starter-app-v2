import { beforeEach, expect, it, vi } from 'vitest';
import { GET } from '../../app/api/points/history/route';
import { AccountError } from '../../lib/socialu-account';
const mock=vi.hoisted(()=>({user:vi.fn(),rpc:vi.fn()}));
vi.mock('../../lib/socialu-account',async original=>({...await original<typeof import('../../lib/socialu-account')>(),verifiedUser:mock.user,accountClient:()=>({rpc:mock.rpc})}));
beforeEach(()=>{vi.resetAllMocks();mock.user.mockResolvedValue({id:'verified-account'});mock.rpc.mockResolvedValue({data:{balance:0,entries:[],nextCursor:null},error:null});});
it('binds history to the verified account, preserves bigint cursors, and prevents caching',async()=>{
 const response=await GET(new Request('http://localhost/api/points/history?account=other&before=9007199254740993'));
 expect(response.status).toBe(200);expect(response.headers.get('Cache-Control')).toBe('no-store');
 expect(mock.rpc).toHaveBeenCalledWith('socialu_points_history',{p_auth_id:'verified-account',p_before:'9007199254740993',p_limit:30});
});
it.each(['0','-1','01','1.2','abc','9223372036854775808'])('rejects invalid cursor %s',async cursor=>{
 expect((await GET(new Request('http://localhost/api/points/history?before='+cursor))).status).toBe(400);expect(mock.rpc).not.toHaveBeenCalled();
});
it('denies signed-out access and fails closed on unavailable or malformed history',async()=>{
 mock.user.mockRejectedValueOnce(new AccountError('Sign in',401));expect((await GET(new Request('http://localhost/api/points/history'))).status).toBe(401);expect(mock.rpc).not.toHaveBeenCalled();
 mock.rpc.mockResolvedValue({data:{balance:999,entries:[{photoUrl:'secret'}],nextCursor:null},error:null});expect((await GET(new Request('http://localhost/api/points/history'))).status).toBe(503);
 mock.rpc.mockResolvedValue({data:null,error:{code:'PGRST202'}});expect((await GET(new Request('http://localhost/api/points/history'))).status).toBe(503);
});
