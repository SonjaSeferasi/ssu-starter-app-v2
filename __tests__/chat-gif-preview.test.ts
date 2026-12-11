import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  GIF_PREVIEW, PHOTO_PREVIEW, VOICE_PREVIEW,
  conversationPreview, isGifKind, notificationPreview, previewBody,
} from '../lib/chat-preview';

// SRS-212.9 (#1639): a GIF is a message, so the Messages list and the bell have to describe one. The wording is
// pure and runs here; which message gets described is in the database, covered against a real one in
// __tests__/database/gif-preview.test.ts.

describe('what a GIF is called', () => {
  it('is named, in both surfaces, for both kinds', () => {
    for (const kind of ['gif_upload', 'gif_library'] as const) {
      expect(previewBody(kind, null), kind).toBe(GIF_PREVIEW);
      expect(notificationPreview(kind, null), kind).toBe(GIF_PREVIEW);
    }
    expect(GIF_PREVIEW).toBe('GIF');
  });

  it('reads the same whichever kind it is', () => {
    // Where a GIF came from -- the library, or the student's own device -- is how it got here, not
    // something the recipient chose or can see. A card that named only one kind would fail here.
    expect(previewBody('gif_upload', null)).toBe(previewBody('gif_library', null));
    expect(notificationPreview('gif_upload', null)).toBe(notificationPreview('gif_library', null));
  });

  it('is not quoted, because there is nothing to quote', () => {
    // Quotation marks around GIF would read as though the student had typed the word. A photo and a voice
    // message are named for the same reason.
    for (const kind of ['gif_upload', 'gif_library'] as const) {
      expect(notificationPreview(kind, null), kind).not.toContain('“');
    }
    expect(notificationPreview('gif_upload', null))
      .toBe(notificationPreview('photo', null).replace(PHOTO_PREVIEW, GIF_PREVIEW));
  });

  it('shows no text, whatever it is handed', () => {
    // The messages CHECK requires text_content IS NULL for both GIF kinds, so text reaching here could
    // only be a mistake -- and a mistake must not become a preview.
    const stray = ['meet me at six', '😀', 'x'.repeat(500), ''];
    for (const kind of ['gif_upload', 'gif_library'] as const) {
      for (const text of stray) {
        expect(previewBody(kind, text), `${kind}/${text.slice(0, 12)}`).toBe(GIF_PREVIEW);
        expect(notificationPreview(kind, text), `${kind}/${text.slice(0, 12)}`).toBe(GIF_PREVIEW);
      }
    }
  });

  it('is marked as the student own in the Messages list, like any other message', () => {
    expect(conversationPreview({ kind: 'gif_upload', text: null, sender_id: 'me' }, 'me')).toBe('You: GIF');
    expect(conversationPreview({ kind: 'gif_library', text: null, sender_id: 'me' }, 'me')).toBe('You: GIF');
    expect(conversationPreview({ kind: 'gif_upload', text: null, sender_id: 'them' }, 'me')).toBe('GIF');
  });

  it('knows which kinds are GIFs and which are not', () => {
    expect(isGifKind('gif_upload')).toBe(true);
    expect(isGifKind('gif_library')).toBe(true);
    for (const kind of ['text', 'emoji', 'photo', 'voice', undefined] as const) {
      expect(isGifKind(kind), String(kind)).toBe(false);
    }
  });

  it('leaves every other kind exactly as it was', () => {
    expect(previewBody('text', 'hello')).toBe('hello');
    expect(previewBody('emoji', '🙂')).toBe('🙂');
    expect(previewBody('photo', null)).toBe(PHOTO_PREVIEW);
    expect(previewBody('voice', null)).toBe(VOICE_PREVIEW);
    expect(previewBody(undefined, 'from before kinds existed')).toBe('from before kinds existed');
    expect(notificationPreview('text', 'hello')).toBe('“hello”');
    expect(notificationPreview('emoji', '🙂')).toBe('🙂');
    expect(notificationPreview('photo', null)).toBe(PHOTO_PREVIEW);
    expect(notificationPreview('voice', null)).toBe(VOICE_PREVIEW);
  });

  it('still clips a long text message', () => {
    const long = 'a'.repeat(200);
    expect(notificationPreview('text', long).length).toBeLessThan(long.length);
  });

  it('gives each of the four named kinds its own word', () => {
    // Three labels that must stay distinct: a list showing "Photo" for a GIF would be worse than showing
    // nothing, because it would be wrong rather than missing.
    const words = new Set([PHOTO_PREVIEW, VOICE_PREVIEW, GIF_PREVIEW]);
    expect(words.size).toBe(3);
  });
});

