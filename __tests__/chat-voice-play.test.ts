import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  VOICE_MAX_SECONDS, formatElapsed, togglePlaying, voiceDurationFromForm, voiceDurationLabel,
  voicePlayLabel,
} from '../lib/chat-voice';

// SRS-215.13 (#1560): play a voice message, pause it, show its duration first, and play no more than
// one at a time. The rules run here for real; the <audio> element and the component around it are read
// out of the page, because neither exists under vitest's node environment.

describe('which recording is playing', () => {
  it('starts one that was not playing', () => {
    expect(togglePlaying(null, 'm1')).toBe('m1');
  });

  it('pauses the one that is', () => {
    expect(togglePlaying('m1', 'm1')).toBeNull();
  });

  it('switches straight to another, which is how one-at-a-time happens', () => {
    // The former SRS-215.17. There is no state in which two are playing, because the answer is a single
    // id rather than a set -- starting the second is the same act as stopping the first.
    expect(togglePlaying('m1', 'm2')).toBe('m2');
  });

  it('never answers with more than one', () => {
    const presses = ['m1', 'm2', 'm2', 'm3', 'm1', 'm1', 'm4'];
    let current: string | null = null;
    for (const pressed of presses) {
      current = togglePlaying(current, pressed);
      expect(current === null || typeof current === 'string').toBe(true);
    }
    expect(current).toBe('m4');
  });

  it('is its own inverse for the same message', () => {
    expect(togglePlaying(togglePlaying(null, 'm1'), 'm1')).toBeNull();
  });
});

describe('what the message says before anyone presses play', () => {
  it('reads the duration as the recorder clock did', () => {
    // The former SRS-215.14. Same function as the recording clock, so a recording does not read 0:07
    // while it is made and 0:08 afterwards.
    expect(voiceDurationLabel(7000)).toBe('0:07');
    expect(voiceDurationLabel(7000)).toBe(formatElapsed(7000));
    expect(voiceDurationLabel(VOICE_MAX_SECONDS * 1000)).toBe('2:00');
  });

  it('says nothing at all when the duration is unknown', () => {
    // Every recording sent before this card has none. "0:00" would be a lie about a message somebody
    // can hear, and the page falls back to the words "Voice message" instead.
    for (const absent of [null, undefined, 0, -1, Number.NaN, Number.POSITIVE_INFINITY, '12' as unknown]) {
      expect(voiceDurationLabel(absent as number | null), String(absent)).toBe('');
    }
  });
});

describe('the duration the sender claims', () => {
  it('takes a number off the form', () => {
    expect(voiceDurationFromForm('7000')).toBe(7000);
    expect(voiceDurationFromForm(7000)).toBe(7000);
    expect(voiceDurationFromForm('7000.6')).toBe(7001);
  });

  it('drops anything that is not a duration, rather than refusing the recording', () => {
    // A label grants no access and bounds nothing -- the byte ceiling and the recorder stopping itself
    // are the real limits -- so nonsense costs the message its label, not the student their recording.
    for (const bad of [null, undefined, '', '  ', 'abc', '0', '-1', Number.NaN, {}, []]) {
      expect(voiceDurationFromForm(bad), JSON.stringify(bad)).toBeNull();
    }
  });
});

describe('what the control says it will do', () => {
  it('says play when it will play and pause when it will pause', () => {
    expect(voicePlayLabel(false, '0:07')).toBe('Play voice message, 0:07');
    expect(voicePlayLabel(true, '0:07')).toBe('Pause voice message, 0:07');
  });

  it('leaves the length out when there is none to give', () => {
    expect(voicePlayLabel(false, '')).toBe('Play voice message');
    expect(voicePlayLabel(true, '')).toBe('Pause voice message');
  });
});

// --- read out of the files, because none of this can be rendered here ---------------------------------

const source = (path: string) => readFileSync(`${process.cwd()}/${path}`, 'utf8').replace(/\r\n/g, '\n');
const page = source('app/messages/[conversationId]/page.tsx');
const recorder = source('app/messages/message-recorder.tsx');
const route = source('app/api/conversations/[id]/voice/route.ts');
const signer = source('lib/chat-photo-urls.ts');
const migration = source('supabase/migrations/20261210120000_chat_voice_duration.sql');

