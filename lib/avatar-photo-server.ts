import { AccountError, accountClient } from './socialu-account';
import { createClient } from '@supabase/supabase-js';
export type SavedPhotoFace = { id: string; key: string };
type PreparedPhoto = {p_key: string; p_bytes: number; p_crop: unknown};

export async function avatarPhotoRpc(request: Request, prepared?: PreparedPhoto, ownerId?: string): Promise<SavedPhotoFace | null> {
  const bearer = request.headers.get('Authorization');
  if (!bearer?.startsWith('Bearer ') || !bearer.slice(7).trim()) throw new AccountError('Please sign in.', 401);
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new AccountError('Photo account authentication is unavailable.', 503);
  const client = createClient(url, key, {
    accessToken: async () => bearer.slice(7).trim(),
    global: {fetch: (input, init) => fetch(input, {...init, cache: 'no-store'})},
  });
  let saveId: string | undefined;
  if (prepared) {
    if (!ownerId) throw new AccountError('Please sign in.', 401);
    const stage = await accountClient().rpc('socialu_stage_avatar_photo', {...prepared, p_owner_uid: ownerId});
    if (stage.error?.code === 'PGRST202') throw new AccountError('Photograph saving needs its database update. Your saved face has not changed.',503,'AVATAR_PHOTO_SETUP_REQUIRED');
    if (stage.error || typeof stage.data !== 'string') throw new AccountError('The photograph could not be prepared. Please retry.', 503);
    saveId = stage.data;
  }
  const { data, error } = await client.rpc('socialu_avatar_photo_session', saveId ? {p_save_id: saveId} : {});
  if (error) {
    if (error.code === 'PGRST202') throw new AccountError('Photograph saving needs its database update. Your saved face has not changed.',503,'AVATAR_PHOTO_SETUP_REQUIRED');
    if (error.code === '42501') throw new AccountError('This photograph is not available to your account.',403);
    if (error.code === '22023' && prepared?.p_key.endsWith('.png')) throw new AccountError('Transparent photograph saving needs its database update. Your processed photograph is retained; retry after setup.',503,'AVATAR_PHOTO_TRANSPARENCY_SETUP_REQUIRED');
    if (error.code === '22023') throw new AccountError('The photograph or crop is invalid. Choose another photograph.',400);
    throw new AccountError('The photograph could not be saved. Please retry.',503);
  }
  return data;
}
export async function signedAvatarPhoto(key: string) {
  const { data, error } = await accountClient().storage.from('media').createSignedUrl(key,3600);
  if (error || !data?.signedUrl) throw new AccountError('Your saved photograph could not be loaded. Please retry.',503);
  return data.signedUrl;
}
