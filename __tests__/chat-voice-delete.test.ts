import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { VOICE_DELETED, VOICE_DELETE_CONFIRM, canDeleteVoice } from '../lib/chat-voice';
import { canDeletePhoto, markMediaDeleted } from '../lib/chat-photo-links';

// SRS-215.18 (#1565): delete a voice message you sent, on the same terms as a photo. The rules that are
// pure run here; the database half is in __tests__/database/voice-delete.test.ts.

// Annotated rather than inferred: markMediaDeleted ADDS `deleted`, so a literal without it gives a T that
// has no such property and the assertions below do not typecheck.
type VoiceMessage = { id: string; kind: string; sender_id: string; voice_url: string | null; deleted?: boolean };
const mine: VoiceMessage = { id: '1', kind: 'voice', sender_id: 'me', voice_url: 'https://signed/a.webm' };

describe('who may delete a recording', () => {
  it('the sender, and nobody else', () => {
    expect(canDeleteVoice(mine, 'me')).toBe(true);
    expect(canDeleteVoice(mine, 'them')).toBe(false);
    expect(canDeleteVoice({ ...mine, sender_id: 'them' }, 'me')).toBe(false);
  });

  it('not a recording that has already gone', () => {
    expect(canDeleteVoice({ ...mine, deleted: true }, 'me')).toBe(false);
  });

  it('not anything that is not a recording', () => {
    // The two functions are each narrow on purpose: the photo endpoint must not accept a recording and the
    // voice endpoint must not accept a photo, so a mistyped URL cannot delete the wrong thing.
    for (const kind of ['photo', 'text', 'emoji', 'gif_upload', 'gif_library']) {
      expect(canDeleteVoice({ ...mine, kind }, 'me'), kind).toBe(false);
    }
    expect(canDeletePhoto({ ...mine, kind: 'voice' }, 'me')).toBe(false);
  });

  it('nobody, when there is no signed-in student or no message', () => {
    expect(canDeleteVoice(mine, null)).toBe(false);
    expect(canDeleteVoice(null, 'me')).toBe(false);
    expect(canDeleteVoice(undefined, 'me')).toBe(false);
  });

  it('is the same rule the photo path uses, with the kind swapped', () => {
    // If one of them ever gains a condition the other lacks, this fails and says so.
    const photo = { id: '1', kind: 'photo', sender_id: 'me' };
    const voice = { id: '1', kind: 'voice', sender_id: 'me' };
    for (const [who, deleted] of [['me', false], ['me', true], ['them', false], [null, false]] as const) {
      expect(canDeleteVoice({ ...voice, deleted }, who), `${who}/${deleted}`)
        .toBe(canDeletePhoto({ ...photo, deleted }, who));
    }
  });
});

describe('what is left behind', () => {
  it('drops the link so the recording cannot be played after it is deleted', () => {
    // The signed link keeps working for up to an hour (SRS-215.4), so dropping it here is the thing that
    // makes the deletion immediate rather than eventual.
    const after = markMediaDeleted([mine], '1');
    expect(after[0].deleted).toBe(true);
    expect(after[0].voice_url).toBeNull();
  });

  it('drops a photo link just as it did before the rename', () => {
    const after = markMediaDeleted([{ id: '1', photo_url: 'https://signed/a.jpg' }], '1');
    expect(after[0]).toEqual({ id: '1', deleted: true, photo_url: null, voice_url: null });
  });

  it('leaves every other message alone', () => {
    const messages = [mine, { id: '2', kind: 'voice', sender_id: 'me', voice_url: 'https://signed/b.webm' }];
    const after = markMediaDeleted(messages, '1');
    expect(after[1]).toEqual(messages[1]);
    expect(markMediaDeleted(messages, '999')).toEqual(messages);
  });

  it('says what happened, and warns that it cannot be undone', () => {
    expect(VOICE_DELETED).toBe('Voice message deleted');
    expect(VOICE_DELETE_CONFIRM).toMatch(/cannot be undone/i);
    expect(VOICE_DELETE_CONFIRM).toMatch(/everyone/i);
  });
});

// --- read out of the source ----------------------------------------------------------------------------

const source = (path: string) => readFileSync(`${process.cwd()}/${path}`, 'utf8').replace(/\r\n/g, '\n');

