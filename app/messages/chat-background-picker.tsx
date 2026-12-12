'use client';
// SRS-216.5 (#1660, tasks #1677, #1678): choosing a background -- one the application ships, or your own.
//
// Only the student who chooses it sees it. The choice belongs to the account, so it follows them to another
// computer, and an uploaded picture is theirs alone: it is stored privately and reaches the browser as a
// signed link that expires, never as a key.
//
// The upload tile is a file input wearing a swatch. It uploads as soon as a picture is chosen, before Set
// background is pressed, because the choice needs an asset id to name -- and because a student who picks a
// 12 MB photograph should find out that it is too large while they are still looking at the picker.
import { useRef, useState } from 'react';
import { accessToken } from '../../lib/account/session';
import { CHAT_BACKGROUNDS, backgroundById, type ChatBackground } from '../../lib/chat-backgrounds';
import { BACKGROUND_ACCEPT, BACKGROUND_UPLOAD_FAILED, backgroundFileError } from '../../lib/chat-background-upload';
import styles from './messages.module.css';

export function ChatBackgroundPicker({
  current, onApply, onClose,
}: {
  current: ChatBackground;
  onApply: (id: string, scope: 'conversation' | 'all', upload?: { assetId: string; url: string }) => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState(current.id);
  const [scope, setScope] = useState<'conversation' | 'all'>('conversation');
  const [upload, setUpload] = useState<{ assetId: string; url: string } | null>(
    current.id === 'upload' && current.image ? { assetId: '', url: current.image } : null);
  const [uploading, setUploading] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  async function choosePicture(file: File | null | undefined) {
    if (!file) return;
    // Said here first, in the same words the route and the database use, so the usual case never needs a
    // round trip to be told no.
    const wrong = backgroundFileError({ type: file.type, size: file.size });
    if (wrong) { setFailed(wrong); return; }

    setFailed(null);
    setUploading(true);
    try {
      const body = new FormData();
      body.append('background', file);
      // The same bearer token every other call from Chat carries. Without it the route answers
      // 'Please sign in.', which is what it should say to a request that arrives without one.
      const token = await accessToken();
      const response = await fetch('/api/chat-backgrounds/upload', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token ?? ''}` },
        body,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.assetId || !data?.url) {
        setFailed(typeof data?.error === 'string' ? data.error : BACKGROUND_UPLOAD_FAILED);
        return;
      }
      setUpload({ assetId: String(data.assetId), url: String(data.url) });
      setPicked('upload');
    } catch {
      setFailed(BACKGROUND_UPLOAD_FAILED);
    } finally {
      setUploading(false);
      // So the same file can be chosen again after a failure.
      if (fileInput.current) fileInput.current.value = '';
    }
  }
  return (
    <div className={styles.sheet} role="group" aria-labelledby="chat-background-title">
      <div className={styles.sheetTop}>
        <h2 id="chat-background-title" className={styles.sheetTitle}>Chat background</h2>
        <button type="button" className={styles.retry} onClick={onClose}>Close</button>
      </div>
      <p className={styles.pickerHint}>Only you see it. The other person keeps theirs.</p>
      <ul className={styles.backgroundGrid} aria-label="Backgrounds">
        {CHAT_BACKGROUNDS.map((background) => (
          <li key={background.id}>
            {background.id === 'upload' ? (
              <label className={styles.backgroundSwatch} data-upload="true"
                style={upload ? { backgroundImage: `url(${upload.url})`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}>
                <span className={styles.srOnly}>
                  {background.label}. {background.description}. PNG, JPEG or WebP, up to 15 MB.
                </span>
                <span className={styles.swatchWord} aria-hidden="true">
                  {uploading ? 'Uploading...' : upload ? 'Change' : '+ Upload'}
                </span>
                <input ref={fileInput} type="file" accept={BACKGROUND_ACCEPT} className={styles.srOnly}
                  disabled={uploading}
                  onChange={(event) => choosePicture(event.target.files?.[0])} />
                {picked === 'upload' && upload && (
                  <span className={styles.backgroundTick} aria-hidden="true">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m5 13 4 4 10-10" /></svg>
                  </span>
                )}
              </label>
            ) : (
            <button type="button" className={styles.backgroundSwatch}
              style={background.image
                ? { backgroundImage: `url(${background.image})`, backgroundSize: 'cover', backgroundPosition: 'center', backgroundColor: background.fallback ?? undefined }
                : undefined}
              aria-pressed={picked === background.id} onClick={() => setPicked(background.id)}>
              <span className={styles.srOnly}>{background.label}. {background.description}</span>
              {!background.image && <span className={styles.swatchWord} aria-hidden="true">{background.label}</span>}
              {picked === background.id && (
                <span className={styles.backgroundTick} aria-hidden="true">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m5 13 4 4 10-10" /></svg>
                </span>
              )}
            </button>
            )}
          </li>
        ))}
      </ul>
      {failed && <p className={styles.pickerError} role="alert">{failed}</p>}
      <p className={styles.pickerHint}>{backgroundById(picked).label} — {backgroundById(picked).description}</p>
      <div className={styles.scopeChoice}>
        <label className={styles.scopeOption}>
          <input type="radio" name="background-scope" value="conversation" checked={scope === 'conversation'}
            onChange={() => setScope('conversation')} />
          Only this conversation
        </label>
        <label className={styles.scopeOption}>
          <input type="radio" name="background-scope" value="all" checked={scope === 'all'}
            onChange={() => setScope('all')} />
          Apply to all chats
        </label>
      </div>
      <button type="button" className={styles.newGroup} disabled={uploading || (picked === 'upload' && !upload)}
        onClick={() => onApply(picked, scope, picked === 'upload' && upload ? upload : undefined)}>
        Set background
      </button>
    </div>
  );
}
