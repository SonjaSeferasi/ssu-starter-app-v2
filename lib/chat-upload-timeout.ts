// SRS-NFR-29: "When an uploaded photo or GIF has not successfully completed sending within 5 seconds after
// the upload begins, the system shall mark the media upload as failed."
//
// Until #1648 nothing in Chat enforced this. The photo and GIF sends called fetch with no AbortController
// and no signal, so a stalled upload waited for as long as the network took -- the requirement existed only
// in the SRS. This is the five seconds, in one place, so the two upload paths cannot drift apart.
//
// What counts as an upload here, and what does not:
//
//   * POST /photos and POST /gifs  -- the student's own bytes leave the browser. These get the timeout.
//   * POST /gif-links              -- the student sends an address, not a file. The server then fetches it
//                                     with its own budget (TIMEOUT_MS = 8000 in lib/chat-gif-link-server.ts),
//                                     so a five-second abort here would cut off a fetch the server is still
//                                     entitled to be making. NFR-29 is written "after the upload begins";
//                                     no upload begins in the browser on that path.
//   * POST /voice                  -- UR-215, which has no NFR of this kind, and a recording cannot be made
//                                     again. Aborting one at five seconds would throw away the thing the
//                                     student just made. Deliberately left alone.
//
// Failure is reported the way a refused upload already is: the send throws, the caller shows the message on
// the line under the message box, and the chosen file stays in the composer. That is also what satisfies
// SRS-NFR-30 -- the student has to ask for it to be sent again; nothing retries by itself.

export const UPLOAD_TIMEOUT_MS = 5000;

// SRS-NFR-28 is the other side of this clock: it promises a photo or GIF of 15 MB or less finishes inside
// the same five seconds. Nothing can enforce that -- it depends on the connection -- so what the code can
// honestly offer is the abort below, which is NFR-29. The 15 MB is the ceiling in lib/chat-photo.ts and
// lib/chat-gif.ts, so the promise and what the app accepts are now the same size; NFR-28 said 10 MB until
// 11 December 2026.

/**
 * POST an upload, giving up after `timeoutMs`.
 *
 * Resolves with the response when the server answers in time. Throws `new Error(timedOutMessage)` when it
 * does not, having aborted the request so the browser stops sending. Any other failure -- the network, a
 * refusal, an abort from somewhere else -- is rethrown untouched, so a real error never arrives wearing the
 * timeout's words.
 *
 * `fetchImpl` exists for the tests; nothing in the app passes it.
 */
export async function uploadWithTimeout(
  url: string,
  init: RequestInit,
  timedOutMessage: string,
  timeoutMs: number = UPLOAD_TIMEOUT_MS,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const controller = new AbortController();
  // Set by us, and only by us: it is how the catch below tells our own abort from any other failure.
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (timedOut) throw new Error(timedOutMessage);
    throw err;
  } finally {
    // Always, including on the happy path -- otherwise a timer fires five seconds after a successful send
    // and aborts nothing, which is harmless but leaves the page holding a timer it does not need.
    clearTimeout(timer);
  }
}
