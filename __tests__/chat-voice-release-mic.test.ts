import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { releaseMicrophone } from '../lib/chat-voice';

// SRS-215.8 (#1555): release the microphone when a recording ends, is discarded, or the student leaves
// the conversation.
//
// MediaRecorder and MediaStream do not exist under vitest's node environment, so the split is: the
// decision about WHAT releasing means is a pure function and runs here for real, against fakes shaped
// like the browser's objects; WHERE it is called from is read out of the component's source.

type StopLog = string[];

function fakeTrack(log: StopLog, name: string, throws = false) {
  return { stop() { log.push(name); if (throws) throw new Error(`${name} refused`); } };
}

function fakeStream(log: StopLog, ...tracks: { stop(): void }[]) {
  return { getTracks: () => tracks, log };
}

function fakeRecorder(log: StopLog, state = 'recording', throws = false) {
  const recorder = {
    state,
    ondataavailable: (() => {}) as unknown,
    onstop: (() => {}) as unknown,
    // What the handlers looked like at the moment stop() was called. Detaching them afterwards would
    // be no use: stop() fires onstop asynchronously, so the handler that matters is this one.
    sawOnStop: 'never stopped' as unknown,
    stop() {
      log.push('recorder');
      recorder.sawOnStop = recorder.onstop;
      recorder.state = 'inactive';
      if (throws) throw new Error('already stopping');
    },
  };
  return recorder;
}

describe('SRS-215.8 what releasing the microphone does', () => {
  it('stops every track on the stream', () => {
    const log: StopLog = [];
    const stream = fakeStream(log, fakeTrack(log, 'audio-1'), fakeTrack(log, 'audio-2'));
    const done = releaseMicrophone(null, stream);
    expect(log).toEqual(['audio-1', 'audio-2']);
    expect(done.tracksStopped).toBe(2);
  });

  it('stops a recorder that is still running', () => {
    const log: StopLog = [];
    const done = releaseMicrophone(fakeRecorder(log), fakeStream(log, fakeTrack(log, 'audio')));
    expect(done.recorderStopped).toBe(true);
    expect(log).toEqual(['recorder', 'audio']);
  });

  it('leaves a recorder that has already stopped alone', () => {
    // Unmount runs after the Close button has already released. Calling stop() on an inactive
    // MediaRecorder throws, so asking first is what makes this safe to call twice.
    const log: StopLog = [];
    const done = releaseMicrophone(fakeRecorder(log, 'inactive'), fakeStream(log, fakeTrack(log, 'audio')));
    expect(done.recorderStopped).toBe(false);
    expect(log).toEqual(['audio']);
  });

  it('releases twice without throwing, and stops the recorder only once', () => {
    const log: StopLog = [];
    const recorder = fakeRecorder(log);
    const stream = fakeStream(log, fakeTrack(log, 'audio'));
    expect(releaseMicrophone(recorder, stream).recorderStopped).toBe(true);
    expect(releaseMicrophone(recorder, stream).recorderStopped).toBe(false);
    expect(log.filter((entry) => entry === 'recorder')).toHaveLength(1);
  });
});

describe('SRS-215.8 a discarded recording must not come back', () => {
  it('takes the handlers off before stopping, not after', () => {
    // The whole point. stop() fires onstop asynchronously; a discard that stopped the recorder with
    // its handlers attached would hand the composer the recording the student just threw away.
    const log: StopLog = [];
    const recorder = fakeRecorder(log);
    releaseMicrophone(recorder, null);
    expect(recorder.sawOnStop, 'onstop was still attached when stop() was called').toBeNull();
    expect(recorder.ondataavailable).toBeNull();
    expect(recorder.onstop).toBeNull();
  });

  it('keeps the handlers when the recording is being handed back', () => {
    // The other path: the student pressed Stop, and the file is the entire point of it.
    const log: StopLog = [];
    const recorder = fakeRecorder(log);
    const onstop = recorder.onstop;
    releaseMicrophone(recorder, null, { handBack: true });
    expect(recorder.onstop).toBe(onstop);
    expect(recorder.ondataavailable).not.toBeNull();
  });
});

describe('SRS-215.8 the microphone goes out even when something else fails', () => {
  it('stops the tracks when the recorder refuses to stop', () => {
    // The recorder throwing is survivable. A microphone left live is what the student can see.
    const log: StopLog = [];
    const done = releaseMicrophone(fakeRecorder(log, 'recording', true), fakeStream(log, fakeTrack(log, 'audio')));
    expect(log).toContain('audio');
    expect(done.tracksStopped).toBe(1);
    expect(done.recorderStopped).toBe(false);
  });

  it('stops the rest of the tracks when one of them refuses', () => {
    const log: StopLog = [];
    const stream = fakeStream(log, fakeTrack(log, 'bad', true), fakeTrack(log, 'good'));
    const done = releaseMicrophone(null, stream);
    expect(log).toEqual(['bad', 'good']);
    expect(done.tracksStopped).toBe(1);
  });

  it('is safe with nothing to release', () => {
    expect(() => releaseMicrophone(null, null)).not.toThrow();
    expect(releaseMicrophone(null, null)).toEqual({ recorderStopped: false, tracksStopped: 0 });
    expect(releaseMicrophone(undefined, { getTracks: () => [] })).toEqual({ recorderStopped: false, tracksStopped: 0 });
  });
});

