import { beforeEach, describe, expect, it, vi } from 'vitest';

// SRS-215.10 (#1557): the route that takes a recording from the composer, stores it, and writes the
// message. The account, chat and media modules are stand-ins; what is tested is what the route refuses,
// what it hands the database, and what it leaves behind when the database says no.
const { verified, chatOperation, upload, remove, resolveMediaUrl } = vi.hoisted(() => ({
  verified: vi.fn(), chatOperation: vi.fn(), upload: vi.fn(), remove: vi.fn(), resolveMediaUrl: vi.fn(),
}));
vi.mock('../../lib/socialu-account', async (importOriginal) => ({
  ...await importOriginal<object>(),
  verifiedUser: verified,
  accountClient: () => ({ storage: { from: () => ({ upload, remove }) } }),
}));
vi.mock('../../lib/chat-access', async (importOriginal) => ({
  ...await importOriginal<object>(),
  chatOperation,
  conversationIdParam: (id: string) => id,
}));
vi.mock('../../lib/media', () => ({ resolveMediaUrl }));

import { POST } from '../../app/api/conversations/[id]/voice/route';
import { VOICE_MAX_BYTES, VOICE_STORED_TYPES } from '../../lib/chat-voice';

const context = { params: Promise.resolve({ id: '7' }) };

const webm = (n = 2048) => Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, ...Array(n - 4).fill(0)]);
const ogg = (n = 2048) => Uint8Array.from([...'OggS'].map((c) => c.charCodeAt(0)).concat(Array(n - 4).fill(0)));
const mp4 = (n = 2048) => Uint8Array.from([0, 0, 0, 0x18, ...[...'ftyp'].map((c) => c.charCodeAt(0)), ...Array(n - 8).fill(0)]);

function recording(bytes: Uint8Array, type: string) {
  return new File([bytes], 'voice.webm', { type });
}

function send(file: unknown, field = 'voice') {
  const form = new FormData();
  if (file !== undefined) form.append(field, file as Blob);
  return POST(new Request('http://localhost/api/conversations/7/voice', { method: 'POST', body: form }), context);
}

// A recording whose DECLARED size disagrees with what it actually carries. FormData.append rebuilds the
// File from its bytes, so the declared size cannot be doctored through a real form -- but a handwritten
// request can claim anything, which is exactly why the route checks. The request is stubbed at the one
// method the route uses so the lie survives as far as the code under test.
function sendDoctored(bytes: Uint8Array, type: string, declaredSize: number) {
  const file = new File([bytes], 'voice.webm', { type });
  Object.defineProperty(file, 'size', { value: declaredSize });
  const request = { formData: async () => ({ get: (name: string) => (name === 'voice' ? file : null) }) };
  return POST(request as unknown as Request, context);
}

beforeEach(() => {
  vi.resetAllMocks();
  verified.mockResolvedValue({ id: 'sender-auth-id' });
  upload.mockResolvedValue({ error: null });
  remove.mockResolvedValue({ error: null });
  resolveMediaUrl.mockResolvedValue('https://signed.example/voice.webm');
  chatOperation.mockResolvedValue({ id: '42', kind: 'voice', asset_id: '9' });
});

describe('SRS-215.10 send a recorded voice message', () => {
  it('stores the recording and writes the message', async () => {
    const response = await send(recording(webm(), 'audio/webm'));
    expect(response.status).toBe(201);
    expect(upload).toHaveBeenCalledOnce();
    expect(chatOperation).toHaveBeenCalledWith('socialu_send_voice', expect.objectContaining({
      p_auth_id: 'sender-auth-id', p_conversation_id: '7',
      p_mime_type: 'audio/webm', p_byte_count: '2048',
    }));
    expect(await response.json()).toEqual({
      message: expect.objectContaining({ kind: 'voice', voice_url: 'https://signed.example/voice.webm' }),
    });
  });

  it('strips the codecs parameter before the database sees it', async () => {
    // What MediaRecorder actually reports in Chrome. upload_policies holds 'audio/webm', so the row would
    // otherwise match no policy and the send would be refused for a recording that is perfectly fine.
    await send(recording(webm(), 'audio/webm;codecs=opus'));
    expect(chatOperation).toHaveBeenCalledWith('socialu_send_voice',
      expect.objectContaining({ p_mime_type: 'audio/webm' }));
    expect(upload.mock.calls[0][2]).toEqual(expect.objectContaining({ contentType: 'audio/webm' }));
  });

  it('accepts every container SRS-215.1 seeded', async () => {
    for (const [bytes, type] of [[webm(), 'audio/webm'], [ogg(), 'audio/ogg'], [mp4(), 'audio/mp4']] as const) {
      vi.clearAllMocks();
      upload.mockResolvedValue({ error: null });
      chatOperation.mockResolvedValue({ id: '42', kind: 'voice' });
      resolveMediaUrl.mockResolvedValue('https://signed.example/voice');
      expect((await send(recording(bytes, type))).status, type).toBe(201);
    }
    // And the list the route judges against is the list the migration seeded, not a second copy.
    expect([...VOICE_STORED_TYPES].sort()).toEqual(['audio/mp4', 'audio/ogg', 'audio/webm']);
  });

  it('stores the object under the conversation and the sender', async () => {
    await send(recording(webm(), 'audio/webm'));
    expect(upload.mock.calls[0][0]).toMatch(/^chat_voice\/sender-auth-id\/7\/[0-9a-f-]+\.webm$/);
  });

  it('never overwrites an object that is already there', async () => {
    await send(recording(webm(), 'audio/webm'));
    expect(upload.mock.calls[0][2]).toEqual(expect.objectContaining({ upsert: false }));
  });
});

