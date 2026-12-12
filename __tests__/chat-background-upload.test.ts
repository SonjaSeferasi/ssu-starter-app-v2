import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BACKGROUND_ACCEPT, BACKGROUND_EMPTY, BACKGROUND_FORMAT_REJECTED, BACKGROUND_MAX_BYTES,
  BACKGROUND_MIME_TYPES, BACKGROUND_TOO_LARGE, backgroundFileError, backgroundStorageKey,
} from '../lib/chat-background-upload';
import { PHOTO_MAX_BYTES, PHOTO_MIME_TYPES } from '../lib/chat-photo';

const read = (path: string) => readFileSync(`${process.cwd()}/${path}`, 'utf8');

describe('SRS-216.5 what a background may be', () => {
  it('is what a chat photo may be, taken from there rather than restated', () => {
    // Two lists of allowed formats drift, and the one that drifts is whichever was not in front of
    // whoever changed a limit. SRS-NFR-28 is the figure.
    expect(BACKGROUND_MAX_BYTES).toBe(PHOTO_MAX_BYTES);
    expect(BACKGROUND_MAX_BYTES).toBe(15_000_000);
    expect(BACKGROUND_MIME_TYPES).toEqual(PHOTO_MIME_TYPES);
  });

  it('offers the browser the same three formats it will accept', () => {
    expect(BACKGROUND_ACCEPT.split(',').sort()).toEqual([...BACKGROUND_MIME_TYPES].sort());
  });

  it('names the first thing wrong, and says the format before the size', () => {
    expect(backgroundFileError({ type: 'image/gif', size: 500 })).toBe(BACKGROUND_FORMAT_REJECTED);
    expect(backgroundFileError({ type: 'application/pdf', size: 500 })).toBe(BACKGROUND_FORMAT_REJECTED);
    // A format is cheaper to explain than a size, so an oversized GIF hears about the GIF.
    expect(backgroundFileError({ type: 'image/gif', size: 99_000_000 })).toBe(BACKGROUND_FORMAT_REJECTED);
    expect(backgroundFileError({ type: 'image/png', size: 0 })).toBe(BACKGROUND_EMPTY);
    expect(backgroundFileError({ type: 'image/png', size: BACKGROUND_MAX_BYTES + 1 })).toBe(BACKGROUND_TOO_LARGE);
    expect(backgroundFileError(null)).toBe(BACKGROUND_FORMAT_REJECTED);
  });

  it('accepts each allowed format, right up to the limit', () => {
    for (const type of BACKGROUND_MIME_TYPES) {
      expect(backgroundFileError({ type, size: BACKGROUND_MAX_BYTES })).toBeNull();
      expect(backgroundFileError({ type, size: 1 })).toBeNull();
    }
  });

  it('stores one student\'s pictures under one prefix, and never twice at one name', () => {
    const key = backgroundStorageKey('auth-uuid', 'abc123', 'image/png');
    expect(key).toBe('chat_background/auth-uuid/abc123.png');
    // The random part is what stops a second upload overwriting the first: a background is replaced by
    // choosing another, never by colliding with it.
    expect(backgroundStorageKey('auth-uuid', 'def456', 'image/png')).not.toBe(key);
    expect(backgroundStorageKey('auth-uuid', 'abc123', 'image/jpeg')).toBe('chat_background/auth-uuid/abc123.jpg');
  });
});

describe('SRS-216.5 the rules are kept where they cannot be bypassed', () => {
  it('judges the bytes that arrived, not the size that was claimed', () => {
    const route = read('app/api/chat-backgrounds/upload/route.ts');
    // The claimed size is checked first because it is free; then the file is read and checked again.
    expect(route).toContain('backgroundFileError({ type: file.type, size: file.size })');
    expect(route).toContain('backgroundFileError({ type: file.type, size: bytes.byteLength })');
  });

  it('sends the upload with the token every other call from Chat carries', () => {
    // Found in the running app, not here: the first version posted the form with no Authorization header
    // and the route answered 'Please sign in.', which is the right answer to a request without one.
    const picker = read('app/messages/chat-background-picker.tsx');
    const upload = picker.slice(picker.indexOf('async function choosePicture'));
    expect(upload).toContain('await accessToken()');
    expect(upload).toMatch(/Authorization: `Bearer \$\{token \?\? ''\}`/);
  });

  it('removes the object when the database refuses the asset', () => {
    const route = read('app/api/chat-backgrounds/upload/route.ts');
    // Storage sits between the route's check and the database's, so a refusal here would otherwise leave
    // a picture in the bucket that nothing points at.
    expect(route).toMatch(/catch \(error\) \{[\s\S]{0,400}storage\.remove\(\[storageKey\]\)[\s\S]{0,200}throw error;/);
  });

  it('hands the browser a signed link and never a storage key', () => {
    const route = read('app/api/chat-backgrounds/route.ts');
    expect(route).toContain('resolveMediaUrl');
    // What the database returns is a key; what leaves this route is a url.
    expect(route).toMatch(/background: 'upload', url/);
    const body = route.slice(route.indexOf('export async function GET'));
    expect(body).not.toMatch(/storageKey:\s*picked\.storageKey/);
  });

  it('deletes the picture a choice displaced, after the row that pointed at it is gone', () => {
    const route = read('app/api/chat-backgrounds/route.ts');
    const set = route.slice(route.indexOf('export async function PUT'));
    const rpc = set.indexOf("chatOperation('socialu_set_chat_background'");
    const remove = set.indexOf('.remove([result.removed])');
    expect(rpc).toBeGreaterThan(-1);
    expect(remove).toBeGreaterThan(rpc);
  });

  it('is the database that decides in the end, through the policy every picture passes', () => {
    const migration = read('supabase/migrations/20261212020000_chat_background_uploads.sql');
    expect(migration).toContain("('chat_background','image/jpeg',15000000)");
    expect(migration).toContain("('chat_background','image/png',15000000)");
    expect(migration).toContain("('chat_background','image/webp',15000000)");
    // Ownership is not re-invented here either: require_media is the check every other picture passes.
    expect(migration).toContain("socialu.require_media(p_asset_id, me, 'chat_background')");
  });
});
