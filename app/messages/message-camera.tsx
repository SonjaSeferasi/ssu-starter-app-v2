'use client';
// SRS-201.22 (#1543): take the photo inside Chat, rather than handing off to the device's camera app.
//
// SRS-201.6's <input capture="environment"> is a hint only mobile browsers act on. A laptop ignores it and
// opens a file picker, so on a laptop "Take a photo" could not take one. This opens a real camera in the
// page: a live preview, a shutter, and a File handed back to the composer as though it had been chosen.
//
// The lifecycle here follows components/snipe/snipe-camera.tsx (Darrin, SRS-510.2), which solved the same
// problems first. It is deliberately a separate component rather than a shared one: that file and
// components/game-room/photo-face-editor.tsx (SS) belong to other people's features, and extracting one
// camera for all three is a coordination point, not a unilateral refactor. See #1543.
import { useEffect, useRef, useState } from 'react';
import { cameraError } from '../../lib/chat-camera';
import { PHOTO_MAX_BYTES } from '../../lib/chat-photo';
import styles from './messages.module.css';

// A webcam can report more than this; the stored photo is judged by bytes, not pixels, and the display copy
// is capped at PHOTO_DISPLAY_MAX_EDGE anyway. Capping the capture keeps a 4K camera from producing a file
// that has to be re-encoded three times before it fits.
const CAPTURE_MAX_EDGE = 1920;
// Tried in order until the bytes fit. A frame that still will not fit is refused rather than sent.
const JPEG_QUALITIES = [0.9, 0.8, 0.65];

const stopStream = (stream: MediaStream | null) => stream?.getTracks().forEach((track) => track.stop());

export function MessageCamera({ id, onCapture, onClose }:
  { id: string; onCapture: (photo: File) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const mounted = useRef(false);
  const [ready, setReady] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let canceled = false;
    let opened: MediaStream | null = null;
    const preview = video.current;
    mounted.current = true;
    void (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('This browser cannot open a camera here. Choose a photo instead.');
        return;
      }
      try {
        // 'ideal', never 'exact': a laptop has no rear camera, and asking for one exactly would fail
        // instead of falling back to the built-in webcam.
        const camera = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        });
        // Closing the camera while the permission prompt is still open must release the late stream,
        // or the camera light stays on with nothing on screen.
        if (canceled || !preview) { stopStream(camera); return; }
        opened = camera;
        stream.current = camera;
        for (const track of camera.getVideoTracks()) {
          track.onended = () => {
            if (!canceled) { setReady(false); setError('The camera stopped. Close it and try again, or choose a photo.'); }
          };
        }
        preview.srcObject = camera;
        await preview.play();
      } catch (cause) {
        stopStream(opened);
        if (!canceled) { setReady(false); setError(cameraError(cause)); }
      }
    })();
    return () => {
      canceled = true;
      mounted.current = false;
      stopStream(opened);
      if (stream.current === opened) stream.current = null;
      if (preview) preview.srcObject = null;
    };
  }, []);

  async function capture() {
    const preview = video.current;
    if (!ready || capturing || !preview?.videoWidth || !preview.videoHeight) return;
    setCapturing(true);
    setError('');
    try {
      const scale = Math.min(1, CAPTURE_MAX_EDGE / Math.max(preview.videoWidth, preview.videoHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(preview.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(preview.videoHeight * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('The photo could not be captured. Try again, or choose a photo instead.');
      context.drawImage(preview, 0, 0, canvas.width, canvas.height);

      let photo: Blob | null = null;
      for (const quality of JPEG_QUALITIES) {
        photo = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
        if (photo && photo.size <= PHOTO_MAX_BYTES) break;
      }
      // PHOTO_MAX_BYTES is the composer's own limit, so a frame that cannot fit is refused here rather
      // than sent on to be refused there with a less useful message.
      if (!photo?.size || photo.type !== 'image/jpeg' || photo.size > PHOTO_MAX_BYTES) {
        throw new Error('The photo could not be captured within the size limit. Try again, or choose a photo.');
      }
      if (!mounted.current) return;
      const file = new File([photo], `camera-${Date.now()}.jpg`, { type: 'image/jpeg' });
      // Released before handing the photo over: the student is done with the camera the moment they have it.
      stopStream(stream.current);
      stream.current = null;
      preview.srcObject = null;
      onCapture(file);
    } catch (cause) {
      if (mounted.current) setError(cause instanceof Error ? cause.message : 'The photo could not be captured. Please try again.');
    } finally {
      if (mounted.current) setCapturing(false);
    }
  }

  return (
    <div id={id} className={styles.camera} role="group" aria-label="Camera">
      {!ready && !error && <p className={styles.cameraNote} role="status">Opening the camera… allow access if your browser asks.</p>}
      {/* muted and playsInline so a preview never asks for sound or goes full screen on a phone. */}
      <video ref={video} className={styles.cameraVideo} aria-label="Camera preview" autoPlay playsInline muted
        hidden={Boolean(error)} onCanPlay={() => setReady(true)} />
      {error && <p className={styles.cameraError} role="alert">{error}</p>}
      <div className={styles.cameraActions}>
        <button type="button" className={styles.cameraButton} disabled={!ready || capturing || Boolean(error)}
          onClick={() => void capture()}>
          {capturing ? 'Taking…' : 'Take photo'}
        </button>
        <button type="button" className={styles.cameraButton} onClick={onClose}>Close camera</button>
      </div>
    </div>
  );
}
