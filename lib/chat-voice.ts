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

// SRS-215.8 (#1555): giving the microphone back.
//
// Three paths end a recording -- it finishes, it is discarded, or the student leaves the conversation --
// and the microphone has to be released on all three. Before this they were released in four different
// places that did not agree, which is four chances for the next edit to miss one. This is now the only
// code that releases it, so there is one thing to read and one thing to get right.
//
// Typed structurally rather than against MediaRecorder and MediaStream: vitest runs environment 'node',
// where neither exists, and a release nobody can test is a release nobody can trust.
export type StoppableTrack = { stop(): void };
export type StoppableStream = { getTracks(): StoppableTrack[] };
export type StoppableRecorder = { state: string; stop(): void; ondataavailable: unknown; onstop: unknown };

export function releaseMicrophone(
  recorder: StoppableRecorder | null | undefined,
  stream: StoppableStream | null | undefined,
  { handBack = false }: { handBack?: boolean } = {},
): { recorderStopped: boolean; tracksStopped: number } {
  let recorderStopped = false;
  if (recorder) {
    // Detach before stopping. stop() fires onstop asynchronously, so a discard that stopped the recorder
    // with its handlers still attached would hand the composer the recording the student just threw away.
    // handBack is the one path that wants them kept: the recording finished, and the file is the point.
    if (!handBack) {
      recorder.ondataavailable = null;
      recorder.onstop = null;
    }
    // stop() on a recorder that is already inactive throws. Asking first costs nothing and makes this
    // safe to call twice, which matters because unmount runs after the Close button has already run.
    if (recorder.state !== 'inactive') {
      try {
        recorder.stop();
        recorderStopped = true;
      } catch {
        // Whatever the recorder is doing, the tracks below still have to be stopped.
      }
    }
  }
  // Last, and reached however the recorder behaved. This is the part with a light on it.
  let tracksStopped = 0;
  for (const track of stream?.getTracks() ?? []) {
    try {
      track.stop();
      tracksStopped += 1;
    } catch {
      // One track refusing to stop must not strand the others.
    }
  }
  return { recorderStopped, tracksStopped };
}

// SRS-215.2 (#1549): two limits, and they fail differently. A recording that runs too long is refused
// before it is ever uploaded -- the recorder simply stops. A recording that is too large can only be
// known after encoding, when there is nothing left to do but say so. The student is told which.
//
// The ceiling is not ours to choose: SRS-215.1 seeded max_bytes = 10000000 into three upload_policies
// rows, and a second number written here would be free to drift away from the first. The test asserts
// this one against that migration rather than against itself.
export const VOICE_MAX_BYTES = 10_000_000;
export const VOICE_MAX_MB = Math.round(VOICE_MAX_BYTES / 1_000_000);

// Two minutes. Evidence rather than taste: SRS-215.5's recording came back at 73 KB for a few seconds,
// which puts Chrome's default WebM/Opus somewhere near 16 KB a second -- so the 10 MB ceiling is roughly
// ten minutes of audio, and a two-minute recording lands near 2 MB. The duration is therefore the limit
// a student actually meets, and the size check below is the backstop for a browser that encodes heavier.
export const VOICE_MAX_SECONDS = 120;

// m:ss, and minutes keep counting past 59 rather than rolling over -- a clock that reads 0:03 after an
// hour would be worse than no clock. Floors, because a timer that rounds up shows 0:01 before a second
// has passed.
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export const VOICE_MAX_LABEL = formatElapsed(VOICE_MAX_SECONDS * 1000);

export function reachedDurationLimit(ms: number, maxSeconds: number = VOICE_MAX_SECONDS): boolean {
  return ms >= maxSeconds * 1000;
}

// Strictly greater: a recording of exactly max_bytes is what the policy row permits, and refusing it
// here would refuse something the database would have accepted.
export function oversized(bytes: number, maxBytes: number = VOICE_MAX_BYTES): boolean {
  return bytes > maxBytes;
}

export type VoiceLimit = 'duration' | 'size';

