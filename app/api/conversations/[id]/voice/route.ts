import { AccountError, accountClient, accountResponse, verifiedUser } from '../../../../../lib/socialu-account';
import { chatOperation, conversationIdParam } from '../../../../../lib/chat-access';
import {
  VOICE_BYTES_REJECTED, isVoiceBytes, storedVoiceType, peaksFromForm, voiceDurationFromForm, voiceError,
  voiceStorageKey,
} from '../../../../../lib/chat-voice';
import { resolveMediaUrl } from '../../../../../lib/media';
export const dynamic = 'force-dynamic';

// The bucket the rest of the application stores media in (lib/media.ts signs URLs from the same one).
const MEDIA_BUCKET = 'media';

// SRS-215.10 (#1557): a conversation participant sends a recording made in the composer.
// The body is multipart form data with one 'voice' file. The sender always comes from the verified token.
//
// The recording is judged three times over, and each check is there because the one before it can be
// lied to:
//   - the recorder stops itself at the duration limit and refuses an oversized file (SRS-215.2), but a
//     request can be made without the page;
//   - this route applies the same rules to what actually arrived, and then reads the container header,
//     because the reported type is a claim about the file name as much as about the file;
//   - socialu_send_voice refuses a format or size the chat_voice policy does not allow as the row is
//     written. That is the server half of SRS-215.1, and the only one of the three that cannot be skipped.
// Storage comes between the second and third of those, so an upload that the database then refuses leaves
// an object behind; it is removed before the error is returned.
//
// Modelled on app/api/conversations/[id]/gifs/route.ts, the closest precedent: an uploaded file that owns
// a media_assets row. Like a GIF and unlike a photo there is no display copy -- there is nothing to
// re-encode, and a recording is what the student said.
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await verifiedUser(request);
    const conversationId = conversationIdParam((await context.params).id);

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new AccountError('Record a voice message to send.', 400);
    }
    const file = form.get('voice');
    if (!(file instanceof File)) throw new AccountError('Record a voice message to send.', 400);

    // The same rules the recorder applied, from the same module, so the two answers cannot differ.
    const refusal = voiceError({ type: file.type, size: file.size });
    if (refusal) throw new AccountError(refusal, 400);

    const bytes = Buffer.from(await file.arrayBuffer());
    // file.size is what the browser declared; this is what arrived. A request that declares a short
    // recording and sends a long one is refused rather than stored.
    if (bytes.byteLength !== file.size) throw new AccountError(VOICE_BYTES_REJECTED, 400);
    // A file reported as audio/webm can still be anything. The header is the cheapest honest check, and
    // it must match what was declared -- a WebM announced as MP4 would be stored under a type that
    // describes something it is not, and the player SRS-215.13 builds could not read it.
    if (!isVoiceBytes(bytes, file.type)) throw new AccountError(VOICE_BYTES_REJECTED, 400);

    // The codecs parameter describes the bytes, not the format. upload_policies holds 'audio/webm', so a
    // row written as 'audio/webm;codecs=opus' would match no policy and never be playable by type.
    const mimeType = storedVoiceType(file.type);

    const supabase = accountClient();
    const storageKey = voiceStorageKey(user.id, conversationId, crypto.randomUUID(), mimeType);
    const storage = supabase.storage.from(MEDIA_BUCKET);
    // upsert stays off: the random name means this key is new, and refusing to overwrite makes it
    // impossible for one send to replace another student's stored recording even if a key were repeated.
    const { error: uploadError } = await storage.upload(storageKey, bytes, { contentType: mimeType, upsert: false });
    if (uploadError) throw new AccountError('Your voice message could not be stored. Please try again.', 503);

    let message;
    try {
      message = await chatOperation('socialu_send_voice', {
        p_auth_id: user.id, p_conversation_id: conversationId,
        p_storage_key: storageKey, p_mime_type: mimeType, p_byte_count: String(bytes.byteLength),
        // SRS-215.13 (#1560): how long the recorder said it ran, so the message can be labelled before
        // anyone downloads it. A label rather than a limit -- dropped if absent or nonsense, never a
        // reason to refuse a recording that is otherwise fine.
        p_duration_ms: voiceDurationFromForm(form.get('duration')),
        // SRS-215.15: the shape, made on the sender's device while the microphone was open. Rejected
        // wholesale by peaksFromForm if it is not a short list of 0-100 whole numbers, and the database
        // checks again -- a bad picture is dropped, the recording is still sent.
        p_peaks: peaksFromForm(form.get('peaks')),
      });
    } catch (error) {
      // Nothing references this object: the message and the asset row are written in one transaction, so
      // a refusal leaves no row pointing at it. Removing it keeps the bucket from filling with recordings
      // that were never sent. A failed removal is not worth reporting over the error the student needs.
      await storage.remove([storageKey]).catch(() => {});
      throw error;
    }

    // So the sender sees that the message is there without waiting for the history to reload. Returning
    // voice messages to everyone else is SRS-215.11, and playing one is SRS-215.13.
    const url = await resolveMediaUrl(supabase, storageKey);
    return Response.json({ message: { ...message, voice_url: url } }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return accountResponse(error); }
}
