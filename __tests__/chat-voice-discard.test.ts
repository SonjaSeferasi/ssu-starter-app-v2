import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type RecorderAction, recorderActions } from '../lib/chat-voice';

// SRS-215.7 (#1554): discard a recording without sending it.
//
// The clause is an invariant about the recorder's controls rather than a single screen, so the controls
// are chosen by a function and the invariant is asserted across every state the recorder can be in --
// not read off one of them and hoped about for the rest.

const EVERY_STATE = [false, true].flatMap((recording) =>
  [false, true].flatMap((pending) =>
    [false, true].map((failed) => ({ recording, pending, failed }))));

const describeState = (s: { recording: boolean; pending: boolean; failed: boolean }) =>
  `recording=${s.recording} pending=${s.pending} failed=${s.failed}`;

describe('SRS-215.7 what the recorder offers', () => {
  it('offers Stop and Discard while a recording is running', () => {
    expect(recorderActions({ recording: true, pending: false, failed: false })).toEqual(['stop', 'discard']);
  });

  it('offers Keep it and Discard once one is waiting', () => {
    expect(recorderActions({ recording: false, pending: true, failed: false })).toEqual(['keep', 'discard']);
  });

  it('offers only Close while the microphone is still opening', () => {
    expect(recorderActions({ recording: false, pending: false, failed: false })).toEqual(['close']);
  });

  it('offers only Close when it failed, because there is nothing to throw away', () => {
    expect(recorderActions({ recording: false, pending: false, failed: true })).toEqual(['close']);
  });

  it('will not offer to keep a recording that was refused', () => {
    // The two cannot both be true as the component is written -- an oversized recording returns before
    // it becomes pending. If a later edit makes them overlap, Keep it must not be the thing that wins.
    expect(recorderActions({ recording: false, pending: true, failed: true })).toEqual(['close']);
  });
});

describe('SRS-215.7 the invariant, across every state', () => {
  it('offers a discard exactly when there is something to discard', () => {
    for (const state of EVERY_STATE) {
      const offered = recorderActions(state).includes('discard');
      const hasSomething = !state.failed && (state.recording || state.pending);
      expect(offered,describeState(state)).toBe(hasSomething);
    }
  });

  it('offers Keep it only when a recording is actually waiting', () => {
    for (const state of EVERY_STATE) {
      if (recorderActions(state).includes('keep')) {
        expect(state.pending,describeState(state)).toBe(true);
        expect(state.failed,describeState(state)).toBe(false);
      }
    }
  });

  it('offers Stop only while one is running', () => {
    for (const state of EVERY_STATE) {
      if (recorderActions(state).includes('stop')) expect(state.recording,describeState(state)).toBe(true);
    }
  });

  it('never leaves the panel with no way out', () => {
    for (const state of EVERY_STATE) {
      const actions = recorderActions(state);
      expect(actions.length,describeState(state)).toBeGreaterThan(0);
      const leaves: RecorderAction[] = ['discard', 'close', 'keep'];
      expect(actions.some((a) => leaves.includes(a)),describeState(state)).toBe(true);
    }
  });

  it('never offers the same control twice', () => {
    for (const state of EVERY_STATE) {
      const actions = recorderActions(state);
      expect(new Set(actions).size,describeState(state)).toBe(actions.length);
    }
  });
});

// Normalised to LF first: this repository checks out CRLF on Windows, and a slice that silently found
// nothing would turn every assertion below into one that cannot fail.
const source = readFileSync(process.cwd() + '/app/messages/message-recorder.tsx', 'utf8').replace(/\r\n/g, '\n');
const page = readFileSync(process.cwd() + '/app/messages/[conversationId]/page.tsx', 'utf8').replace(/\r\n/g, '\n');

function block(startsWith: string): string {
  const lines = source.split('\n');
  const first = lines.findIndex((line) => line.trim().startsWith(startsWith));
  expect(first, `no block starting ${startsWith}`).toBeGreaterThan(-1);
  const indent = ' '.repeat(lines[first].length - lines[first].trimStart().length);
  const end = lines.findIndex((line, at) => at > first && line === `${indent}}`);
  expect(end, `block starting ${startsWith} never closes`).toBeGreaterThan(first);
  return lines.slice(first, end + 1).join('\n');
}

const discard = block('function discard()');
const keep = block('function keep()');
const onstop = source.slice(source.indexOf('media.onstop = () => {'), source.indexOf('media.start();'));

describe('SRS-215.7 discarding reaches the composer with nothing', () => {
  it('never hands a file back from the discard path', () => {
    // The whole clause in one assertion.
    expect(discard, 'a discard must not call onRecorded by any route').not.toContain('onRecorded');
    expect(discard).toContain('handlers.current.onClose();');
  });

  it('drops the recording and the chunks it was built from', () => {
    expect(discard).toContain('setPending(null);');
    expect(discard).toContain('chunks.current = [];');
  });

  it('hands a file back from exactly one place, and only when one is waiting', () => {
    // Guarded on `pending`, so nothing is handed back when nothing is waiting. The arguments after it
    // are not this card's business -- SRS-215.13 added the duration -- so they are left unnamed here.
    expect(keep).toMatch(/if \(pending\) handlers\.current\.onRecorded\(pending\b/);
    const handBacks = [...source.matchAll(/handlers\.current\.onRecorded\(/g)];
    expect(handBacks, 'one hand-back, in keep()').toHaveLength(1);
  });

  it('makes every finished recording wait for the decision', () => {
    // Before this card, Stop handed the file straight over and the panel vanished.
    expect(onstop).toContain('setPending(file);');
    expect(onstop, 'nothing leaves onstop for the composer any more').not.toContain('onRecorded');
  });

  it('draws its controls from recorderActions rather than from conditions in the markup', () => {
    expect(source).toContain('const actions = recorderActions({ recording, pending: Boolean(pending), failed: Boolean(error) });');
    expect(source).toContain('actions.map((action) =>');
  });

  it('says Discard rather than Close when there is a recording to lose', () => {
    expect(source).toContain("discard: 'Discard',");
    expect(source).toContain("close: 'Close',");
  });

  it('leaves the composer its own Remove, for a recording already accepted', () => {
    // Two different moments: this card is the decision before the composer sees it, and Remove is the
    // decision after. Removing one would not justify removing the other.
    expect(page).toContain('onClick={() => setVoice(null)}>Remove</button>');
  });
});