// Which limit, and what can still be done about it. Naming the limit is the difference between a student
// shortening the message and a student guessing.
export function limitMessage(limit: VoiceLimit): string {
  if (limit === 'duration') {
    return `Recording stopped at the ${VOICE_MAX_LABEL} limit. Keep it, or close and record a shorter one.`;
  }
  return `That recording is too large to send (${VOICE_MAX_MB} MB limit). Record a shorter one, or ${VOICE_FALLBACK}.`;
}

// SRS-215.7 (#1554): a recording that can only be sent is one nobody will start.
//
// Which controls the recorder offers is the whole of this clause, so it is a function rather than four
// conditions spread through the JSX. Written this way the rule can be asserted across every state at
// once -- there is a way to throw a recording away whenever there is a recording to throw away -- rather
// than read off one state at a time and hoped about for the others.
export type RecorderAction = 'stop' | 'keep' | 'discard' | 'close';

export function recorderActions(
  { recording, pending, failed }: { recording: boolean; pending: boolean; failed: boolean },
): RecorderAction[] {
  // Nothing was captured, so there is nothing to discard and nothing to keep. Offering Discard here
  // would ask the student to throw away something that does not exist.
  if (failed) return ['close'];
  if (recording) return ['stop', 'discard'];
  if (pending) return ['keep', 'discard'];
  return ['close'];
}

// SRS-215.10 (#1557): sending the recording. Rules rather than work, so they live beside the ones the
// recorder already uses and are covered by the same kind of test. lib/chat-gif.ts does this for GIFs.

// What a stored type is saved as. The extension is cosmetic to the database -- media_assets stores the
// MIME type, and that is what everything judges -- but an object named .webm is one a person can open when
// they go looking in the bucket, and that is worth the four lines.
const VOICE_EXTENSIONS: Record<string, string> = {
  'audio/webm': 'webm',
  'audio/mp4': 'm4a',
  'audio/ogg': 'ogg',
};

export function voiceExtension(storedType: string): string {
  return VOICE_EXTENSIONS[storedVoiceType(storedType)] ?? 'webm';
}

// Where a conversation recording is stored. The sender and the conversation are in the path so an object
// can be traced back to the message that references it, and the random part makes one upload unable to
// overwrite another -- media_assets.storage_key is UNIQUE, so a collision would refuse a legitimate send.
// The context is the first segment, matching chat_gif/ and chat_photo/ before it.
export function voiceStorageKey(
  ownerId: string, conversationId: string, unique: string, storedType: string,
): string {
  return `chat_voice/${ownerId}/${conversationId}/${unique}.${voiceExtension(storedType)}`;
}

export const VOICE_FORMAT_REJECTED =
  'That recording is in a format SocialU cannot send. Record it again, or type your message instead.';
// media_assets has CHECK (byte_count > 0), so an empty file could never be stored. Saying so here is
// kinder than letting the upload fail later with a database message.
export const VOICE_EMPTY = 'That recording is empty. Record it again.';

export function isStoredVoiceType(type: string | null | undefined): boolean {
  return VOICE_STORED_TYPES.includes(storedVoiceType(type ?? '') as never);
}

// Why a recording cannot be sent, or null when it may be. Format before size, so a file failing both is
// named by what it is rather than by how big it is -- the more useful thing to fix. The upload route
// applies this same function to what actually arrived, so the page and the server cannot disagree.
export function voiceError(voice: { type: string; size: number } | null | undefined): string | null {
  if (!voice) return null;
  if (!isStoredVoiceType(voice.type)) return VOICE_FORMAT_REJECTED;
  if (!Number.isFinite(voice.size) || voice.size <= 0) return VOICE_EMPTY;
  return oversized(voice.size) ? limitMessage('size') : null;
}

// The container the bytes actually are, or null. A file reported as audio/webm is a claim about a name as
// much as about a file, so the route reads the first bytes -- the cheapest honest check, and one that
// touches none of the audio.
//
//   WebM/Matroska  1A 45 DF A3   the EBML header
//   Ogg            'OggS'
//   MP4            'ftyp' at offset 4, after the 4-byte box length
export function voiceBytesType(bytes: ArrayLike<number> | null | undefined): string | null {
  if (!bytes || bytes.length < 8) return null;
  const at = (i: number) => String.fromCharCode(bytes[i]);
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return 'audio/webm';
  if (at(0) + at(1) + at(2) + at(3) === 'OggS') return 'audio/ogg';
  if (at(4) + at(5) + at(6) + at(7) === 'ftyp') return 'audio/mp4';
  return null;
}

