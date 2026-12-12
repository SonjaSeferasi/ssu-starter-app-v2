import { AccountError, accountClient, accountResponse, verifiedUser } from '../../../../lib/socialu-account';
import { chatOperation } from '../../../../lib/chat-access';
import {
  BACKGROUND_UPLOAD_FAILED, backgroundFileError, backgroundStorageKey,
} from '../../../../lib/chat-background-upload';
import { resolveMediaUrl } from '../../../../lib/media';
export const dynamic = 'force-dynamic';

const MEDIA_BUCKET = 'media';

// SRS-216.5 (#1660, task #1678): the student uploads a picture to sit behind a conversation.
//
// The file is judged three times over, and each check is there because the one before it can be lied to:
//   - the picker refuses an unsupported format or an oversized file, but a request can be made without the
//     picker;
//   - this route applies the same rules to what actually arrived, from lib/chat-background-upload.ts, which
//     takes them from the chat photo's own figures rather than restating them;
//   - the database refuses what its chat_background upload policy does not allow, as the asset row is
//     written, through the validate_media trigger every picture in the application passes.
//
// Storage sits between the second and the third, so an upload the database then refuses leaves an object
// behind. It is removed before the error is returned.
//
// This stores the picture and hands back its asset id. It does not choose it: PUT /api/chat-backgrounds
// does that, and keeping them apart means a failed choice cannot lose a picture that uploaded fine.
export async function POST(request: Request) {
  try {
    const user = await verifiedUser(request);

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new AccountError('Choose a picture.', 400);
    }

    const file = form.get('background');
    if (!(file instanceof File)) throw new AccountError('Choose a picture.', 400);

    const wrong = backgroundFileError({ type: file.type, size: file.size });
    if (wrong) throw new AccountError(wrong, 400);

    const bytes = Buffer.from(await file.arrayBuffer());
    // What arrived, not what was claimed: a size header is a claim about a file name as much as a file.
    const actually = backgroundFileError({ type: file.type, size: bytes.byteLength });
    if (actually) throw new AccountError(actually, 400);

    const unique = crypto.randomUUID();
    const storageKey = backgroundStorageKey(user.id, unique, file.type);
    const storage = accountClient().storage.from(MEDIA_BUCKET);

    const { error: uploadError } = await storage.upload(storageKey, bytes, {
      contentType: file.type, upsert: false,
    });
    if (uploadError) throw new AccountError(BACKGROUND_UPLOAD_FAILED, 502);

    let assetId: number;
    try {
      assetId = await chatOperation('socialu_add_chat_background_upload', {
        p_auth_id: user.id,
        p_storage_key: storageKey,
        p_mime_type: file.type,
        p_byte_count: String(bytes.byteLength),
      }) as number;
    } catch (error) {
      // The object is already in the bucket and no row points at it. Leaving it there would fill the
      // bucket with pictures nothing can reach.
      await storage.remove([storageKey]).catch(() => {});
      throw error;
    }

    const url = await resolveMediaUrl(accountClient(), storageKey);
    return Response.json({ assetId: String(assetId), url }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return accountResponse(error); }
}
