import { AccountError, accountResponse, jsonBody, verifiedUser } from '../../../lib/socialu-account';
import { chatOperation } from '../../../lib/chat-access';
import { CHAT_BACKGROUNDS } from '../../../lib/chat-backgrounds';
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

export async function GET(request: Request) {
  try {
    const user = await verifiedUser(request);
    const result = await chatOperation('socialu_get_chat_backgrounds', { p_auth_id: user.id });
    return Response.json(result, { headers });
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

    const result = await chatOperation('socialu_set_chat_background', {
      p_auth_id: user.id,
      p_conversation_id: conversationId,
      p_background: background,
    });
    return Response.json(result, { headers });
  } catch (error) { return accountResponse(error); }
}