// The bytes must be a container we store, AND the one that was declared. Accepting a WebM that announced
// itself as MP4 would store a row whose mime_type describes something the object is not, and the player
// SRS-215.13 builds would be handed a file it cannot read.
export function isVoiceBytes(
  bytes: ArrayLike<number> | null | undefined, declaredType: string,
): boolean {
  const actual = voiceBytesType(bytes);
  return actual !== null && actual === storedVoiceType(declaredType);
}

export const VOICE_BYTES_REJECTED = 'That recording could not be read. Record it again.';

// What the student is told when the recording was fine but could not be sent. The format and size refusals
// name what to fix; this one does not pretend to, because nothing about the recording is wrong.
export const VOICE_SEND_FAILED = 'Your voice message could not be sent. Please try again.';

// SRS-215.13 (#1560): playing a recording. Three clauses in one card -- play and pause, show the
// duration before it is played (the former SRS-215.14), and play no more than one at a time (the former
// SRS-215.17) -- and the last two are rules rather than work, so they live here where a test can reach
// them. The <audio> element itself does not exist under vitest's node environment.

// Which recording is playing after a press. Both absorbed clauses fall out of this one line: pressing
// the one that is playing pauses it, and pressing any other starts that one, which by construction stops
// whatever was playing. Two recordings talking over each other is not a preference, it is unusable.
export function togglePlaying(current: string | null, pressed: string): string | null {
  return current === pressed ? null : pressed;
}

// What the message says before anyone presses anything. Empty when the duration is unknown -- every
// recording sent before #1560 has none, and a player that invented "0:00" for them would be lying about
// a message somebody can hear. formatElapsed is SRS-215.2's clock, reused so a recording reads the same
// length while it is being made and afterwards.
export function voiceDurationLabel(durationMs: number | null | undefined): string {
  if (typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs <= 0) return '';
  return formatElapsed(durationMs);
}

// What the sender's clock claims, as the route reads it off a form. A duration is a label: it grants no
// access and bounds nothing -- the byte ceiling (#1548) and the recorder stopping itself (#1549) are
// what actually limit a recording -- so a missing or nonsense value is dropped rather than refused. The
// recording is the message; its label is not worth losing it over.
export function voiceDurationFromForm(value: unknown): number | null {
  const ms = typeof value === 'string' || typeof value === 'number' ? Number(value) : Number.NaN;
  if (!Number.isFinite(ms) || ms <= 0) return null;
  return Math.round(ms);
}

// What a screen reader is told, and what the button means at this moment. A play control that only says
// "play" when it is about to pause is the commonest thing to get wrong here.
export function voicePlayLabel(playing: boolean, duration: string): string {
  const what = playing ? 'Pause voice message' : 'Play voice message';
  return duration ? `${what}, ${duration}` : what;
}

// SRS-215.18 (#1565): removing a voice message you sent.
//
// Deliberately the same rule as canDeletePhoto, because the card asks for the same terms: only the sender,
// only a recording, and not one that has already gone. It is written here rather than in the page so the
// page and the tests agree on it without the page being the only place it exists; the database enforces the
// same thing again, because a request can always be made without the page.
export function canDeleteVoice(
  message: { kind?: string; sender_id?: string; deleted?: boolean } | null | undefined,
  myStudentId: string | null,
): boolean {
  if (!message || !myStudentId) return false;
  if (message.kind !== 'voice' || message.deleted) return false;
  return message.sender_id === myStudentId;
}

// What stands where the recording used to be. The message keeps its place -- the conversation still reads in
// order, and a reply that answered it still has something to point at -- but the audio is gone and the page
// does not leave a player behind that would fail the moment it was pressed.
export const VOICE_DELETED = 'Voice message deleted';