// Comments explain the design and often name the thing being contrasted against -- the photo route, or the
// confirm() this code deliberately does not use. Assertions about what the code DOES must not read them.
const codeOnly = (text: string) => text
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, ' ')
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .replace(/^[ \t]*\/\/.*$/gm, ' ')
  .replace(/([^:])\/\/.*$/gm, '$1');
const page = source('app/messages/[conversationId]/page.tsx');
const route = source('app/api/conversations/[id]/voice/[messageId]/route.ts');
const access = source('lib/chat-access.ts');

describe('the page, as written', () => {
  it('shows the tombstone instead of a player once it is deleted', () => {
    // A player left behind would fail the moment it was pressed: the object is gone from the bucket.
    expect(page).toMatch(/message\.kind === 'voice'\s*\?\s*message\.deleted/);
    expect(page).toContain('{VOICE_DELETED}');
  });

  it('stops playback when the recording being played is the one deleted', () => {
    // Twice: once for this student's own delete, once for the broadcast of somebody else's.
    expect(page.match(/setPlayingVoice\(\(current\) => \(current === (messageId|event\.id) \? null : current\)\)/g) ?? [])
      .toHaveLength(2);
  });

  it('asks before deleting, rather than relying on window.confirm', () => {
    expect(page).toContain('{VOICE_DELETE_CONFIRM}');
    expect(page).toMatch(/role="alertdialog"[^>]*aria-label="Confirm deleting this voice message"/);
    expect(codeOnly(page), 'a browser can suppress confirm() silently, which reads as a broken button')
      .not.toMatch(/window\.confirm|[^.\w]confirm\(/);
  });

  it('shows the control only on recordings this student may delete', () => {
    expect(page).toMatch(/!readOnly && canDeleteVoice\(message, myStudentId\)/);
  });

  it('builds the confirm from spans, because the bubble it sits in is a paragraph', () => {
    // Caught in the browser, not by a test: the first version used a <div> holding a <p> and a <div>,
    // all inside the message bubble, which is a <p>. A paragraph may contain neither, so React reported
    // a hydration error and the browser silently restructured the DOM to escape the paragraph -- which
    // moves the dialog out of the bubble it belongs to. The CSS gives these spans the same layout.
    const start = page.indexOf('aria-label="Confirm deleting this voice message"');
    expect(start, 'the confirm must exist').toBeGreaterThan(-1);
    const confirm = page.slice(page.lastIndexOf('<', start), page.indexOf('</>', start));
    expect(confirm).not.toMatch(/<(div|p)[\s>]/);
    expect(confirm).toMatch(/<span className=\{styles\.voiceConfirm\}/);
    expect(confirm).toMatch(/<span className=\{styles\.voiceConfirmText\}/);
    expect(confirm).toMatch(/<span className=\{styles\.voiceConfirmActions\}/);
  });
});

describe('the route and the error wording, as written', () => {
  it('marks the row before removing the object, never the other way round', () => {
    // The reverse order can leave a message pointing at a recording that is already gone, which is the one
    // state the conversation cannot render. An orphaned object costs storage and nothing else.
    expect(route.indexOf("chatOperation('socialu_delete_voice'")).toBeLessThan(route.indexOf('.remove(keys)'));
  });

  it('does not tell the student when only the stored object failed to go', () => {
    expect(route).toMatch(/console\.error\('Voice message deleted but its stored object remains'/);
  });

  it('refuses a message that is not in the conversation named in the path', () => {
    expect(route).toMatch(/String\(result\.conversation_id\) !== conversationId/);
  });

  it('answers a second delete with success rather than an error', () => {
    expect(route).toContain('already_deleted: Boolean(result?.already_deleted)');
  });

  it('talks about a recording, not a photo', () => {
    // SCD01 and SCD02 are mapped to photo wording; a student deleting a voice message should not be told
    // about a photo, so this path has codes of its own.
    expect(access).toMatch(/SCD03'\) throw new AccountError\('You can only delete voice messages you sent\.', 403\)/);
    expect(access).toMatch(/SCD04'\) throw new AccountError\('That voice message is no longer available\.', 404\)/);
    expect(codeOnly(route), 'the comment may contrast with the photo route; the code must not mention it')
      .not.toMatch(/\bphoto\b/i);
  });
});
