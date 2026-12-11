import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  UPLOAD_TIMEOUT_MS,
  uploadWithTimeout,
} from '../lib/chat-upload-timeout';
import { PHOTO_SEND_FAILED, PHOTO_SEND_TIMED_OUT } from '../lib/chat-photo';
import { GIF_SEND_FAILED, GIF_SEND_TIMED_OUT } from '../lib/chat-gif';

// SRS-NFR-29 (#1648): an uploaded photo or GIF that has not finished within five seconds is marked failed.
//
// These run the helper rather than read it: a fake fetch that never settles, fake timers, and assertions
// about what the caller is left holding. The source-contract block at the end is only there for the two
// paths NFR-29 deliberately does NOT cover -- a later edit that quietly gives them a five-second abort
// should fail a test rather than ship.

const TIMED_OUT = 'took too long';

/** A fetch that never answers, so only the timeout can end the wait. */
const hangs: typeof fetch = (_url, init) =>
  new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
  });

/** A fetch that answers at once with a given status. */
const answers = (status = 201): typeof fetch =>
  (async () => new Response('{}', { status })) as unknown as typeof fetch;

afterEach(() => {
  vi.useRealTimers();
});

describe('SRS-NFR-29 the five seconds', () => {
  it('is five seconds, not some other number', () => {
    expect(UPLOAD_TIMEOUT_MS).toBe(5000);
  });

  it('fails the upload once five seconds have passed', async () => {
    vi.useFakeTimers();
    const attempt = uploadWithTimeout('/photos', { method: 'POST' }, TIMED_OUT, undefined, hangs);
    const settled = attempt.then(
      () => 'resolved',
      (err: Error) => err.message,
    );
    await vi.advanceTimersByTimeAsync(4999);
    expect(await Promise.race([settled, Promise.resolve('still waiting')])).toBe('still waiting');
    await vi.advanceTimersByTimeAsync(1);
    expect(await settled).toBe(TIMED_OUT);
  });

  it('aborts the request, so the browser stops sending the file', async () => {
    vi.useFakeTimers();
    let seen: AbortSignal | undefined;
    const capture: typeof fetch = (_url, init) => {
      seen = init?.signal ?? undefined;
      return hangs(_url, init);
    };
    const attempt = uploadWithTimeout('/gifs', { method: 'POST' }, TIMED_OUT, undefined, capture);
    const settled = attempt.catch((err: Error) => err.message);
    expect(seen?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(UPLOAD_TIMEOUT_MS);
    expect(seen?.aborted).toBe(true);
    expect(await settled).toBe(TIMED_OUT);
  });

  it('keeps the request it was given -- method, headers and body all survive', async () => {
    const body = new Uint8Array([1, 2, 3]);
    let seen: RequestInit | undefined;
    const capture: typeof fetch = async (_url, init) => {
      seen = init;
      return new Response('{}', { status: 201 });
    };
    await uploadWithTimeout('/photos', { method: 'POST', headers: { a: 'b' }, body }, TIMED_OUT, undefined, capture);
    expect(seen?.method).toBe('POST');
    expect(seen?.headers).toEqual({ a: 'b' });
    expect(seen?.body).toBe(body);
    expect(seen?.signal).toBeInstanceOf(AbortSignal);
  });
});

describe('SRS-NFR-29 what it does not break', () => {
  it('returns the response untouched when the server answers in time', async () => {
    const response = await uploadWithTimeout('/photos', { method: 'POST' }, TIMED_OUT, undefined, answers(201));
    expect(response.status).toBe(201);
  });

  it('does not abort after a send that worked', async () => {
    vi.useFakeTimers();
    let seen: AbortSignal | undefined;
    const capture: typeof fetch = async (_url, init) => {
      seen = init?.signal ?? undefined;
      return new Response('{}', { status: 201 });
    };
    await uploadWithTimeout('/photos', { method: 'POST' }, TIMED_OUT, undefined, capture);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(seen?.aborted).toBe(false);
  });

  it('leaves a real failure wearing its own words', async () => {
    const refused: typeof fetch = async () => {
      throw new Error('That file is not a GIF. Choose it again.');
    };
    await expect(uploadWithTimeout('/gifs', { method: 'POST' }, TIMED_OUT, undefined, refused))
      .rejects.toThrow('That file is not a GIF. Choose it again.');
  });

  it('does not dress up an abort that came from somewhere else', async () => {
    // A page that navigates away aborts its own requests. That is not a timeout and must not claim to be.
    const elsewhere: typeof fetch = async () => {
      throw new DOMException('Aborted', 'AbortError');
    };
    await expect(uploadWithTimeout('/photos', { method: 'POST' }, TIMED_OUT, undefined, elsewhere))
      .rejects.toThrow('Aborted');
  });

  it('honours a different budget when one is given', async () => {
    vi.useFakeTimers();
    const settled = uploadWithTimeout('/photos', { method: 'POST' }, TIMED_OUT, 50, hangs)
      .catch((err: Error) => err.message);
    await vi.advanceTimersByTimeAsync(50);
    expect(await settled).toBe(TIMED_OUT);
  });
});

describe('SRS-NFR-29 what the student is told', () => {
  it('says the time ran out, not that the file was wrong', () => {
    for (const message of [PHOTO_SEND_TIMED_OUT, GIF_SEND_TIMED_OUT]) {
      expect(message).toMatch(/too long/);
      expect(message).toMatch(/not sent/);
      expect(message).toMatch(/try again/i);
    }
  });

  it('is not the same message as a refusal, so the two cases stay apart', () => {
    expect(PHOTO_SEND_TIMED_OUT).not.toBe(PHOTO_SEND_FAILED);
    expect(GIF_SEND_TIMED_OUT).not.toBe(GIF_SEND_FAILED);
    expect(PHOTO_SEND_TIMED_OUT).not.toBe(GIF_SEND_TIMED_OUT);
  });

  it('names the thing that did not go', () => {
    expect(PHOTO_SEND_TIMED_OUT).toMatch(/photo/);
    expect(GIF_SEND_TIMED_OUT).toMatch(/GIF/);
  });
});

describe('SRS-NFR-29 where the timeout is wired, and where it is not', () => {
  const page = readFileSync(process.cwd() + '/app/messages/[conversationId]/page.tsx', 'utf8');

  /** The body of one send function, so a test can say which upload it is talking about. */
  function sendBody(name: string): string {
    const start = page.indexOf(`async function ${name}(`);
    if (start < 0) throw new Error(`${name} is not in the conversation page`);
    const end = page.indexOf('\n  }', start);
    if (end < 0) throw new Error(`${name} is never closed`);
    return page.slice(start, end);
  }

  it('covers the photo upload', () => {
    const body = sendBody('sendPhoto');
    expect(body).toContain('uploadWithTimeout(');
    expect(body).toContain('PHOTO_SEND_TIMED_OUT');
    expect(body).not.toMatch(/await fetch\(/);
  });

  it('covers the GIF upload', () => {
    const body = sendBody('sendGif');
    expect(body).toContain('uploadWithTimeout(');
    expect(body).toContain('GIF_SEND_TIMED_OUT');
    expect(body).not.toMatch(/await fetch\(/);
  });

  it('leaves the pasted GIF link alone, because the server owns that clock', () => {
    // lib/chat-gif-link-server.ts gives itself 8 seconds to fetch the address. A five-second abort in the
    // browser would cut off a fetch the server is still allowed to be making.
    const body = sendBody('sendGifLink');
    expect(body).toMatch(/await fetch\(/);
    expect(body).not.toContain('uploadWithTimeout(');
  });

  it('leaves a voice recording alone, because it cannot be made again', () => {
    const body = sendBody('sendVoice');
    expect(body).toMatch(/await fetch\(/);
    expect(body).not.toContain('uploadWithTimeout(');
  });

  it('keeps the chosen file for another attempt rather than clearing it (SRS-NFR-30)', () => {
    // clearPhoto / clearGif must stay after the response, not in the catch or the finally.
    for (const [name, clear] of [['sendPhoto', 'clearPhoto()'], ['sendGif', 'clearGif()']] as const) {
      const body = sendBody(name);
      expect(body).toContain(clear);
      expect(body.indexOf(clear)).toBeGreaterThan(body.indexOf('uploadWithTimeout('));
      expect(body.slice(body.indexOf('} catch'))).not.toContain(clear);
    }
  });
});
