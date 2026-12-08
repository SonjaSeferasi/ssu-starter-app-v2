'use client';
// SRS-215.5 (#1552): record a voice message inside Chat, without leaving for anything else.
//
// Nothing in SocialU recorded audio before this -- DormSpace plays it, nothing captured it. The shape
// follows ./message-camera.tsx (SRS-201.22), which solved the same device-permission problems for video:
// ask for the device, keep the control in the composer, release it on the way out.
//
// SRS-215.8 (#1555): and release it on every way out, through one function rather than four. See
// releaseMicrophone in lib/chat-voice.ts for why the handlers come off before the recorder stops.
//
// Deliberately NOT here: the elapsed time is SRS-215.6, discarding a finished recording is SRS-215.7,
// and sending is SRS-215.10. This card ends with a recording captured and handed to the composer.
import { useEffect, useRef, useState } from 'react';
import { microphoneError, recordingType, releaseMicrophone, storedVoiceType } from '../../lib/chat-voice';
import styles from './messages.module.css';

export function MessageRecorder({ id, onRecorded, onClose }:
  { id: string; onRecorded: (voice: File) => void; onClose: () => void }) {
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const mounted = useRef(false);
  // SRS-215.8: the callbacks live in a ref so the effect below can depend on nothing at all. The
  // composer passes them inline, so they are a new pair on every render, and with onRecorded in the
  // dependency list this effect re-ran whenever the conversation re-rendered -- typing one character
  // into the message box closed the microphone and opened it again. Mid-recording that was worse than
  // noisy: the teardown stopped the recorder, the re-run set mounted back to true, and the late onstop
  // handed the composer a recording the student had not finished. message-camera.tsx uses [] and does
  // not have the bug; this is the same, by the same means.
  const handlers = useRef({ onRecorded, onClose });
  useEffect(() => { handlers.current = { onRecorded, onClose }; });
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let canceled = false;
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
        // microphone stays live with nothing on screen to say so.
        if (canceled) { releaseMicrophone(null, microphone); return; }
        stream.current = microphone;

        const media = new MediaRecorder(microphone, { mimeType: type });
        recorder.current = media;
        chunks.current = [];
        media.ondataavailable = (event) => { if (event.data.size) chunks.current.push(event.data); };
        media.onstop = () => {
          const recorded = new Blob(chunks.current, { type: storedVoiceType(type) });
          chunks.current = [];
          // SRS-215.8, the recording that ends: hand back, because this is the path with a file in it.
          releaseMicrophone(null, stream.current, { handBack: true });
          stream.current = null;
          recorder.current = null;
          if (!mounted.current) return;
          setRecording(false);
          if (!recorded.size) { setError('Nothing was recorded. Try again, or type your message instead.'); return; }
          // Named with the stored type, not the recorded one: SRS-215.1 seeded audio/webm, not
          // audio/webm;codecs=opus, and a message stored under the other would be refused.
          const extension = storedVoiceType(type).split('/')[1] ?? 'webm';
          handlers.current.onRecorded(new File([recorded], `voice-${Date.now()}.${extension}`, { type: storedVoiceType(type) }));
        };
        media.start();
        if (!canceled) setRecording(true);
      } catch (cause) {
        releaseMicrophone(recorder.current, stream.current);
        recorder.current = null;
        stream.current = null;
        if (!canceled) { setRecording(false); setError(microphoneError(cause)); }
      }
    })();
    return () => {
      canceled = true;
      mounted.current = false;
      // SRS-215.8, the student who leaves the conversation: nothing is handed back, because they
      // navigated away rather than finished.
      releaseMicrophone(recorder.current, stream.current);
      recorder.current = null;
      stream.current = null;
    };
  }, []);

  function stop() {
    if (recorder.current?.state === 'recording') recorder.current.stop();
  }

  // SRS-215.8, the recording that is discarded. Released here rather than left to unmount: the
  // microphone goes out when the student says so, not whenever React gets round to it, and this keeps
  // holding once SRS-215.6's timer or SRS-215.7's discard want the recorder to stay mounted.
  function discard() {
    releaseMicrophone(recorder.current, stream.current);
    recorder.current = null;
    stream.current = null;
    chunks.current = [];
    setRecording(false);
    handlers.current.onClose();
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
        <button type="button" className={styles.cameraButton} onClick={discard}>Close</button>
      </div>
    </div>
  );
}
