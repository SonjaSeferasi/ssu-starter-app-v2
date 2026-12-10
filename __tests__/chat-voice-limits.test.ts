import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  VOICE_FALLBACK, VOICE_MAX_BYTES, VOICE_MAX_LABEL, VOICE_MAX_SECONDS,
  formatElapsed, limitMessage, oversized, reachedDurationLimit,
} from '../lib/chat-voice';

// SRS-215.2 (#1549): show how long a recording has been running, and refuse one that is too long or too
// large, telling the student which. Absorbs the former SRS-215.6.
//
// The judgements are pure and run here for real. Where they are called from is read out of the
// component, because MediaRecorder does not exist under vitest's node environment.

describe('SRS-215.2 the clock', () => {
  it('reads m:ss, floored', () => {
    expect(formatElapsed(0)).toBe('0:00');
    expect(formatElapsed(999), 'a timer that rounds up shows 0:01 before a second has passed').toBe('0:00');
    expect(formatElapsed(1000)).toBe('0:01');
    expect(formatElapsed(7400)).toBe('0:07');
  });

  it('pads the seconds, so the number never reads 1:7', () => {
    expect(formatElapsed(67_000)).toBe('1:07');
    expect(formatElapsed(60_000)).toBe('1:00');
  });

  it('crosses a minute where a minute is', () => {
    expect(formatElapsed(59_999)).toBe('0:59');
    expect(formatElapsed(60_000)).toBe('1:00');
    expect(formatElapsed(119_999)).toBe('1:59');
    expect(formatElapsed(120_000)).toBe('2:00');
  });

  it('keeps counting minutes rather than rolling over at an hour', () => {
    // A clock that read 0:03 after an hour would be worse than no clock.
    expect(formatElapsed(600_000)).toBe('10:00');
    expect(formatElapsed(3_600_000)).toBe('60:00');
    expect(formatElapsed(3_723_000)).toBe('62:03');
  });

  it('never shows a negative, however the clocks disagree', () => {
    // Date.now() can go backwards across a system clock change mid-recording.
    expect(formatElapsed(-1)).toBe('0:00');
    expect(formatElapsed(-90_000)).toBe('0:00');
  });

  it('labels the limit with the same function that draws the clock', () => {
    expect(VOICE_MAX_LABEL).toBe(formatElapsed(VOICE_MAX_SECONDS * 1000));
    expect(VOICE_MAX_LABEL).toBe('2:00');
  });
});

describe('SRS-215.2 the duration limit', () => {
  it('has not been reached one millisecond before it', () => {
    expect(reachedDurationLimit(VOICE_MAX_SECONDS * 1000 - 1)).toBe(false);
  });

  it('is reached exactly on it, and stays reached', () => {
    expect(reachedDurationLimit(VOICE_MAX_SECONDS * 1000)).toBe(true);
    expect(reachedDurationLimit(VOICE_MAX_SECONDS * 1000 + 5_000)).toBe(true);
  });

  it('is nowhere near reached at the start', () => {
    expect(reachedDurationLimit(0)).toBe(false);
    expect(reachedDurationLimit(-1000)).toBe(false);
  });

  it('takes a limit, so a different cap can be tested rather than assumed', () => {
    expect(reachedDurationLimit(9_999, 10)).toBe(false);
    expect(reachedDurationLimit(10_000, 10)).toBe(true);
  });
});

describe('SRS-215.2 the size limit', () => {
  it('permits a recording of exactly the ceiling', () => {
    // The policy row permits max_bytes. Refusing it here would refuse something the database accepts.
    expect(oversized(VOICE_MAX_BYTES)).toBe(false);
    expect(oversized(VOICE_MAX_BYTES - 1)).toBe(false);
  });

  it('refuses one byte more', () => {
    expect(oversized(VOICE_MAX_BYTES + 1)).toBe(true);
  });

  it('permits an empty one, which is a different complaint', () => {
    expect(oversized(0)).toBe(false);
  });

  it('matches the ceiling SRS-215.1 seeded, read out of the migration', () => {
    // The assertion that stops the two drifting apart. If someone raises max_bytes in a later
    // migration and not here, the recorder would start refusing recordings the database would take.
    const migration = readFileSync(process.cwd() + '/supabase/migrations/20261207120000_chat_voice_storage_policy.sql', 'utf8');
    const seeded = [...migration.matchAll(/\('chat_voice',\s*'audio\/[a-z0-9]+',\s*(\d+)\)/g)].map((m) => Number(m[1]));
    expect(seeded, 'SRS-215.1 seeds three rows').toHaveLength(3);
    for (const bytes of seeded) expect(bytes).toBe(VOICE_MAX_BYTES);
  });
});