// Asked before a deletion, because there is no undo: the stored object is removed, not hidden.
export const VOICE_DELETE_CONFIRM = 'Delete this voice message for everyone? This cannot be undone.';
// SRS-215.15 (#1562): the shape of the recording, and moving along it.
//
// How many bars a waveform has, whatever the recording's length. A fixed count is what makes a two-second
// message and a two-minute one look like the same control rather than two different widgets, and it is
// what keeps the stored array small: 40 numbers, not one per sample.
export const WAVEFORM_BARS = 40;

// Reduce the amplitudes collected while recording to the bars that are stored and drawn.
//
// Taking the PEAK of each slice rather than the average, because a waveform is meant to show where the
// loud parts are; averaging flattens speech into a uniform smudge. Normalised so the loudest bar is 100,
// which is what makes a quietly recorded message legible instead of a flat line -- the picture is about
// the shape of this recording, not how it compares to anyone else's.
export function samplesToPeaks(samples: readonly number[], bars = WAVEFORM_BARS): number[] {
  const usable = samples.filter((s) => typeof s === 'number' && Number.isFinite(s) && s >= 0);
  if (!usable.length || bars < 1) return [];

  const slices: number[] = [];
  for (let i = 0; i < bars; i += 1) {
    const from = Math.floor((i * usable.length) / bars);
    const to = Math.max(from + 1, Math.floor(((i + 1) * usable.length) / bars));
    let peak = 0;
    for (let j = from; j < to && j < usable.length; j += 1) peak = Math.max(peak, usable[j]);
    slices.push(peak);
  }

  const loudest = Math.max(...slices);
  // Silence stays silence. Normalising it would turn the noise floor into a full-height waveform and
  // promise sound that is not there.
  if (loudest <= 0) return slices.map(() => 0);
  // What is STORED is each moment relative to the loudest one -- a fact about the recording, not a
  // drawing decision. How tall to draw them is barHeights' problem, below, so the scale can change
  // without a migration and so recordings already sent benefit from any change.
  return slices.map((p) => Math.min(100, Math.max(0, Math.round((p / loudest) * 100))));
}

// The form carries the bars as text, like the duration. Anything that is not a short list of whole
// numbers in 0-100 becomes nothing, and the message is still sent: the database makes the same bargain
// for the same reason, and the player falls back to a plain bar.
export function peaksFromForm(value: unknown): number[] | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const parts = value.split(',');
  if (parts.length > 64) return null;
  const peaks: number[] = [];
  for (const part of parts) {
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 100) return null;
    peaks.push(n);
  }
  return peaks.length ? peaks : null;
}

export function peaksForSend(peaks: readonly number[] | null | undefined): string {
  return Array.isArray(peaks) && peaks.length ? peaks.join(',') : '';
}

// How tall to draw each stored peak.
//
// Scaled against a high percentile, NOT the maximum -- and this is the one thing real audio taught that
// synthetic data never would. Dividing by the loudest bar makes the whole picture hostage to a single
// transient: one click, pop or knock against the microphone pins that bar at the top and crushes speech
// to the floor. The first recording ever made came back as 32 bars of 1 and a single 100 -- a flat line
// with a spike, which is not the shape of anything.
//
// Done here rather than when the peaks are computed so that the recordings already in the database are
// redrawn properly too, and so the scale is never frozen into stored data.
//
// The loud moment still saturates. It just stops deciding the scale for everything else.
export function barHeights(peaks: readonly number[] | null | undefined): number[] {
  if (!Array.isArray(peaks) || !peaks.length) return [];
  const usable = peaks.map((p) => (Number.isFinite(p) && p > 0 ? p : 0));
  const sorted = [...usable].sort((a, b) => a - b);
  const loudest = sorted[sorted.length - 1];
  if (loudest <= 0) return usable.map(() => 0);
  const reference = sorted[Math.max(0, Math.ceil(sorted.length * 0.95) - 1)] || loudest;
  return usable.map((p) => Math.min(100, Math.max(0, Math.round((p / reference) * 100))));
}