// --- read out of the migration ------------------------------------------------------------------------

const source = (path: string) => readFileSync(`${process.cwd()}/${path}`, 'utf8').replace(/\r\n/g, '\n');
const migration = source('supabase/migrations/20261211160000_chat_gif_in_list_and_notifications.sql');
const statements = migration.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n');

describe('the migration, as written', () => {
  it('adds both GIF kinds to both surfaces', () => {
    expect(statements).toContain(
      "after  CONSTANT TEXT := 'msg.kind IN (''text'', ''emoji'', ''photo'', ''voice'', ''gif_upload'', ''gif_library'')'");
    expect(statements).toContain(
      "after  CONSTANT TEXT := 'um.kind IN (''text'', ''emoji'', ''photo'', ''voice'', ''gif_upload'', ''gif_library'')'");
  });

  it('extends each filter rather than replacing it', () => {
    // The failure this guards against is a patch that drops a kind while adding one: the four that already
    // worked must still be in both after-phrases.
    for (const after of statements.split('\n').filter((l) => l.includes('after  CONSTANT TEXT'))) {
      for (const kind of ['text', 'emoji', 'photo', 'voice', 'gif_upload', 'gif_library']) {
        expect(after, `${kind} in ${after.trim().slice(0, 24)}`).toContain(`''${kind}''`);
      }
    }
  });

  it('matches the phrase that is actually in each body today', () => {
    // Each before-phrase is what SRS-215.12 left behind. If it does not match, the migration raises rather
    // than silently doing nothing -- but only if the phrase here is right.
    expect(statements).toContain("before CONSTANT TEXT := 'msg.kind IN (''text'', ''emoji'', ''photo'', ''voice'')'");
    expect(statements).toContain("before CONSTANT TEXT := 'um.kind IN (''text'', ''emoji'', ''photo'', ''voice'')'");
  });

  it('leaves message requests out, as both filters always have', () => {
    expect(statements).not.toContain("''request''");
  });

  it('patches both functions rather than restating either', () => {
    expect(statements.match(/pg_get_functiondef/g) ?? []).toHaveLength(2);
    expect(statements).not.toMatch(/CREATE OR REPLACE FUNCTION public\.socialu_conversation_list/);
    expect(statements).not.toMatch(/CREATE OR REPLACE FUNCTION public\.socialu_message_notifications/);
  });

  it('does not touch the history function, which already has both kinds', () => {
    expect(statements).not.toContain('socialu_conversation_messages');
  });

  it('stops loudly on either function if its phrase has changed', () => {
    expect(statements).toMatch(/RAISE EXCEPTION 'SRS-212\.9: socialu_conversation_list no longer picks/);
    expect(statements).toMatch(/RAISE EXCEPTION 'SRS-212\.9: socialu_message_notifications no longer filters/);
  });

  it('is a no-op once applied, on both', () => {
    expect(statements.match(/IF position\(after IN d\) > 0 THEN/g) ?? []).toHaveLength(2);
  });

  it('runs both patches in one transaction, and reloads the API schema', () => {
    // Half a fix is worse than none: a list that previews GIFs while the bell stays silent would look
    // fixed. And PostgREST caches function signatures, so without the reload the API keeps the old ones.
    expect(statements).toMatch(/^BEGIN;$/m);
    expect(statements).toMatch(/^COMMIT;$/m);
    expect(statements.indexOf('BEGIN;')).toBeLessThan(statements.indexOf('$patch$'));
    expect(statements).toMatch(/NOTIFY pgrst, 'reload schema'/);
  });

  it('chooses no wording: the database returns a kind', () => {
    // The word belongs to lib/chat-preview.ts. A SQL string literal 'GIF' here would mean the database had
    // started deciding what the student reads.
    expect(statements).not.toMatch(/'GIF'/);
  });
});