describe('SRS-215.2 saying which limit it was', () => {
  it('names the duration, and what the recording is still good for', () => {
    const said = limitMessage('duration');
    expect(said).toContain(VOICE_MAX_LABEL);
    expect(said, 'the recording is usable -- the student chooses').toMatch(/keep it/i);
    expect(said).toMatch(/shorter/i);
  });

  it('names the size in a unit a student reads, and what to do instead', () => {
    const said = limitMessage('size');
    expect(said).toMatch(/10 MB/);
    expect(said).toMatch(/shorter/i);
    expect(said, 'a refused recording leaves typing as the only way through').toContain(VOICE_FALLBACK);
  });

  it('says something different for each, which is the whole clause', () => {
    expect(limitMessage('duration')).not.toBe(limitMessage('size'));
  });
});

// Normalised to LF first: this repository checks out CRLF on Windows, and a slice that silently found
// nothing would turn every assertion below into one that cannot fail.
const source = readFileSync(process.cwd() + '/app/messages/message-recorder.tsx', 'utf8').replace(/\r\n/g, '\n');
const timer = source.slice(source.indexOf('if (!recording) return;'), source.indexOf('}, [recording]);'));
const onstop = source.slice(source.indexOf('media.onstop = () => {'), source.indexOf('media.start();'));

describe('SRS-215.2 where the limits are enforced', () => {
  it('counts from a timestamp, never from ticks', () => {
    // A background tab throttles setInterval to once a second or worse. A counted clock would
    // under-report the length of exactly the recording this limit exists to stop.
    expect(timer.length, 'the timer effect was not found').toBeGreaterThan(100);
    expect(timer).toContain('Date.now() - began');
    expect(timer, 'no accumulating counter may stand in for the clock').not.toMatch(/\+=|\+\+/);
  });

  it('clears its interval', () => {
    expect(timer).toContain('setInterval(tick, 200)');
    expect(timer).toContain('clearInterval(timer)');
  });

  it('ticks once immediately, so the clock does not sit at 0:00 for a fifth of a second', () => {
    expect(timer).toMatch(/tick\(\);\s*\n\s*const timer = setInterval/);
  });

  it('leaves the microphone effect depending on nothing', () => {
    const lists = [...source.matchAll(/\}, \[([^\]]*)\]\);/g)].map((match) => match[1]);
    expect(lists[0], 'the effect that opens the microphone must depend on nothing').toBe('');
    for (const list of lists) {
      expect(list, 'no effect may depend on a callback the composer passes inline').not.toMatch(/onRecorded|onClose/);
    }
  });

  it('stops the recorder at the limit rather than refusing the recording afterwards', () => {
    // "Refuse a recording longer than the permitted duration" is met by never producing one.
    expect(timer).toContain('stoppedByLimit.current = true;');
    expect(timer.indexOf('stoppedByLimit.current = true'))
      .toBeLessThan(timer.indexOf('recorder.current.stop()'));
  });

  it('judges the size before the recording can be kept', () => {
    // SRS-215.7 made every finished recording wait for a decision, so the thing that must not happen
    // before the size check is setPending, not the hand-back.
    expect(onstop).toContain('oversized(recorded.size)');
    expect(onstop.indexOf('oversized(recorded.size)'))
      .toBeLessThan(onstop.indexOf('setPending(file)'));
    expect(onstop, 'an oversized recording returns rather than becoming keepable')
      .toMatch(/oversized\(recorded\.size\)\) \{ setError\(limitMessage\('size'\)\); return; \}/);
  });

  it('keeps the panel up when the limit cut the recording, because that is how the student is told', () => {
    expect(onstop).toContain("setNote(limitMessage('duration'))");
    // The Keep it control is drawn by SRS-215.7's recorderActions from the pending recording, and
    // keep() is the only code in this component that hands a file to the composer.
    // The guarantee rather than the call's exact shape: keep() hands the pending recording back, and
    // only when there is one. SRS-215.13 added the duration as a second argument, which changes the
    // line without changing any of that.
    expect(source).toMatch(/function keep\(\) \{\s*\n\s*if \(pending\) handlers\.current\.onRecorded\(pending\b/);
    expect(source).toContain("keep: 'Keep it'");
  });

  it('hides the ticking number from assistive technology, and names the limit once instead', () => {
    // It lives inside a role="status"; a status that changes five times a second is unusable.
    expect(source).toMatch(/recordingTime[^>]*aria-hidden="true"/);
    expect(source).toContain('Limit {VOICE_MAX_LABEL}');
  });
});
