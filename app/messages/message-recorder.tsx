'use client';
// SRS-215.5 (#1552): record a voice message inside Chat, without leaving for anything else.
//
// Nothing in SocialU recorded audio before this -- DormSpace plays it, nothing captured it. The shape
// follows ./message-camera.tsx (SRS-201.22), which solved the same device-permission problems for video:
// ask for the device, keep the control in the composer, release it on the way out.
//
// Deliberately NOT in this card: the elapsed time is SRS-215.6, discarding a finished recording is
// SRS-215.7, the full release-on-every-path guarantee is SRS-215.8, and sending is SRS-215.10. This card
// ends with a recording captured and handed to the composer.
import { useEffect, useRef, useState } from 'react';
import { microphoneError, recordingType, storedVoiceType } from '../../lib/chat-voice';
import styles from './messages.module.css';

const stopStream = (stream: MediaStream | null) => stream?.getTracks().forEach((track) => track.stop());

export function MessageRecorder({ id, onRecorded, onClose }:
  { id: string; onRecorded: (voice: File) => void; onClose: () => void }) {
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const mounted = useRef(false);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let canceled = false;
    let opened: MediaStream | null = null;
    mounted.current = true;
    void (async () => {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        setError('This browser cannot record audio here. Type your message instead.');
        return;
      }
      // Ask what this browser can actually produce before opening the microphone: a browser that can
      // record nothing we are allowed to store should not be made to turn its microphone on first.
      const type = recordingType((t) => MediaRecorder.isTypeSupported(t));
      if (!type) {
        setError('This browser cannot record a format SocialU accepts. Type your message instead.');
        return;
      }
      try {
        const microphone = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        // Closing while the permission prompt is still open must release the late stream, or the
        // microphone stays live with nothing on screen. (SRS-215.8 covers the rest of that ground.)
        if (canceled) { stopStream(microphone); return; }
        opened = microphone;
        stream.current = microphone;

        const media = new MediaRecorder(microphone, { mimeType: type });
        recorder.current = media;
        chunks.current = [];
        media.ondataavailable = (event) => { if (event.data.size) chunks.current.push(event.data); };
        media.onstop = () => {
          const recorded = new Blob(chunks.current, { type: storedVoiceType(type) });
          chunks.current = [];
          stopStream(stream.current);
          stream.current = null;
          if (!mounted.current) return;
          setRecording(false);
          if (!recorded.size) { setError('Nothing was recorded. Try again, or type your message instead.'); return; }
          // Named with the stored type, not the recorded one: SRS-215.1 seeded audio/webm, not
          // audio/webm;codecs=opus, and a message stored under the other would be refused.
          const extension = storedVoiceType(type).split('/')[1] ?? 'webm';
          onRecorded(new File([recorded], `voice-${Date.now()}.${extension}`, { type: storedVoiceType(type) }));
        };
        media.start();
        if (!canceled) setRecording(true);
      } catch (cause) {
        stopStream(opened);
        if (!canceled) { setRecording(false); setError(microphoneError(cause)); }
      }
    })();
    return () => {
      canceled = true;
      mounted.current = false;
      // Stopping the recorder fires onstop, which releases the stream; stop it here as well so a
      // recorder that never started still lets the microphone go.
      if (recorder.current?.state === 'recording') recorder.current.stop();
      recorder.current = null;
      stopStream(opened);
      if (stream.current === opened) stream.current = null;
    };
  }, [onRecorded]);

  function stop() {
    if (recorder.current?.state === 'recording') recorder.current.stop();
  }

  return (
    <div id={id} className={styles.recorder} role="group" aria-label="Voice recorder">
      {!recording && !error && <p className={styles.cameraNote} role="status">Opening the microphone… allow access if your browser asks.</p>}
      {recording && (
        <p className={styles.recordingNow} role="status">
          <span className={styles.recordingDot} aria-hidden="true" />Recording
        </p>
      )}
      {error && <p className={styles.cameraError} role="alert">{error}</p>}
      <div className={styles.cameraActions}>
        <button type="button" className={styles.cameraButton} disabled={!recording} onClick={stop}>Stop recording</button>
        <button type="button" className={styles.cameraButton} onClick={onClose}>Close</button>
      </div>
    </div>
  );
}