// A recording sent before this card has no shape stored, and nothing can recover one without downloading
// and decoding the audio -- which is the thing SRS-215.13 declined to do. Those get a plain bar.
export function hasWaveform(peaks: readonly number[] | null | undefined): boolean {
  return Array.isArray(peaks) && peaks.length > 0;
}

// Where along the recording a pointer landed, as a fraction of its length. Clamped, because a drag that
// leaves the waveform must stop at its ends rather than seeking past them.
export function seekFraction(clientX: number, left: number, width: number): number {
  if (!Number.isFinite(clientX) || !Number.isFinite(left) || !Number.isFinite(width) || width <= 0) return 0;
  return Math.min(1, Math.max(0, (clientX - left) / width));
}

// How far through the recording playback has reached, for drawing. Guards the state the <audio> element
// actually reports: duration is NaN before metadata loads and Infinity for a WebM whose header carries no
// length (SRS-215.13), and either would otherwise paint the whole waveform as played.
export function playedFraction(currentTime: number, duration: number): number {
  if (!Number.isFinite(currentTime) || !Number.isFinite(duration) || duration <= 0) return 0;
  return Math.min(1, Math.max(0, currentTime / duration));
}

// Whether a bar sits behind the playhead. The bar a fraction falls inside counts as played, so the
// leading edge moves with the sound rather than lagging a whole bar behind it.
export function barPlayed(index: number, bars: number, fraction: number): boolean {
  if (!Number.isFinite(index) || !Number.isFinite(bars) || bars < 1) return false;
  return index < Math.ceil(Math.min(1, Math.max(0, fraction)) * bars);
}

// Where a seek lands, in seconds, given where the pointer was.
export function seekTime(fraction: number, duration: number): number {
  if (!Number.isFinite(duration) || duration <= 0) return 0;
  return Math.min(duration, Math.max(0, fraction * duration));
}

// SRS-215.15: listening to the microphone alongside the encoder, to collect the amplitudes the waveform
// is made of. Deliberately thin -- every decision worth testing lives in samplesToPeaks above, because
// Web Audio cannot be exercised under vitest's 'node' environment and a rule hidden in here would be a
// rule nobody checks.
export type Listening = {
  context: AudioContext;
  source: MediaStreamAudioSourceNode;
  analyser: AnalyserNode;
  timer: number;
};

export function startListening(
  stream: MediaStream,
  onLevel: (level: number) => void,
  everyMs = 100,
): Listening | null {
  const Ctor: typeof AudioContext | undefined =
    typeof window === 'undefined'
      ? undefined
      : window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  // A browser that cannot do this still records: the message is the recording, and the picture is not
  // worth refusing a send over.
  if (!Ctor) return null;

  const context = new Ctor();
  const source = context.createMediaStreamSource(stream);
  const analyser = context.createAnalyser();
  analyser.fftSize = 2048;
  // Connected to the analyser and NOTHING else. Wiring this to context.destination would play the
  // microphone back through the speakers while the student is talking into it, which is both alarming
  // and a feedback loop.
  source.connect(analyser);

  const buffer = new Uint8Array(analyser.fftSize);
  const timer = window.setInterval(() => {
    analyser.getByteTimeDomainData(buffer);
    // Peak distance from the midpoint, 0-1. Time domain rather than frequency: the waveform is about how
    // loud it was, not which pitches were in it.
    let peak = 0;
    for (let i = 0; i < buffer.length; i += 1) {
      const level = Math.abs(buffer[i] - 128) / 128;
      if (level > peak) peak = level;
    }
    onLevel(peak);
  }, everyMs);

  return { context, source, analyser, timer };
}

// Called on every path that releases the microphone, for the same reason SRS-215.8 releases it there: an
// AudioContext left open holds the device awake and keeps a timer running against a stream that has gone.
export function stopListening(listening: Listening | null | undefined): void {
  if (!listening) return;
  if (typeof window !== 'undefined') window.clearInterval(listening.timer);
  try { listening.source.disconnect(); } catch { /* already torn down */ }
  try { void listening.context.close(); } catch { /* already closed */ }
}
