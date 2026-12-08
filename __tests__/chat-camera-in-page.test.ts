import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CAMERA_FALLBACK, cameraError } from '../lib/chat-camera';

// SRS-201.22 (#1543): take the photo inside Chat. SRS-201.6's <input capture="environment"> is a hint only
// a phone acts on -- a laptop ignores it and opens a file picker, so on a laptop "Take a photo" could not
// take one. getUserMedia cannot run under vitest's node environment, so what it DOES is read from the
// source; what it SAYS is a pure function and is exercised for real below.
const root = process.cwd();
const camera = readFileSync(root + '/app/messages/message-camera.tsx', 'utf8');
const page = readFileSync(root + '/app/messages/[conversationId]/page.tsx', 'utf8');

describe('SRS-201.22 what the student is told when no camera opens', () => {
  const refusals = [
    ['NotAllowedError', /blocked/i],
    ['SecurityError', /blocked/i],
    ['NotFoundError', /no camera was found/i],
    ['OverconstrainedError', /no camera was found/i],
    ['NotReadableError', /could not start/i],
    ['AbortError', /could not start/i],
  ] as const;

  for (const [name, says] of refusals) {
    it(`explains ${name}`, () => {
      const error = new Error('x');
      error.name = name;
      expect(cameraError(error)).toMatch(says);
    });
  }

  it('still says something useful for an error it does not recognise', () => {
    expect(cameraError(new Error('something else'))).toMatch(/could not start/i);
    expect(cameraError('not an error at all')).toMatch(/could not start/i);
    expect(cameraError(undefined)).toMatch(/could not start/i);
  });

  it('always names the way out, so no message leaves the student on a dead control', () => {
    const everyCase = [...refusals.map(([name]) => { const e = new Error('x'); e.name = name; return e; }),
      new Error('unknown'), 'nonsense', null, undefined];
    for (const cause of everyCase) {
      expect(cameraError(cause), String(cause)).toContain(CAMERA_FALLBACK);
    }
  });
});

describe('SRS-201.22 the camera a laptop can actually open', () => {
  it('asks for the rear camera as a preference, never as a requirement', () => {
    // 'exact' would fail outright on a laptop, which has no environment-facing camera. 'ideal' falls back
    // to the built-in webcam -- the entire point of this card.
    expect(camera).toContain("facingMode: { ideal: 'environment' }");
    expect(camera, "'exact' would refuse to open on a laptop").not.toContain("facingMode: { exact:");
  });

  it('asks for no microphone', () => {
    expect(camera).toContain('audio: false');
  });
});

describe('SRS-201.22 the camera is released every way out', () => {
  it('stops the tracks on unmount, on capture, and when a late stream arrives', () => {
    // Three separate paths, and the easy one to forget is the third: closing the camera while the
    // permission prompt is still open leaves a stream with nothing on screen and the light on.
    expect(camera.split('stopStream(').length - 1).toBeGreaterThanOrEqual(4);
    expect(camera).toContain('if (canceled || !preview) { stopStream(camera); return; }');
    expect(camera).toContain('preview.srcObject = null;');
  });

  it('releases the camera before handing the photo over, not after', () => {
    const capture = camera.slice(camera.indexOf('async function capture()'));
    expect(capture.indexOf('stopStream(stream.current)')).toBeLessThan(capture.indexOf('onCapture(file)'));
  });
});

describe('SRS-201.22 a captured frame is judged like any other photo', () => {
  it('takes the size limit from the composer rather than restating it', () => {
    // A second copy of the limit is a second thing to keep in step.
    expect(camera).toContain("import { PHOTO_MAX_BYTES } from '../../lib/chat-photo'");
    expect(camera).not.toMatch(/15_?000_?000/);
  });

  it('refuses a frame it cannot fit instead of sending it on to be refused', () => {
    expect(camera).toContain('photo.size > PHOTO_MAX_BYTES');
    expect(camera).toMatch(/JPEG_QUALITIES\s*=\s*\[/);
  });

  it('produces one of the formats a conversation accepts', () => {
    expect(camera).toContain("'image/jpeg'");
  });
});

describe('SRS-201.22 the composer', () => {
  it('opens the in-page camera when the browser has one', () => {
    expect(page).toContain("if (typeof navigator.mediaDevices?.getUserMedia === 'function') { setCameraOpen(true); return; }");
  });

  it('falls back to the capture input rather than dead-ending', () => {
    // SRS-201.6 is kept as the way out, not removed.
    expect(page).toContain('cameraInput.current?.click();');
    expect(page).toContain('capture="environment"');
  });

  it('sends a captured frame through the same review as a chosen file', () => {
    expect(page).toContain('onCapture={(photo) => { setCameraOpen(false); reviewPhoto([photo]); }}');
  });

  it('closes the camera when the photo has been taken', () => {
    const mount = page.slice(page.indexOf('<MessageCamera'));
    expect(mount).toContain('onClose={() => setCameraOpen(false)}');
  });
});
