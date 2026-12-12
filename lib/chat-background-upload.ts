// SRS-216.5 (#1660, task #1678): a picture of the student's own, behind a conversation.
//
// "Presets or upload an image" is one clause, and this is its second half. What a background may be is not
// a new question: Chat already decides it for a photograph, in lib/chat-photo.ts, and a background is a
// photograph that sits behind the messages instead of among them. So the formats and the 15 MB
// (SRS-NFR-28) are imported from there rather than restated -- two lists of allowed formats would drift,
// and the one that drifted would be whichever was not in front of whoever changed a limit.
//
// The database holds the same two rules a third time, in socialu.upload_policies, because a request can be
// made without the page and a route can be wrong. That is not duplication: it is the only copy that cannot
// be bypassed, and 20261212020000_chat_background_uploads.sql seeds it from the chat photo's own figures.
import {
  PHOTO_MAX_BYTES, PHOTO_MIME_TYPES, isSupportedPhotoType, photoExtension,
} from './chat-photo';

export const BACKGROUND_MAX_BYTES = PHOTO_MAX_BYTES;
export const BACKGROUND_MIME_TYPES = PHOTO_MIME_TYPES;
export const BACKGROUND_ACCEPT = BACKGROUND_MIME_TYPES.join(',');

export const BACKGROUND_FORMAT_REJECTED = 'Backgrounds must be PNG, JPEG or WebP.';
export const BACKGROUND_TOO_LARGE = 'Backgrounds must be 15 MB or smaller.';
export const BACKGROUND_EMPTY = 'That file is empty. Choose a picture.';
export const BACKGROUND_UPLOAD_FAILED = 'Your background could not be saved. Please try again.';

/** The first thing wrong with this file, or null. Size last: a format is cheaper to explain. */
export function backgroundFileError(file: { type: string; size: number } | null | undefined):
  string | null {
  if (!file) return BACKGROUND_FORMAT_REJECTED;
  if (!isSupportedPhotoType(file.type)) return BACKGROUND_FORMAT_REJECTED;
  if (file.size <= 0) return BACKGROUND_EMPTY;
  if (file.size > BACKGROUND_MAX_BYTES) return BACKGROUND_TOO_LARGE;
  return null;
}

/**
 * Where the object lives.
 *
 * Under the owner, so one student's uploads are one prefix, and with a random part so a second upload
 * cannot overwrite the first -- a background is replaced by choosing another, never by colliding with it.
 * The context is in the path as well as in the row, which is what makes a stray object in the bucket
 * traceable to the feature that put it there.
 */
export function backgroundStorageKey(ownerId: string, unique: string, type: string): string {
  return `chat_background/${ownerId}/${unique}.${photoExtension(type)}`;
}