describe('the page, as written', () => {
  it('keeps one answer to what is playing, for the whole conversation', () => {
    // Held per message, two of them could each believe they were playing. One id cannot.
    expect(page).toContain('const [playingVoice, setPlayingVoice] = useState<string | null>(null);');
    expect(page).toContain('togglePlaying(current, message.id)');
  });

  it('pauses every recording that is not the one playing', () => {
    // The whole effect, not a fixed number of characters: comments inside it are worth keeping and a
    // slice long enough today is a slice too short after the next explanation is added.
    const start = page.indexOf('for (const [id, element] of Object.entries(voiceAudio.current))');
    const effect = page.slice(start, page.indexOf('}, [playingVoice]);', start));
    expect(start, 'the effect that drives the audio elements must exist').toBeGreaterThan(-1);
    expect(effect).toContain('element.pause()');
    expect(effect).toContain('element.currentTime = 0');
  });

  it('fetches no audio until someone asks for it', () => {
    // A conversation can hold many recordings. Preloading them all would download megabytes nobody
    // asked for, on a phone, to play none of them.
    expect(page).toContain('<audio preload="none"');
  });

  it('draws a recording that has no link, rather than hiding it', () => {
    // This used to read a fixed 1400 characters from the branch start. SRS-215.18 put a tombstone at the
    // top of the branch and SRS-215.15 put a waveform in the middle of it; either alone pushed the player
    // past that window. Slice by the real boundary instead -- a magic length silently stops testing the
    // thing it names as soon as the branch grows, and this branch grew twice in one day.
    const start = page.indexOf("message.kind === 'voice'");
    const end = page.indexOf(": message.kind === 'photo'", start);
    expect(start, 'the voice branch must exist').toBeGreaterThan(-1);
    expect(end, 'the voice branch must end at the photo branch').toBeGreaterThan(start);
    const branch = page.slice(start, end);
    expect(branch).toContain('disabled={!message.voice_url}');
    expect(branch).toContain("|| 'Voice message'");
  });

  it('sends the duration with the recording', () => {
    expect(page).toContain("form.append('duration', String(recorded.durationMs));");
  });

  it('carries the duration with the file rather than beside it', () => {
    // What the composer holds keeps growing -- SRS-215.15 added the waveform next to the duration -- so
    // this names what must travel together rather than the exact shape of the state.
    expect(page).toMatch(/useState<\{ file: File; durationMs: number;?[^}]*\} \| null>\(null\)/);
  });
});

describe('the recorder, as written', () => {
  it('hands the duration back with the file', () => {
    // This panel is the only thing that knows it: the encoder writes no duration into the WebM.
    // Pinned as a prefix: the duration must still travel with the file, and SRS-215.15 adds the shape
    // behind it rather than replacing anything.
    expect(recorder).toMatch(/onRecorded: \(voice: File, durationMs: number[,)]/);
    expect(recorder).toMatch(/handlers\.current\.onRecorded\(pending, recordedMs[,)]/);
  });
});

describe('the route and the signer, as written', () => {
  it('passes the claimed duration to the database, through the shared rule', () => {
    expect(route).toContain("p_duration_ms: voiceDurationFromForm(form.get('duration'))");
  });

  it('puts the duration on the message the page reads', () => {
    expect(signer).toContain('message.duration_ms = photos[message.id]?.duration_ms ?? null;');
  });
});

describe('the migration, as written', () => {
  const statements = migration.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n');

  it('adds the column without demanding one', () => {
    // Nullable on purpose: every recording sent before this card has no duration, and that is a fact
    // about them rather than an error to fix.
    expect(statements).toContain('ADD COLUMN IF NOT EXISTS duration_ms BIGINT');
    expect(statements).toContain('CHECK (duration_ms IS NULL OR duration_ms > 0)');
    expect(statements, 'a NOT NULL would refuse every recording already sent').not.toMatch(/duration_ms BIGINT NOT NULL/);
  });

  it('drops the old signature by name before creating the new one', () => {
    // Postgres will not let CREATE OR REPLACE change an argument list, and a drop that named nothing
    // could take another function with it.
    expect(statements).toContain('DROP FUNCTION IF EXISTS public.socialu_send_voice(UUID, BIGINT, TEXT, TEXT, BIGINT);');
    expect(statements).toContain('p_duration_ms BIGINT DEFAULT NULL');
  });

  it('stores nothing rather than refusing a recording with a bad duration', () => {
    expect(statements).toContain('CASE WHEN p_duration_ms IS NOT NULL AND p_duration_ms > 0 THEN p_duration_ms END');
  });

  it('patches the history rather than restating it, and stops if it cannot', () => {
    expect(statements).toContain('pg_get_functiondef');
    expect(statements).not.toMatch(/CREATE OR REPLACE FUNCTION public\.socialu_conversation_messages/);
    expect(statements).toMatch(/RAISE EXCEPTION 'SRS-215\.13: socialu_conversation_messages no longer builds its media entry/);
  });
});