describe('what the route refuses before anything is stored', () => {
  const refused = async (file: unknown, why: string) => {
    const response = await send(file);
    expect(response.status, why).toBe(400);
    expect(upload, `${why}: must not reach storage`).not.toHaveBeenCalled();
    expect(chatOperation, `${why}: must not reach the database`).not.toHaveBeenCalled();
    return response;
  };

  it('refuses a format the policy does not hold', async () => {
    await refused(recording(webm(), 'audio/wav'), 'audio/wav');
    await refused(recording(webm(), 'video/webm'), 'video/webm');
    await refused(recording(webm(), ''), 'no type at all');
  });

  it('refuses a recording larger than the limit', async () => {
    const response = await sendDoctored(webm(), 'audio/webm', VOICE_MAX_BYTES + 1);
    expect(response.status, 'one byte over').toBe(400);
    expect(upload, 'must not reach storage').not.toHaveBeenCalled();
    expect(chatOperation).not.toHaveBeenCalled();
  });

  it('allows a recording of exactly the limit', async () => {
    // The boundary belongs to the recording: validate_media refuses on byte_count > max_bytes, so refusing
    // it here would turn away something the database would have taken.
    expect((await sendDoctored(webm(VOICE_MAX_BYTES), 'audio/webm', VOICE_MAX_BYTES)).status).toBe(201);
  });

  it('refuses an empty recording', async () => {
    await refused(recording(new Uint8Array(0), 'audio/webm'), 'nothing was captured');
  });

  it('refuses a request that declares one size and sends another', async () => {
    // The declared size is what the limit above was checked against, so a request that lies about it would
    // otherwise store a recording of any length at all.
    const response = await sendDoctored(webm(4096), 'audio/webm', 100);
    expect(response.status, 'declared 100, sent 4096').toBe(400);
    expect(upload, 'must not reach storage').not.toHaveBeenCalled();
    expect(chatOperation).not.toHaveBeenCalled();
  });

  it('refuses bytes that are not a recording at all', async () => {
    const gif = Uint8Array.from([...'GIF89a'].map((c) => c.charCodeAt(0)).concat(Array(2042).fill(0)));
    await refused(recording(gif, 'audio/webm'), 'a GIF wearing an audio type');
  });

  it('refuses a real recording that lied about which container it is', async () => {
    await refused(recording(webm(), 'audio/mp4'), 'WebM declared as MP4');
    await refused(recording(mp4(), 'audio/ogg'), 'MP4 declared as Ogg');
  });

  it('refuses a request with no recording in it', async () => {
    await refused(undefined, 'empty form');
  });
});

describe('what the route leaves behind', () => {
  it('removes the stored object when the database refuses the message', async () => {
    chatOperation.mockRejectedValue(new Error('refused'));
    await send(recording(webm(), 'audio/webm')).catch(() => {});
    expect(upload).toHaveBeenCalledOnce();
    expect(remove, 'a refused send must not leave a recording in the bucket').toHaveBeenCalledWith([
      upload.mock.calls[0][0],
    ]);
  });

  it('keeps the object when the message was written', async () => {
    await send(recording(webm(), 'audio/webm'));
    expect(remove).not.toHaveBeenCalled();
  });

  it('still reports the database error when the cleanup itself fails', async () => {
    chatOperation.mockRejectedValue(new Error('refused'));
    remove.mockRejectedValue(new Error('storage is down too'));
    const response = await send(recording(webm(), 'audio/webm'));
    // The student needs to hear about the send, not about the housekeeping.
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(await response.json()).toEqual(expect.objectContaining({ error: expect.not.stringContaining('storage is down') }));
  });

  it('does not ask the database for anything when storage fails', async () => {
    upload.mockResolvedValue({ error: new Error('bucket unavailable') });
    const response = await send(recording(webm(), 'audio/webm'));
    expect(response.status).toBe(503);
    expect(chatOperation, 'there is nothing to point a message at').not.toHaveBeenCalled();
  });
});

describe('what the field name has to be', () => {
  it('reads the recording from the voice field and no other', async () => {
    const file = recording(webm(), 'audio/webm');
    expect((await send(file, 'gif')).status).toBe(400);
    expect(upload).not.toHaveBeenCalled();
    expect((await send(file, 'voice')).status).toBe(201);
  });
});
