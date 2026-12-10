import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  VOICE_BYTES_REJECTED, VOICE_EMPTY, VOICE_FORMAT_REJECTED, VOICE_MAX_BYTES, VOICE_STORED_TYPES,
  isStoredVoiceType, isVoiceBytes, limitMessage, voiceBytesType, voiceError, voiceExtension,
  voiceStorageKey,
} from '../lib/chat-voice';

// SRS-215.10 (#1557): sending the recording. The judgements are pure and run here for real; where they are
// called from is read out of the route and the composer, because neither can be rendered under vitest's
// node environment.

// The first bytes of each container, then filler. Eight bytes is the minimum voiceBytesType will look at,
// because MP4's marker does not start until offset 4.
const webm = (n = 16) => Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, ...Array(n - 4).fill(0)]);
const ogg = (n = 16) => Uint8Array.from([...'OggS'].map((c) => c.charCodeAt(0)).concat(Array(n - 4).fill(0)));
const mp4 = (n = 16) => Uint8Array.from([0, 0, 0, 0x18, ...[...'ftyp'].map((c) => c.charCodeAt(0)), ...Array(n - 8).fill(0)]);

describe('which recordings may be sent', () => {
  it('accepts exactly the three types SRS-215.1 seeded, and nothing else', () => {
    for (const type of VOICE_STORED_TYPES) expect(isStoredVoiceType(type), type).toBe(true);
    for (const type of ['audio/wav', 'audio/mpeg', 'image/gif', 'video/webm', '', 'audio', 'webm']) {
      expect(isStoredVoiceType(type), type).toBe(false);
    }
  });

  it('accepts a recorded type that still carries its codecs parameter', () => {
    // MediaRecorder reports 'audio/webm;codecs=opus'. Refusing it here would refuse every Chrome recording.
    expect(isStoredVoiceType('audio/webm;codecs=opus')).toBe(true);
    expect(voiceError({ type: 'audio/webm;codecs=opus', size: 1000 })).toBeNull();
  });

  it('names the format before the size when a recording fails both', () => {
    // The format is the more useful thing to fix: a shorter recording in the same wrong format still fails.
    expect(voiceError({ type: 'audio/wav', size: VOICE_MAX_BYTES + 1 })).toBe(VOICE_FORMAT_REJECTED);
    // And an empty one in a format we cannot store is still a format problem. This is the case that tells
    // the two orderings apart: judge the size first and the student is told to record for longer, which
    // would not help, because the format would refuse it again.
    expect(voiceError({ type: 'audio/wav', size: 0 })).toBe(VOICE_FORMAT_REJECTED);
  });

  it('refuses an empty recording rather than letting the database say so', () => {
    expect(voiceError({ type: 'audio/webm', size: 0 })).toBe(VOICE_EMPTY);
    expect(voiceError({ type: 'audio/webm', size: -1 })).toBe(VOICE_EMPTY);
    expect(voiceError({ type: 'audio/webm', size: Number.NaN })).toBe(VOICE_EMPTY);
  });

  it('allows a recording of exactly the policy limit, and refuses one byte more', () => {
    // validate_media refuses on byte_count > max_bytes, so the boundary belongs to the recording.
    expect(voiceError({ type: 'audio/webm', size: VOICE_MAX_BYTES })).toBeNull();
    expect(voiceError({ type: 'audio/webm', size: VOICE_MAX_BYTES + 1 })).toBe(limitMessage('size'));
  });

  it('says nothing about a recording that is not there', () => {
    expect(voiceError(null)).toBeNull();
    expect(voiceError(undefined)).toBeNull();
  });
});

describe('what the bytes actually are', () => {
  it('names each container from its own header', () => {
    expect(voiceBytesType(webm())).toBe('audio/webm');
    expect(voiceBytesType(ogg())).toBe('audio/ogg');
    expect(voiceBytesType(mp4())).toBe('audio/mp4');
  });

  it('names nothing for bytes that are no container we store', () => {
    const gif = Uint8Array.from([...'GIF89a!!'].map((c) => c.charCodeAt(0)));
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const bytes of [gif, png, new Uint8Array(8), null, undefined]) {
      expect(voiceBytesType(bytes)).toBeNull();
    }
  });

  it('refuses a file too short to carry a header rather than reading past its end', () => {
    // MP4's marker sits at offset 4..7, so anything shorter than 8 cannot be judged.
    for (let length = 0; length < 8; length += 1) {
      expect(voiceBytesType(webm(16).slice(0, length)), `${length} bytes`).toBeNull();
    }
  });

  it('accepts bytes that are the container they claim to be', () => {
    expect(isVoiceBytes(webm(), 'audio/webm')).toBe(true);
    expect(isVoiceBytes(webm(), 'audio/webm;codecs=opus')).toBe(true);
    expect(isVoiceBytes(ogg(), 'audio/ogg')).toBe(true);
    expect(isVoiceBytes(mp4(), 'audio/mp4')).toBe(true);
  });

  it('refuses a real container that lied about which one it is', () => {
    // Stored under the wrong type, the row would describe something the object is not, and the player
    // SRS-215.13 builds would be handed a file it cannot read.
    expect(isVoiceBytes(webm(), 'audio/mp4')).toBe(false);
    expect(isVoiceBytes(mp4(), 'audio/webm')).toBe(false);
    expect(isVoiceBytes(ogg(), 'audio/webm')).toBe(false);
  });
});

