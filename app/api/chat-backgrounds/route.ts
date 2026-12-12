import { AccountError, accountClient, accountResponse, jsonBody, verifiedUser } from '../../../lib/socialu-account';
import { chatOperation } from '../../../lib/chat-access';
import { CHAT_BACKGROUNDS } from '../../../lib/chat-backgrounds';
import { resolveMediaUrl } from '../../../lib/media';
export const dynamic = 'force-dynamic';

// SRS-216.5 (#1660, task #1678): the student's own backgrounds, read and written for the account rather
// than for the browser they were chosen in.
//
// GET returns everything this student has chosen, in one read. PUT sets one -- for a conversation, or for
// all of them with conversationId left out -- and a null background removes the choice, which is how a
// student goes back to following their screen.
//
// The ids accepted here are the ones the picker renders from, minus 'follow', which is the absence of a
// choice rather than a value: storing it would mean two ways to say the same thing.
const STORABLE = CHAT_BACKGROUNDS
  .map((background) => background.id)
  .filter((id) => id !== 'follow');

const headers = { 'Cache-Control': 'no-store' };

const MEDIA_BUCKET = 'media';

/**
 * The browser is given a signed link, never a storage key.
 *
 * A key is a name inside a private bucket: useless on its own, and permanent. The signature expires, which
 * is the property that matters for a picture that is only a student's own because nobody else was handed a
 * way to fetch it. Signing happens here rather than in the database because the database has no business
 * knowing how objects are served.
 */
type Picked = { background: string; storageKey?: string | null };

async function sign(
  supabase: ReturnType<typeof accountClient>,
  picked: Picked | null | undefined,
): Promise<{ background: string; url?: string } | undefined> {
  if (!picked || typeof picked.background !== 'string') return undefined;
  if (picked.background !== 'upload' || !picked.storageKey) return { background: picked.background };
  const url = await resolveMediaUrl(supabase, picked.storageKey);
  // A link that could not be signed is left out rather than sent empty: the picker then draws the plain
  // panel, which is a background, instead of a broken image.
  return url ? { background: 'upload', url } : { background: 'upload' };
}

async function signAll(result: unknown) {
  const supabase = accountClient();
  const payload = result as { all?: Picked; byConversation?: Record<string, Picked>; removed?: string };
  const byConversation: Record<string, { background: string; url?: string }> = {};
  for (const [id, picked] of Object.entries(payload?.byConversation ?? {})) {
    const signed = await sign(supabase, picked);
    if (signed) byConversation[id] = signed;
  }
  return { all: await sign(supabase, payload?.all), byConversation };
}

export async function GET(request: Request) {
  try {
    const user = await verifiedUser(request);
    const result = await chatOperation('socialu_get_chat_backgrounds', { p_auth_id: user.id });
    return Response.json(await signAll(result), { headers });
  } catch (error) { return accountResponse(error); }
}

export async function PUT(request: Request) {
  try {
    const user = await verifiedUser(request);
    const body = await jsonBody(request);

    // Absent means every conversation that has no choice of its own.
    let conversationId: number | null = null;
    if (body.conversationId !== undefined && body.conversationId !== null) {
      const raw = String(body.conversationId);
      if (!/^[1-9]\d{0,17}$/.test(raw)) throw new AccountError('Choose a conversation.', 400);
      conversationId = Number(raw);
    }

    // Null is "stop choosing"; anything else has to be one of the backgrounds the app actually offers.
    let background: string | null = null;
    if (body.background !== undefined && body.background !== null) {
      if (typeof body.background !== 'string' || !STORABLE.includes(body.background as never)) {
        throw new AccountError('Choose a background the app offers.', 400);
      }
      background = body.background;
    }

    // An uploaded background names the picture it is; every other one must not.
    let assetId: number | null = null;
    if (body.assetId !== undefined && body.assetId !== null) {
      const raw = String(body.assetId);
      if (!/^[1-9]\d{0,17}$/.test(raw)) throw new AccountError('Choose a picture.', 400);
      assetId = Number(raw);
    }
    if (background === 'upload' && assetId === null) {
      throw new AccountError('Choose a picture.', 400);
    }

    const result = await chatOperation('socialu_set_chat_background', {
      p_auth_id: user.id,
      p_conversation_id: conversationId,
      p_background: background,
      p_asset_id: assetId,
    }) as { removed?: string | null };

    // The picture this choice displaced is nobody's now: its row is already gone, and an object with no row
    // is one nothing can reach and nothing will ever clean up. Deleting it after the row has committed is
    // the safe order -- the other way round leaves a background that cannot be drawn.
    if (result?.removed) {
      await accountClient().storage.from(MEDIA_BUCKET).remove([result.removed]).catch(() => {});
    }

    return Response.json(await signAll(result), { headers });
  } catch (error) { return accountResponse(error); }
}
