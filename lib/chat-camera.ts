// SRS-201.22 (#1543): what the student is told when a camera cannot be opened for a message.
//
// Pure, and out here rather than inside the component, for the same reason lib/chat-read-status.ts is:
// vitest runs with environment 'node' and there is no React testing library, so a rule written inside
// components/… could not be covered by a test. The component renders what this returns.

// The way out of every one of these is the same: the file picker is still there. A message that only says
// what went wrong leaves the student stuck on a dead control, so each one names it.
export const CAMERA_FALLBACK = 'choose a photo';

export function cameraError(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  // Refused, or refused by the page's own context -- an insecure connection reaches here too.
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Camera access was blocked. Allow it in your browser, or close the camera and choose a photo instead.';
  }
  // No device, or none that could satisfy the constraints asked for.
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'No camera was found. Close the camera and choose a photo instead.';
  }
  // The device exists but something else holds it, or the request was interrupted.
  if (name === 'NotReadableError' || name === 'AbortError') {
    return 'The camera could not start. Close anything else using it, or choose a photo instead.';
  }
  // Anything unrecognised, including a browser with no getUserMedia at all.
  return 'The camera could not start. Close the camera and choose a photo instead.';
}
