import { beforeEach, describe, expect, it, vi } from 'vitest';

// SRS-215.4 (#1551): a recording reaches the browser through the signer a photo already goes through.
// The database half -- which messages get an entry in the 'photos' map at all -- is covered against a real
// database in __tests__/database/voice-access.test.ts. This is the half that decides what the page is
// handed once a key has been signed.
const { createSignedUrls, accountClient } = vi.hoisted(() => ({
  createSignedUrls: vi.fn(), accountClient: vi.fn(),
}));
vi.mock('../../lib/socialu-account', async (importOriginal) => ({
  ...await importOriginal<object>(),
  accountClient,
}));

import { withPhotoUrls } from '../../lib/chat-photo-urls';

beforeEach(() => {
  vi.resetAllMocks();
  accountClient.mockReturnValue({ storage: { from: () => ({ createSignedUrls }) } });
  createSignedUrls.mockResolvedValue({
    data: [
      { path: 'chat_voice/a/1/v.webm', signedUrl: 'https://signed/voice' },
      { path: 'chat_photo/a/1/p.jpg', signedUrl: 'https://signed/photo' },
    ],
    error: null,
  });
});

const history = () => ({
  messages: [
    { id: '1', kind: 'voice' },
    { id: '2', kind: 'photo' },
  ] as { id: string; kind?: string; photo_url?: string | null; voice_url?: string | null }[],
  photos: {
    1: { storage_key: 'chat_voice/a/1/v.webm', mime_type: 'audio/webm' },
    2: { storage_key: 'chat_photo/a/1/p.jpg', mime_type: 'image/jpeg' },
  },
});

describe('SRS-215.4 what the page is handed', () => {
  it('signs a recording with the same call that signs a photo', async () => {
    await withPhotoUrls(history());
    // One request, not one per key, and crucially not a second signer for audio: the clause is that a
    // recording travels the governed path rather than a new one.
    expect(createSignedUrls).toHaveBeenCalledOnce();
    expect(createSignedUrls.mock.calls[0][0].sort())
      .toEqual(['chat_photo/a/1/p.jpg', 'chat_voice/a/1/v.webm']);
  });

  it('names the recording link voice_url and the photo link photo_url', async () => {
    const got = await withPhotoUrls(history());
    const [voice, photo] = got.messages;
    expect(voice.voice_url).toBe('https://signed/voice');
    expect(voice.photo_url, 'a recording is not a photo, whatever path it travelled').toBeUndefined();
    expect(photo.photo_url).toBe('https://signed/photo');
    expect(photo.voice_url).toBeUndefined();
  });

  it('leaves a recording without a link rather than failing the whole history', async () => {
    // One recording that will not load is a gap in a conversation; an error is the conversation not
    // loading at all. The photo path already chose this and voice inherits it.
    createSignedUrls.mockResolvedValue({ data: null, error: new Error('storage down') });
    const got = await withPhotoUrls(history());
    expect(got.messages[0].voice_url).toBeNull();
    expect(got.messages[1].photo_url).toBeNull();
  });

  it('survives the signer throwing', async () => {
    createSignedUrls.mockRejectedValue(new Error('network'));
    const got = await withPhotoUrls(history());
    expect(got.messages[0].voice_url).toBeNull();
  });

  it('gives a message with no entry in the map no link of either name', async () => {
    // This is the withholding, seen from the page: a message the database did not put in the map cannot
    // be signed, so there is nothing to hand over.
    const h = history();
    h.messages.push({ id: '3', kind: 'voice' });
    const got = await withPhotoUrls(h);
    expect(got.messages[2].voice_url).toBeUndefined();
    expect(got.messages[2].photo_url).toBeUndefined();
  });

  it('says when the links stop working', async () => {
    const got = await withPhotoUrls(history()) as { photo_links_expire_at?: number };
    expect(typeof got.photo_links_expire_at).toBe('number');
  });

  it('does nothing when the history carries no media', async () => {
    const got = await withPhotoUrls({ messages: [{ id: '1' }], photos: {} });
    expect(createSignedUrls).not.toHaveBeenCalled();
    expect(got.messages[0]).toEqual({ id: '1' });
  });
});
