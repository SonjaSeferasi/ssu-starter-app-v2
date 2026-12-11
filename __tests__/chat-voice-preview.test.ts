import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  PHOTO_PREVIEW, VOICE_PREVIEW, conversationPreview, notificationPreview, previewBody,
} from '../lib/chat-preview';

// SRS-215.12 (#1559): describe a voice message in the Messages list and in notifications, without
// revealing its contents. The wording is pure and runs here; where it is chosen from is in the database,
// covered against a real one in __tests__/database/voice-preview.test.ts.

describe('what a voice message is called', () => {
  it('is named, in both surfaces', () => {
    expect(previewBody('voice', null)).toBe(VOICE_PREVIEW);
    expect(notificationPreview('voice', null)).toBe(VOICE_PREVIEW);
    expect(VOICE_PREVIEW).toBe('Voice message');
  });

  it('is not quoted, because there is nothing to quote', () => {
    // Quotation marks around "Voice message" would read as though that is what somebody said. A photo is
    // named for the same reason.
    expect(notificationPreview('voice', null)).not.toContain('“');
    expect(notificationPreview('voice', null)).toBe(notificationPreview('photo', null).replace(PHOTO_PREVIEW, VOICE_PREVIEW));
  });

  it('reveals nothing, whatever it is handed', () => {
    // The clause's second half. A recording is the one message whose contents cannot be taken in by
    // accident, so no text reaching this function may escape into a preview -- including text that could
    // only be there by mistake, since the schema forbids a voice message from carrying any.
    const secrets = ['my card number is 4111 1111 1111 1111', 'meet me at six', '😀', 'x'.repeat(500)];
    for (const secret of secrets) {
      expect(previewBody('voice', secret), secret.slice(0, 20)).toBe(VOICE_PREVIEW);
      expect(notificationPreview('voice', secret), secret.slice(0, 20)).toBe(VOICE_PREVIEW);
    }
  });

  it('is marked as the student own in the Messages list, like any other message', () => {
    expect(conversationPreview({ kind: 'voice', text: null, sender_id: 'me' }, 'me')).toBe('You: Voice message');
    expect(conversationPreview({ kind: 'voice', text: null, sender_id: 'them' }, 'me')).toBe('Voice message');
  });

  it('leaves every other kind exactly as it was', () => {
    expect(previewBody('text', 'hello')).toBe('hello');
    expect(previewBody('emoji', '🙂')).toBe('🙂');
    expect(previewBody('photo', null)).toBe(PHOTO_PREVIEW);
    expect(previewBody(undefined, 'from before kinds existed')).toBe('from before kinds existed');
    expect(notificationPreview('text', 'hello')).toBe('“hello”');
    expect(notificationPreview('emoji', '🙂')).toBe('🙂');
    expect(notificationPreview('photo', null)).toBe(PHOTO_PREVIEW);
  });

  it('still clips a long text message', () => {
    const long = 'a'.repeat(200);
    expect(notificationPreview('text', long).length).toBeLessThan(long.length);
  });
});

// --- read out of the migration ------------------------------------------------------------------------

const source = (path: string) => readFileSync(`${process.cwd()}/${path}`, 'utf8').replace(/\r\n/g, '\n');
const migration = source('supabase/migrations/20261210140000_chat_voice_in_previews.sql');
const statements = migration.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n');

describe('the migration, as written', () => {
  it('adds voice to both surfaces', () => {
    expect(statements).toContain("after  CONSTANT TEXT := 'msg.kind IN (''text'', ''emoji'', ''photo'', ''voice'')'");
    expect(statements).toContain("after  CONSTANT TEXT := 'um.kind IN (''text'', ''emoji'', ''photo'', ''voice'')'");
  });

  it('patches both functions rather than restating either', () => {
    expect(statements.match(/pg_get_functiondef/g) ?? []).toHaveLength(2);
    expect(statements).not.toMatch(/CREATE OR REPLACE FUNCTION public\.socialu_conversation_list/);
    expect(statements).not.toMatch(/CREATE OR REPLACE FUNCTION public\.socialu_message_notifications/);
  });

  it('stops loudly on either function if its phrase has changed', () => {
    expect(statements).toMatch(/RAISE EXCEPTION 'SRS-215\.12: socialu_conversation_list no longer picks/);
    expect(statements).toMatch(/RAISE EXCEPTION 'SRS-215\.12: socialu_message_notifications no longer filters/);
  });

  it('is a no-op once applied, on both', () => {
    expect(statements.match(/IF position\(after IN d\) > 0 THEN/g) ?? []).toHaveLength(2);
  });

  it('says nothing about what the recording contains', () => {
    // There is no transcription in this project and this card must not be where one appears.
    expect(migration.toLowerCase()).not.toMatch(/transcri(be|pt|ption)[^.]*\bshall\b/);
    expect(statements, 'the database returns a kind; the wording lives in lib/chat-preview.ts')
      .not.toContain('Voice message');
  });
});