describe('where a recording is stored', () => {
  it('puts the context, the sender and the conversation in the path', () => {
    const key = voiceStorageKey('owner-1', '7', 'abc', 'audio/webm');
    expect(key).toBe('chat_voice/owner-1/7/abc.webm');
  });

  it('names the object for the container it holds', () => {
    expect(voiceExtension('audio/webm')).toBe('webm');
    expect(voiceExtension('audio/webm;codecs=opus')).toBe('webm');
    expect(voiceExtension('audio/mp4')).toBe('m4a');
    expect(voiceExtension('audio/ogg')).toBe('ogg');
  });

  it('gives every stored type an extension of its own', () => {
    const extensions = VOICE_STORED_TYPES.map((type) => voiceExtension(type));
    expect(new Set(extensions).size, 'two types sharing an extension would be indistinguishable in the bucket')
      .toBe(VOICE_STORED_TYPES.length);
  });

  it('separates two recordings made in the same conversation by the same student', () => {
    const first = voiceStorageKey('owner-1', '7', 'aaa', 'audio/webm');
    const second = voiceStorageKey('owner-1', '7', 'bbb', 'audio/webm');
    // media_assets.storage_key is UNIQUE, so a repeated key would refuse a legitimate send.
    expect(first).not.toBe(second);
  });
});

// --- read out of the files, because neither can be rendered here ---------------------------------------

const source = (path: string) => readFileSync(`${process.cwd()}/${path}`, 'utf8').replace(/\r\n/g, '\n');
const route = source('app/api/conversations/[id]/voice/route.ts');
const composer = source('app/messages/[conversationId]/page.tsx');
const migration = source('supabase/migrations/20261209120000_chat_send_voice.sql');

describe('the route, as written', () => {
  it('judges the recording before it is ever stored', () => {
    const refusal = route.indexOf('voiceError(');
    const upload = route.indexOf('storage.upload(');
    expect(refusal, 'the route must apply the shared rules').toBeGreaterThan(-1);
    expect(upload).toBeGreaterThan(-1);
    expect(refusal, 'a recording the rules refuse must never reach storage').toBeLessThan(upload);
  });

  it('reads the header before it is ever stored', () => {
    expect(route.indexOf('isVoiceBytes(')).toBeLessThan(route.indexOf('storage.upload('));
  });

  it('stores the type without its codecs parameter', () => {
    // upload_policies holds 'audio/webm'; a row written as 'audio/webm;codecs=opus' matches no policy.
    expect(route).toContain('const mimeType = storedVoiceType(file.type);');
    expect(route).toContain('p_mime_type: mimeType');
  });

  it('removes the stored object when the database refuses the message', () => {
    const call = route.indexOf("chatOperation('socialu_send_voice'");
    const remove = route.indexOf('storage.remove(');
    expect(call).toBeGreaterThan(-1);
    expect(remove, 'a refused send must not leave a recording in the bucket').toBeGreaterThan(call);
  });

  it('refuses to overwrite an object that already exists', () => {
    expect(route).toContain('upsert: false');
  });
});

