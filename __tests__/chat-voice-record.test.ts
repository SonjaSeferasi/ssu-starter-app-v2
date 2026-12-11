import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { VOICE_FALLBACK, VOICE_STORED_TYPES, microphoneError, recordingType, storedVoiceType } from '../lib/chat-voice';

// SRS-215.5 (#1552): record a voice message inside Chat. MediaRecorder cannot run under vitest's node
// environment, so what the recorder DOES is read from source; the decisions it makes -- which format to
// ask for, what to store it as, what to say when there is no microphone -- are pure and run for real.
const root = process.cwd();
const recorder = readFileSync(root + '/app/messages/message-recorder.tsx', 'utf8');
const page = readFileSync(root + '/app/messages/[conversationId]/page.tsx', 'utf8');
const migration = readFileSync(root + '/supabase/migrations/20261207120000_chat_voice_storage_policy.sql', 'utf8');

describe('SRS-215.5 choosing a format this browser can produce', () => {
  it('prefers Opus in WebM where it is offered', () => {
    expect(recordingType(() => true)).toBe('audio/webm;codecs=opus');
  });

  it('falls back to MP4 for Safari, which offers no WebM', () => {
    expect(recordingType((t) => t === 'audio/mp4')).toBe('audio/mp4');
  });

  it('falls back to Ogg where that is all there is', () => {
    expect(recordingType((t) => t.startsWith('audio/ogg'))).toBe('audio/ogg;codecs=opus');
  });

  it('returns nothing when the browser supports none of them', () => {
    expect(recordingType(() => false)).toBeNull();
  });

  it('skips a candidate that has no policy row, even if the browser offers it', () => {
    // The case this guards is a future edit: someone adds a format to the candidate list and forgets to
    // seed it in upload_policies. The recording would upload and then be refused by the database, which
    // the student sees as a failed send. Caught here instead.
    expect(recordingType(() => true, ['audio/flac'])).toBeNull();
    expect(recordingType(() => true, ['audio/flac', 'audio/webm'])).toBe('audio/webm');
  });

  it('only ever picks something SRS-215.1 actually seeded', () => {
    // The link between this file and the migration, asserted rather than assumed.
    for (const stored of VOICE_STORED_TYPES) {
      expect(migration, `${stored} must be in the upload policy`).toContain(`'${stored}'`);
    }
    const supportedOneAtATime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/ogg'];
    for (const only of supportedOneAtATime) {
      const picked = recordingType((t) => t === only);
      expect(picked, only).not.toBeNull();
      expect(VOICE_STORED_TYPES).toContain(storedVoiceType(picked as string));
    }
  });
});

describe('SRS-215.5 what the recording is stored as', () => {
  it('drops the codecs parameter, which describes the bytes rather than the format', () => {
    expect(storedVoiceType('audio/webm;codecs=opus')).toBe('audio/webm');
    expect(storedVoiceType('audio/ogg;codecs=opus')).toBe('audio/ogg');
    expect(storedVoiceType('audio/mp4')).toBe('audio/mp4');
  });

  it('normalises spacing and case, so a stored type always matches the policy row', () => {
    expect(storedVoiceType(' AUDIO/WEBM ;codecs=opus')).toBe('audio/webm');
  });

  it('names the file with the stored type, not the recorded one', () => {
    // audio/webm;codecs=opus would be unmatchable against the policy row seeded as audio/webm.
    expect(recorder).toContain('type: storedVoiceType(type)');
    expect(recorder).not.toMatch(/new File\(\[recorded\][^)]*type: type/);
  });
});

describe('SRS-215.5 what the student is told when there is no microphone', () => {
  const cases = [
    ['NotAllowedError', /blocked/i], ['SecurityError', /blocked/i],
    ['NotFoundError', /no microphone/i], ['OverconstrainedError', /no microphone/i],
    ['NotReadableError', /could not start/i], ['AbortError', /could not start/i],
  ] as const;

  for (const [name, says] of cases) {
    it(`explains ${name}`, () => {
      const error = new Error('x'); error.name = name;
      expect(microphoneError(error)).toMatch(says);
    });
  }

  it('says something useful for anything it does not recognise', () => {
    expect(microphoneError(new Error('odd'))).toMatch(/could not start/i);
    expect(microphoneError('not an error')).toMatch(/could not start/i);
  });

  it('always names typing, because unlike a photo there is no other way in', () => {
    // The camera could fall back to the file picker. A voice message has no equivalent, so every
    // message has to point at the one thing that still works.
    const everyCase = [...cases.map(([n]) => { const e = new Error('x'); e.name = n; return e; }),
      new Error('unknown'), 'nonsense', null, undefined];
    for (const cause of everyCase) {
      expect(microphoneError(cause), String(cause)).toContain(VOICE_FALLBACK);
    }
  });
});

describe('SRS-215.5 the recorder itself', () => {
  it('asks for audio and explicitly not video', () => {
    expect(recorder).toContain('{ audio: true, video: false }');
  });

  it('checks the format before opening the microphone, not after', () => {
    // Turning a microphone on to then discover nothing can be stored is a worse experience and a
    // worse privacy story than refusing first.
    const guard = recorder.indexOf('if (!type)');
    const open = recorder.indexOf('getUserMedia({ audio: true');
    expect(guard).toBeGreaterThan(-1);
    expect(guard, 'the format check must come first').toBeLessThan(open);
  });
  it('releases the microphone on the way out, which SRS-215.8 (#1555) now owns', () => {
    // These two assertions used to read stopStream(microphone) and stopStream(opened) -- two of the
    // four hand-rolled releases SRS-215.8 replaced with one function. Every path is covered properly
    // in chat-voice-release-mic.test.ts; what this card still needs to know is that the component it
    // shipped does not leave the microphone on.
    expect(recorder).toContain('releaseMicrophone(null, microphone)');
    const cleanup = recorder.slice(recorder.indexOf('return () => {'));
    expect(cleanup).toContain('releaseMicrophone(recorder.current, stream.current);');
  });

  it('refuses to hand back an empty recording', () => {
    expect(recorder).toContain('if (!recorded.size)');
  });
});

describe('SRS-215.5 the composer', () => {
  it('offers a control to record, named for a screen reader', () => {
    expect(page).toContain('title="Record a voice message"');
    expect(page).toContain('<span className={styles.srOnly}>Record a voice message</span>');
  });

  it('opens the recorder where the camera opens', () => {
    expect(page).toContain('<MessageRecorder id="message-voice-recorder"');
    expect(page).toContain('onClose={() => setRecorderOpen(false)}');
  });

  it('puts the recording in the composer rather than straight into the conversation', () => {
    // SRS-215.5's guarantee, and still true: the recorder hands the file to the composer and stops.
    // What it holds has grown -- SRS-215.13 added the duration beside the file -- so this names the
    // hand-off rather than the shape of the state.
    // ...and SRS-215.15 added the waveform after it, so this tolerates further arguments rather than
    // breaking every time the hand-off carries one more thing.
    expect(page).toMatch(/onRecorded=\{\(recorded, durationMs[^)]*\) => \{[^}]*setVoice\(/);
    expect(page).toContain('setRecorderOpen(false)');
  });

  // The second half of this used to assert there was no send path at all: "this card ends with the file
  // in hand". That stopped being true at SRS-215.10 (#1557) and the assertion kept passing only because
  // its regex could not match across lines. Sending now exists and is tested in chat-voice-send; what
  // belongs here is that the recorder is not the thing doing it.
  it('leaves sending to the composer, not to the recorder', () => {
    expect(recorder, 'the panel must not talk to the network')
      .not.toContain('/api/conversations');
  });
});
