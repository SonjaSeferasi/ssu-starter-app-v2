import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  WAVEFORM_BARS, barHeights, barPlayed, hasWaveform, peaksForSend, peaksFromForm, playedFraction,
  samplesToPeaks, seekFraction, seekTime,
} from '../lib/chat-voice';

// SRS-215.15 (#1562), absorbing SRS-215.16 (#1563): show the shape of the recording and let a student
// move along it. The arithmetic lives here; the database half is in __tests__/database/voice-waveform.

describe('reducing what was heard to what is stored', () => {
  it('always returns the same number of bars, whatever the recording length', () => {
    // This is what makes a two-second message and a two-minute one the same control rather than two
    // different widgets, and it is what keeps the stored array small.
    for (const length of [1, 7, 40, 41, 100, 5000]) {
      const samples = Array.from({ length }, (_, i) => (i % 10) / 10);
      expect(samplesToPeaks(samples), `${length} samples`).toHaveLength(WAVEFORM_BARS);
    }
  });

  it('takes the peak of each slice, not the average', () => {
    // A waveform is meant to show where the loud parts are; averaging flattens speech into a smudge.
    //
    // This needs TWO bars to detect. With one bar, normalising divides by that bar, so peak and average
    // both come out 100 and the difference is invisible -- which is how an earlier version of this test
    // passed against an averaging implementation.
    //
    // A loud spike then steady sound: by peak the first bar is twice the second; by average they are
    // equal, and normalisation would draw them both full height.
    expect(samplesToPeaks([1, 0, 0.5, 0.5], 2)).toEqual([100, 50]);
  });

  it('stores each moment relative to the loudest one', () => {
    // A quietly recorded message must still be legible. What is stored is a fact about the recording --
    // how loud each moment was against its own loudest -- not a decision about how tall to draw it.
    expect(samplesToPeaks([0.02, 0.01], 2)).toEqual([100, 50]);
    expect(samplesToPeaks([1, 0.5], 2)).toEqual([100, 50]);
  });

  it('leaves silence silent rather than amplifying the noise floor', () => {
    // Normalising zeros would turn nothing into a full waveform and promise sound that is not there.
    expect(samplesToPeaks([0, 0, 0, 0], 4)).toEqual([0, 0, 0, 0]);
  });

  it('stays inside 0 and 100, whatever it is handed', () => {
    const peaks = samplesToPeaks([0.5, 2, 0.1, 0.9], 4);
    for (const p of peaks) {
      expect(Number.isInteger(p)).toBe(true);
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThanOrEqual(100);
    }
  });

  it('gives nothing back when there is nothing to draw', () => {
    expect(samplesToPeaks([])).toEqual([]);
    expect(samplesToPeaks([Number.NaN, Number.POSITIVE_INFINITY, -1])).toEqual([]);
    expect(hasWaveform(samplesToPeaks([]))).toBe(false);
  });

  it('covers every sample, so the end of a recording is not dropped', () => {
    // Slicing by a fixed width leaves the remainder uncovered. Three samples over two bars is the
    // smallest case that shows it: the second bar must reach samples 1 AND 2.
    //
    // Deliberately small. An earlier version used 41 samples with the loudest last, which stopped
    // distinguishing anything once scaling moved to a percentile -- 40 equal bars and one loud one all
    // saturate together. Keep the loud part big enough to set the scale either way.
    expect(samplesToPeaks([0.2, 0.2, 1], 2)).toEqual([20, 100]);
  });
});

describe('deciding how tall to draw each bar', () => {
  it('is not flattened by a single click or knock against the microphone', () => {
    // THE BUG REAL AUDIO FOUND, and synthetic data never would. Scaling by the maximum makes the whole
    // picture hostage to one transient: the first recording ever made came back from the database as 32
    // bars of 1 and a single 100 -- a flat line with a spike, which is not the shape of anything.
    const stored = Array.from({ length: 40 }, (_, i) => (i === 20 ? 100 : 10));
    const drawn = barHeights(stored);

    expect(drawn[20], 'the loud moment still saturates').toBe(100);
    // The speech must stay legible rather than sitting on the floor. Scaling by the maximum would leave
    // every one of these at 10, which is what the real recording looked like.
    expect(Math.min(...drawn.filter((_, i) => i !== 20))).toBeGreaterThan(50);
  });

  it('redraws the recording that exposed this, legibly', () => {
    // The actual array from the database, which drew as a flat line with one spike.
    const stored = [1,1,1,1,1,17,23,19,3,10,6,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,100,1,1,17,1,1];
    const drawn = barHeights(stored);
    expect(drawn.filter((h) => h > 25).length, 'the speech is visible').toBeGreaterThan(4);
    expect(Math.max(...drawn)).toBe(100);
  });

  it('leaves an evenly loud recording alone', () => {
    expect(barHeights([50, 50, 50])).toEqual([100, 100, 100]);
  });

  it('draws silence as silence', () => {
    expect(barHeights([0, 0, 0])).toEqual([0, 0, 0]);
  });

  it('has nothing to draw without peaks', () => {
    expect(barHeights([])).toEqual([]);
    expect(barHeights(null)).toEqual([]);
    expect(barHeights(undefined)).toEqual([]);
  });

  it('never exceeds full height, whatever it is handed', () => {
    for (const h of barHeights([1, 50, 100, 1000, -5, Number.NaN])) {
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThanOrEqual(100);
    }
  });
});