describe('the composer, as written', () => {
  it('arms Send for a recording alone', () => {
    // The whole point of this card: before it, this condition had no voice arm and a kept recording could
    // not be sent at all.
    expect(composer).toContain('disabled={sending || (!text.trim() && !photo && !gif && !voice)}');
  });

  it('sends the recording instead of the typed text, and keeps what was typed', () => {
    const branch = composer.indexOf('if (voice) { await sendVoice(voice); return; }');
    expect(branch, 'send() must have a voice branch').toBeGreaterThan(-1);
    // Returning before the text branch is what leaves the box alone: the schema gives a voice message no
    // text of its own, so anything typed has to survive as the next message.
    expect(branch).toBeLessThan(composer.indexOf("if (!text.trim()) return;"));
  });

  it('keeps the recording when the send fails', () => {
    const body = composer.slice(composer.indexOf('async function sendVoice('));
    const clear = body.indexOf('setVoice(null)');
    const refused = body.indexOf('if (!response.ok) throw new Error(');
    expect(clear, 'the recording is cleared on success').toBeGreaterThan(-1);
    expect(refused).toBeGreaterThan(-1);
    // A recording cannot be made again, so clearing it on a failed send would lose what the student made.
    // Being anywhere before the throw is enough to lose it, which is why this is ordered against the
    // refusal rather than against the catch -- everything in the try block is before the catch.
    expect(clear, 'and only after the server has taken it').toBeGreaterThan(refused);
  });

  it('draws the message it just sent rather than an empty bubble', () => {
    // A voice message carries no text, so without a branch of its own it falls through to the text
    // rendering and draws nothing at all -- in the sender's own conversation, immediately after sending.
    const branch = composer.indexOf("message.kind === 'voice'");
    expect(branch, 'the message list must know the kind this card creates').toBeGreaterThan(-1);
    // Bounded by the next kind rather than by a character count: SRS-215.13 grew this branch into a
    // player, and a fixed-length slice measures how much has been written since, not what it says.
    const voiceBranch = composer.slice(branch, composer.indexOf("message.kind === 'photo'", branch));
    expect(voiceBranch, 'the words a reader sees when the recording has no length to show')
      .toContain('Voice message');
  });

  it('guards against a double press with the same ref every other send uses', () => {
    const body = composer.slice(composer.indexOf('async function sendVoice('), composer.indexOf('async function sendVoice(') + 1200);
    expect(body).toContain('if (sendingRef.current) return;');
  });
});

describe('the migration, as written', () => {
  it('widens the constraints by adding to them, never by rewriting them', () => {
    // The first version wrote both rules out in full and refused unless what it found matched. Applied to
    // the real project it refused, rolled back, and left the feature unusable. Whatever the rules say now
    // must survive, so the migration must not contain a kind list of its own to put in their place.
    // The executable part only: the header comment quotes the constraint as it stands today, which is the
    // thing being widened and is worth reading. What must not exist is a kind list the migration WRITES.
    const statements = migration.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n');
    expect(statements, 'a hardcoded kind list would discard whatever is actually there')
      .not.toMatch(/CHECK \(kind IN \(/);
    expect(migration).toContain('CHECK ((%s) OR %s)');
    expect(migration).toContain("kind = ''voice'' AND asset_id IS NOT NULL AND text_content IS NULL");
  });

  it('stops rather than reporting success when it widened nothing', () => {
    // Silently widening nothing is the one outcome worse than failing: the migration would report success
    // and every send would then fail against a constraint that still refuses voice.
    // "already" is what keeps a re-run safe: widening nothing because it is all done is success, widening
    // nothing because there was nothing to widen is not, and the two look identical without it.
    expect(migration).toContain('IF widened = 0 AND already = 0 THEN');
    expect(migration).toMatch(/RAISE EXCEPTION 'SRS-215\.10: found no messages constraint to widen/);
  });

  it('requires the asset to be the sender own chat_voice upload', () => {
    expect(migration).toContain("IF NEW.kind='voice' THEN PERFORM require_media(NEW.asset_id,NEW.sender_id,'chat_voice'); END IF;");
  });

  it('broadcasts through the session check rather than realtime.send', () => {
    // SRS-107.8 (#1228): realtime.send here would reach sessions that have been revoked.
    expect(migration).toContain('socialu.send_to_active_sessions');
    expect(migration).not.toMatch(/PERFORM\s+realtime\.send/);
  });

  it('judges the recording against the policy rather than a number of its own', () => {
    expect(migration).toContain("p.upload_context = 'chat_voice'");
    expect(migration).toContain('p_byte_count BETWEEN 1 AND p.max_bytes');
    // The executable part only: the header comment may name the number #1548 seeded, and does. What must
    // not happen is a second copy of the limit inside the function, free to drift away from the policy row.
    const body = migration
      .slice(migration.indexOf('CREATE OR REPLACE FUNCTION public.socialu_send_voice'))
      .split('\n').filter((line) => !line.trim().startsWith('--')).join('\n');
    expect(body, 'the limit lives in upload_policies, not here').not.toMatch(/\d{7,}/);
  });
});
