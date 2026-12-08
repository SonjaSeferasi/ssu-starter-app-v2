// SRS-215.5 (#1552): recording a voice message inside Chat. The parts that can be reasoned about without
// a microphone live here, for the reason lib/chat-camera.ts and lib/chat-read-status.ts do: vitest runs
// environment 'node', so a rule written inside a component cannot be covered by a test.

// What to ask MediaRecorder for, best first. Chrome and Firefox give WebM/Opus; Safari gives MP4. Asking
// for one and hoping is how a feature works on the machine it was written on and nowhere else.
export const VOICE_TYPE_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/ogg',
] as const;

// The base types SRS-215.1 seeded into upload_policies. A recording stored as anything else would be
// refused by the database after the student had already waited for it to upload.
export const VOICE_STORED_TYPES = ['audio/webm', 'audio/mp4', 'audio/ogg'] as const;

// The first candidate this browser will actually produce. Null means it can record nothing we can store,
// which is a thing to say plainly rather than discover halfway through a recording.
//
// The storable check is not redundant, though it looks it: every candidate above is storable today, so it
// can only fire if someone adds one later without seeding a policy row for it. That is exactly the mistake
// worth catching -- the recording would upload and then be refused by the database, which the student
// would see as a failed send. `candidates` is a parameter so that case can be tested rather than assumed.
export function recordingType(
  supported: (type: string) => boolean,
  candidates: readonly string[] = VOICE_TYPE_CANDIDATES,
): string | null {
  for (const candidate of candidates) {
    if (!supported(candidate)) continue;
    if (!VOICE_STORED_TYPES.includes(storedVoiceType(candidate) as never)) continue;
    return candidate;
  }
  return null;
}

// MediaRecorder reports 'audio/webm;codecs=opus'; upload_policies holds 'audio/webm'. The codecs parameter
// describes the bytes, not the format, and storing it would make the type unmatchable.
export function storedVoiceType(recordedType: string): string {
  return (recordedType.split(';')[0] ?? '').trim().toLowerCase();
}

// Every message names what the student can still do. A recording that only says what went wrong leaves
// them on a dead button, and unlike the camera there is no file picker to fall back to -- only typing.
export const VOICE_FALLBACK = 'type your message instead';

export function microphoneError(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Microphone access was blocked. Allow it in your browser, or type your message instead.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'No microphone was found. Connect one, or type your message instead.';
  }
  if (name === 'NotReadableError' || name === 'AbortError') {
    return 'The microphone could not start. Close anything else using it, or type your message instead.';
  }
  return 'The microphone could not start. Close the recorder and type your message instead.';
}