describe('carrying the shape to the server', () => {
  it('survives a round trip', () => {
    const peaks = [0, 50, 100, 7];
    expect(peaksFromForm(peaksForSend(peaks))).toEqual(peaks);
  });

  it('sends nothing when there is nothing', () => {
    expect(peaksForSend([])).toBe('');
    expect(peaksForSend(null)).toBe('');
    expect(peaksForSend(undefined)).toBe('');
    expect(peaksFromForm('')).toBeNull();
    expect(peaksFromForm(null)).toBeNull();
  });

  it('refuses anything that is not a short list of whole numbers in range', () => {
    // These come from the sender's device, so they are not to be trusted. A bad picture is dropped; the
    // recording is still sent, which is the same bargain the duration makes.
    expect(peaksFromForm('1,2,oops')).toBeNull();
    expect(peaksFromForm('1,2,101')).toBeNull();
    expect(peaksFromForm('1,2,-1')).toBeNull();
    expect(peaksFromForm('1.5,2')).toBeNull();
    expect(peaksFromForm(Array.from({ length: 65 }, () => 1).join(','))).toBeNull();
    expect(peaksFromForm(Array.from({ length: 64 }, () => 1).join(','))).toHaveLength(64);
  });
});

describe('moving along the recording', () => {
  it('turns a pointer into a position, clamped at both ends', () => {
    expect(seekFraction(150, 100, 100)).toBeCloseTo(0.5);
    expect(seekFraction(100, 100, 100)).toBe(0);
    expect(seekFraction(200, 100, 100)).toBe(1);
    // A drag that leaves the waveform stops at its ends rather than seeking past them.
    expect(seekFraction(40, 100, 100)).toBe(0);
    expect(seekFraction(900, 100, 100)).toBe(1);
  });

  it('answers zero rather than NaN for a shape with no width', () => {
    expect(seekFraction(150, 100, 0)).toBe(0);
    expect(seekFraction(Number.NaN, 100, 100)).toBe(0);
  });

  it('turns a position into a time inside the recording', () => {
    expect(seekTime(0.5, 10)).toBe(5);
    expect(seekTime(1, 10)).toBe(10);
    expect(seekTime(2, 10)).toBe(10);
    expect(seekTime(-1, 10)).toBe(0);
  });

  it('refuses to seek a recording whose length is not known', () => {
    // MediaRecorder writes WebM with no duration in the header, so a browser reports Infinity until it
    // has the whole file. Multiplying by that gives NaN, and assigning NaN to currentTime throws.
    expect(seekTime(0.5, Number.POSITIVE_INFINITY)).toBe(0);
    expect(seekTime(0.5, Number.NaN)).toBe(0);
    expect(seekTime(0.5, 0)).toBe(0);
  });
});

describe('drawing where playback has reached', () => {
  it('is a fraction of the way through', () => {
    expect(playedFraction(5, 10)).toBeCloseTo(0.5);
    expect(playedFraction(0, 10)).toBe(0);
    expect(playedFraction(10, 10)).toBe(1);
  });

  it('draws nothing as played when the length is unknown', () => {
    // The same Infinity, and the reason this guard exists: without it the whole waveform paints itself
    // played the moment a WebM starts.
    expect(playedFraction(3, Number.POSITIVE_INFINITY)).toBe(0);
    expect(playedFraction(3, Number.NaN)).toBe(0);
    expect(playedFraction(Number.NaN, 10)).toBe(0);
    expect(playedFraction(3, 0)).toBe(0);
  });

  it('fills the bar the playhead is inside, so the edge moves with the sound', () => {
    // At exactly half way through 4 bars, two are behind the playhead.
    expect([0, 1, 2, 3].map((i) => barPlayed(i, 4, 0.5))).toEqual([true, true, false, false]);
    // A touch past half fills the third, rather than waiting until it is wholly behind.
    expect(barPlayed(2, 4, 0.51)).toBe(true);
  });

  it('fills none at the start and all at the end', () => {
    expect([0, 1, 2, 3].map((i) => barPlayed(i, 4, 0))).toEqual([false, false, false, false]);
    expect([0, 1, 2, 3].map((i) => barPlayed(i, 4, 1))).toEqual([true, true, true, true]);
  });
});

// --- read out of the source ----------------------------------------------------------------------------

const source = (path: string) => readFileSync(`${process.cwd()}/${path}`, 'utf8').replace(/\r\n/g, '\n');
const codeOnly = (text: string) => text
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, ' ')
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .replace(/^[ \t]*\/\/.*$/gm, ' ');
const page = source('app/messages/[conversationId]/page.tsx');
const recorder = source('app/messages/message-recorder.tsx');
const voiceLib = source('lib/chat-voice.ts');

