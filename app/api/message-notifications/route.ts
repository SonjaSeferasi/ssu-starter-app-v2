import { accountClient, accountResponse, verifiedUser } from '../../../lib/socialu-account';
import { chatOperation } from '../../../lib/chat-access';
import type { PreviewKind } from '../../../lib/chat-preview';
import { resolveMediaUrl } from '../../../lib/media';
export const dynamic = 'force-dynamic';

type RawMessageNotification = {
  conversation_id: string;
  kind: 'private' | 'group';
  name: string | null;
  sender: { username: string; name: string; photo_key: string | null };
  // #1217 (SRS-212.9): a photo message has no text_content; message_kind tells the page what to show.
  // SRS-215.12 (#1559): a voice message has none either, and is named rather than quoted. PreviewKind is
  // shared with the component that does the naming so the two cannot drift apart.
  text: string | null;
  message_kind: PreviewKind;
  unread_count: number;
  sent_at: string;
};

// SRS-212.9 (#822, #823): the signed-in student's message notifications for the Messages tab on the Notifications
// page: one per conversation with messages they haven't seen yet, naming the latest sender and the conversation.
// The student always comes from the verified token. Sender photos become signed links, as on the Notifications page.
export async function GET(request: Request) {
  try {
    const user = await verifiedUser(request);
    const raw = await chatOperation('socialu_message_notifications', { p_auth_id: user.id }) as { notifications?: RawMessageNotification[] } | null;
    const notifications = await Promise.all((raw?.notifications ?? []).map(async ({ sender: { photo_key, ...sender }, ...item }) => ({
      ...item, sender: { ...sender, photo_url: await resolveMediaUrl(accountClient(), photo_key) },
    })));
    return Response.json({ notifications }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return accountResponse(error); }
}
