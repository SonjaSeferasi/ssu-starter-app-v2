import {afterEach,beforeEach,expect,it,vi} from 'vitest';
const {rpc,stage,sign,create}=vi.hoisted(()=>({rpc:vi.fn(),stage:vi.fn(),sign:vi.fn(),create:vi.fn()}));
vi.mock('@supabase/supabase-js',()=>({createClient:create}));
vi.mock('../lib/socialu-account',async original=>({...await original<object>(),accountClient:()=>({rpc:stage,storage:{from:()=>({createSignedUrl:sign})}})}));
import {avatarPhotoRpc,signedAvatarPhoto} from '../lib/avatar-photo-server';
const request = new Request('http://localhost/game-room',{headers:{Authorization:'Bearer user-session'}});
beforeEach(()=>{vi.resetAllMocks();vi.stubEnv('SUPABASE_URL','https://example.test');vi.stubEnv('SUPABASE_ANON_KEY','public-key');create.mockReturnValue({rpc});stage.mockResolvedValue({data:'ticket'});});
afterEach(()=>vi.unstubAllEnvs());
it('reads with the user session and no client-supplied owner',async()=>{rpc.mockResolvedValue({data:{id:'1',key:'own-key'},error:null});expect(await avatarPhotoRpc(request)).toEqual({id:'1',key:'own-key'});expect(rpc).toHaveBeenCalledWith('socialu_avatar_photo_session',{});expect(create.mock.calls[0].slice(0,2)).toEqual(['https://example.test','public-key']);expect(await create.mock.calls[0][2].accessToken()).toBe('user-session');expect(stage).not.toHaveBeenCalled();});
it('reports a missing migration instead of claiming a photo saved',async()=>{rpc.mockResolvedValue({error:{code:'PGRST202'}});await expect(avatarPhotoRpc(request)).rejects.toMatchObject({code:'AVATAR_PHOTO_SETUP_REQUIRED',status:503});});
it('creates short-lived signed URLs without making the bucket public',async()=>{sign.mockResolvedValue({data:{signedUrl:'signed'},error:null});expect(await signedAvatarPhoto('own-key')).toBe('signed');expect(sign).toHaveBeenCalledWith('own-key',3600);});
it('fails clearly when storage cannot issue a URL',async()=>{sign.mockResolvedValue({error:{message:'unavailable'}});await expect(signedAvatarPhoto('own-key')).rejects.toThrow('could not be loaded');});

it('stages trusted upload metadata and commits by ticket through the user session',async()=>{rpc.mockResolvedValue({error:{code:'22023'}});const prepared={p_key:'avatar-face/owner/test.png',p_bytes:500,p_crop:{}};await expect(avatarPhotoRpc(request,prepared,'owner')).rejects.toMatchObject({status:503,code:'AVATAR_PHOTO_TRANSPARENCY_SETUP_REQUIRED'});expect(stage).toHaveBeenCalledWith('socialu_stage_avatar_photo',{...prepared,p_owner_uid:'owner'});expect(rpc).toHaveBeenCalledWith('socialu_avatar_photo_session',{p_save_id:'ticket'});});