describe('the recorder, as written', () => {
  it('listens while recording instead of decoding the file afterwards', () => {
    // Decoding the finished recording is the download SRS-215.13's preload="none" exists to avoid, and
    // it would happen on every recipient's device instead of once on the sender's.
    expect(recorder).toContain('startListening(microphone');
    expect(codeOnly(recorder)).not.toMatch(/decodeAudioData/);
  });

  it('stops listening on every path that releases the microphone', () => {
    // SRS-215.8: an AudioContext left open holds the device awake. There are four such paths -- the
    // recording that ends, the failure to start, unmount, and discard.
    expect(recorder.match(/stopListening\(listening\.current\)/g) ?? []).toHaveLength(4);
    expect(recorder.match(/releaseMicrophone\(/g)?.length).toBeGreaterThanOrEqual(4);
  });

  it('hands the shape over with the file, and only when the recording is kept', () => {
    expect(recorder).toContain('onRecorded(pending, recordedMs, samplesToPeaks(samples.current))');
  });

  it('never plays the microphone back through the speakers', () => {
    // source.connect(context.destination) would do exactly that, while the student is talking into it.
    expect(codeOnly(voiceLib)).not.toMatch(/connect\(\s*\w*\.?destination/);
  });
});

describe('the player, as written', () => {
  it('is a real slider, not a decorative bar', () => {
    expect(page).toMatch(/role="slider"/);
    expect(page).toMatch(/aria-valuenow=/);
    expect(page).toMatch(/aria-label="Position in this voice message"/);
  });

  it('answers the keyboard as well as the pointer', () => {
    // A 14-pixel bar is not a reasonable thing to ask everyone to hit.
    expect(page).toMatch(/onKeyDown=\{\(event\) => nudgeVoice\(/);
    expect(page).toMatch(/ArrowRight/);
    expect(page).toMatch(/event\.key === 'Home'/);
    expect(page).toMatch(/event\.key === 'End'/);
  });

  it('hides the bars from screen readers rather than reading out forty numbers', () => {
    const start = page.indexOf('className={styles.voiceShape}');
    const branch = page.slice(start, page.indexOf('styles.voiceDuration', start));
    expect(branch).toMatch(/aria-hidden="true"/);
  });

  it('draws through barHeights rather than the stored numbers', () => {
    // The stored peaks are a fact about the recording; how tall to draw them is a separate decision.
    // Drawing them raw is precisely the flat-line-with-a-spike this card had to fix.
    expect(page).toMatch(/barHeights\(message\.peaks\)\.map\(/);
  });

  it('falls back to a plain bar for a recording with no stored shape', () => {
    expect(page).toMatch(/hasWaveform\(message\.peaks\)/);
    expect(page).toContain('styles.voicePlain');
  });

  it('rewinds the drawn playhead whenever the audio is rewound', () => {
    // Otherwise the waveform keeps claiming a position the audio no longer holds.
    expect(page).toMatch(/element\.currentTime = 0;[\s\S]{0,400}setVoiceAt/);
  });

  it('drags only while the pointer is held down', () => {
    // Without the button check, moving the mouse across a conversation would seek every recording it
    // passed over.
    expect(page).toMatch(/event\.buttons === 1/);
  });
});

describe('the migration, as written', () => {
  const migration = source('supabase/migrations/20261211120000_chat_voice_waveform.sql');
  const statements = migration.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');

  it('stores the shape beside the duration, nullable', () => {
    expect(statements).toMatch(/ADD COLUMN IF NOT EXISTS peaks SMALLINT\[\]/);
    expect(statements).not.toMatch(/peaks SMALLINT\[\] NOT NULL/);
  });

  it('drops the old signature before recreating, because an argument was added', () => {
    // CREATE OR REPLACE cannot change an argument list, and two live signatures would let a send
    // silently keep taking the old path.
    expect(statements).toMatch(/DROP FUNCTION IF EXISTS public\.socialu_send_voice\(UUID, BIGINT, TEXT, TEXT, BIGINT, BIGINT\);/);
    expect(statements).toMatch(/p_peaks SMALLINT\[\] DEFAULT NULL\)/);
  });

  it('drops a bad shape rather than refusing the recording', () => {
    expect(statements).toMatch(/shape := CASE/);
    expect(statements).toMatch(/v < 0 OR v > 100/);
    expect(statements).not.toMatch(/RAISE EXCEPTION[^;]*peaks/i);
  });

  it('keeps the function server-only under its new signature', () => {
    expect(statements).toMatch(/REVOKE ALL ON FUNCTION public\.socialu_send_voice\(UUID, BIGINT, TEXT, TEXT, BIGINT, BIGINT, SMALLINT\[\]\) FROM PUBLIC, anon, authenticated;/);
    expect(statements).toMatch(/GRANT EXECUTE ON FUNCTION public\.socialu_send_voice\(UUID, BIGINT, TEXT, TEXT, BIGINT, BIGINT, SMALLINT\[\]\) TO service_role;/);
  });

  it('patches the history rather than restating it', () => {
    expect(statements).toMatch(/pg_get_functiondef/);
    expect(statements).toMatch(/RAISE EXCEPTION 'SRS-215\.15: socialu_conversation_messages no longer maps/);
  });
});