// Normalised to LF first: this repository checks out CRLF on Windows, and a slice that silently found
// nothing would turn every assertion below into one that cannot fail.
const source = readFileSync(process.cwd() + '/app/messages/message-recorder.tsx', 'utf8').replace(/\r\n/g, '\n');

function block(startsWith: string): string {
  const lines = source.split('\n');
  const first = lines.findIndex((line) => line.trim().startsWith(startsWith));
  expect(first, `no block starting ${startsWith}`).toBeGreaterThan(-1);
  const indent = ' '.repeat(lines[first].length - lines[first].trimStart().length);
  const end = lines.findIndex((line, at) => at > first && line === `${indent}}`);
  expect(end, `block starting ${startsWith} never closes`).toBeGreaterThan(first);
  return lines.slice(first, end + 1).join('\n');
}

const effect = source.slice(source.indexOf('let canceled = false;'), source.indexOf('}, []);'));
const cleanup = effect.slice(effect.indexOf('return () => {'));
const discard = block('function discard()');

describe('SRS-215.8 where the recorder releases from', () => {
  it('opens the microphone from an effect that depends on nothing', () => {
    // With [onRecorded] here, and the composer passing it inline, typing one character into the
    // message box tore the recorder down and opened the microphone again. SRS-215.2 later added a
    // second effect for the timer, so this names the guarantee rather than counting the effects:
    // the FIRST list -- the microphone's -- is empty, and no list anywhere holds a callback prop.
    const lists = [...source.matchAll(/\}, \[([^\]]*)\]\);/g)].map((match) => match[1]);
    expect(lists.length, 'the microphone effect was not found').toBeGreaterThan(0);
    expect(lists[0], 'the effect that opens the microphone must depend on nothing').toBe('');
    for (const list of lists) {
      expect(list, 'no effect may depend on a callback the composer passes inline').not.toMatch(/onRecorded|onClose/);
    }
  });

  it('reaches the callbacks through a ref rather than through the props', () => {
    expect(source).toContain('const handlers = useRef({ onRecorded, onClose });');
    expect(source).toContain('handlers.current.onRecorded(');
    // SRS-215.7 moved the hand-back out of the effect and into keep(), so this asserts the thing that
    // actually matters: nothing inside the microphone effect may close over either prop, because that
    // is what used to drag them into its dependency list.
    const withoutRef = effect.split('handlers.current').join('');
    expect(withoutRef, 'the effect must not close over the onRecorded prop').not.toContain('onRecorded');
    expect(withoutRef, 'nor over onClose').not.toContain('onClose');
  });

  it('releases when the student leaves the conversation, handing nothing back', () => {
    expect(cleanup).toContain('releaseMicrophone(recorder.current, stream.current);');
    expect(cleanup, 'leaving is not finishing').not.toContain('handBack');
  });

  it('releases when the recording is discarded, rather than waiting for unmount', () => {
    // Unmount used to cover this. It stopped covering it when SRS-215.7 kept the panel mounted after
    // a stop, which is exactly the case this was written in anticipation of.
    expect(discard).toContain('releaseMicrophone(recorder.current, stream.current);');
    expect(discard).toContain('handlers.current.onClose();');
    // Both the Discard control and the Close control run it: they are the same act under two names.
    expect(source).toMatch(/\{ stop, keep, discard, close: discard \}/);
  });

  it('hands back on exactly one path, the recording that ended', () => {
    const handBacks = [...source.matchAll(/handBack: true/g)];
    expect(handBacks).toHaveLength(1);
    const onstop = source.slice(source.indexOf('media.onstop = () => {'), source.indexOf('media.start();'));
    expect(onstop).toContain('handBack: true');
  });

  it('releases the stream that arrives after the recorder was closed', () => {
    expect(effect).toContain('if (canceled) { releaseMicrophone(null, microphone); return; }');
  });

  it('keeps no second way of releasing', () => {
    // The four call sites this card replaced each stopped tracks their own way.
    expect(source, 'releasing belongs in lib/chat-voice.ts, once').not.toContain('stopStream');
    expect(source).not.toMatch(/getTracks\(\)/);
  });
});
