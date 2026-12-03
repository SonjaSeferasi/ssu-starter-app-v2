import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {accessToken} from '../lib/account/session';
import {COMPLETION_SAVE_LIMIT_MS,saveAccountResult} from '../lib/world-explorer/progress-client';
vi.mock('../lib/account/session',()=>({accessToken:vi.fn()}));
const owner='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002';
const token=(id=owner)=>'x.'+btoa(JSON.stringify({sub:id}))+'.x';
const result={completed:true,coins:4,stars:2,elapsedMs:5000};
const response=()=>new Response(JSON.stringify({progress:{version:1,accountId:owner,countries:{JPN:{completed:true,bestCoins:4,starsEarned:2,attempts:1}}}}));
beforeEach(()=>{vi.mocked(accessToken).mockReset().mockResolvedValue(token());});
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});
describe('World Explorer retained completion recovery',()=>{
 it('retries the same run ID and result after an ambiguous connection failure',async()=>{
  const fetcher=vi.fn().mockRejectedValueOnce(Error('response lost')).mockResolvedValueOnce(response());vi.stubGlobal('fetch',fetcher);
  expect(await saveAccountResult('JPN',result,'same-run',owner)).toMatchObject({storage:'device',requiresRetry:true});
  expect(await saveAccountResult('JPN',result,'same-run',owner)).toEqual({storage:'account'});
  expect(fetcher.mock.calls[0][1].body).toBe(fetcher.mock.calls[1][1].body);
 });
 it('does not treat HTTP 200 with an unrelated passport as completion confirmation',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify({progress:{version:1,accountId:owner,countries:{}}}))));
  expect(await saveAccountResult('JPN',result,'run',owner)).toMatchObject({requiresRetry:true});
 });
 it('bounds a stalled token refresh and never submits the expired result later',async()=>{
  vi.useFakeTimers();let resolve!:(value:string)=>void;
  vi.mocked(accessToken).mockReturnValue(new Promise(r=>{resolve=r;}));const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);
  const pending=saveAccountResult('JPN',result,'run',owner);await vi.advanceTimersByTimeAsync(COMPLETION_SAVE_LIMIT_MS);
  expect(await pending).toMatchObject({requiresRetry:true});resolve(token());await Promise.resolve();await Promise.resolve();expect(fetcher).not.toHaveBeenCalled();
 });
 it('bounds a network request even when its adapter ignores abort',async()=>{
  vi.useFakeTimers();vi.stubGlobal('fetch',vi.fn().mockReturnValue(new Promise(()=>{})));
  const pending=saveAccountResult('JPN',result,'run',owner);await vi.advanceTimersByTimeAsync(COMPLETION_SAVE_LIMIT_MS);
  expect(await pending).toMatchObject({requiresRetry:true});
 });
 it('does not submit the retained result to a different signed-in account',async()=>{
  vi.mocked(accessToken).mockResolvedValue(token(other));const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);
  expect(await saveAccountResult('JPN',result,'run',owner)).toMatchObject({requiresRetry:true});expect(fetcher).not.toHaveBeenCalled();
 });
 it('cancels on account switch or unmount before a pending token refresh completes',async()=>{
  let resolve!:(value:string)=>void;vi.mocked(accessToken).mockReturnValue(new Promise(r=>{resolve=r;}));const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);
  const abort=new AbortController(),pending=saveAccountResult('JPN',result,'run',owner,abort.signal);abort.abort();expect(await pending).toMatchObject({requiresRetry:true});resolve(token());await Promise.resolve();expect(fetcher).not.toHaveBeenCalled();
 });
 it('allows guest device saving but keeps a signed-out account result unresolved',async()=>{
  vi.mocked(accessToken).mockResolvedValue(null);vi.stubGlobal('fetch',vi.fn());
  expect(await saveAccountResult('JPN',result,'guest')).not.toHaveProperty('requiresRetry');
  expect(await saveAccountResult('JPN',result,'account',owner)).toMatchObject({requiresRetry:true});
 });
});
