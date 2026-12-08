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
// SRS-215.2 (#1549): show how long it has been running, and refuse a recording that is too long or too
// large, saying which. The duration is refused by never producing one -- the recorder stops itself.
//
// Deliberately NOT here: discarding a finished recording is SRS-215.7, and sending is SRS-215.10. This
// card still ends with a recording captured and handed to the composer.
import { useEffect, useRef, useState } from 'react';
import {
  VOICE_MAX_LABEL, formatElapsed, limitMessage, microphoneError, oversized,
  reachedDurationLimit, recordingType, releaseMicrophone, storedVoiceType,
} from '../../lib/chat-voice';
import styles from './messages.module.css';

export function MessageRecorder({ id, onRecorded, onClose }:
  { id: string; onRecorded: (voice: File) => void; onClose: () => void }) {
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const mounted = useRef(false);
  const startedAt = useRef(0);
  // Set by the timer just before it stops the recorder, read by onstop. A ref rather than state because
  // onstop fires outside React's rendering and needs the value as it is now, not as it was last render.
  const stoppedByLimit = useRef(false);
  // SRS-215.8: the callbacks live in a ref so the microphone effect can depend on nothing at all. The
  // composer passes them inline, so they are a new pair on every render, and with onRecorded in the
  // dependency list that effect re-ran whenever the conversation re-rendered -- typing one character
  // into the message box closed the microphone and opened it again. Mid-recording that was worse than
  // noisy: the teardown stopped the recorder, the re-run set mounted back to true, and the late onstop
  // handed the composer a recording the student had not finished.
  const handlers = useRef({ onRecorded, onClose });
  useEffect(() => { handlers.current = { onRecorded, onClose }; });
  const [recording, setRecording] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [capped, setCapped] = useState<File | null>(null);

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
          const hitLimit = stoppedByLimit.current;
          stoppedByLimit.current = false;
          chunks.current = [];
          // SRS-215.8, the recording that ends: hand back, because this is the path with a file in it.
          releaseMicrophone(null, stream.current, { handBack: true });
          stream.current = null;
          recorder.current = null;
          if (!mounted.current) return;
          setRecording(false);
          if (!recorded.size) { setError('Nothing was recorded. Try again, or type your message instead.'); return; }
          // SRS-215.2, the size limit. Known only now, after encoding, so there is nothing to do but
          // say so -- and say which limit it was, or the student is left guessing which way to shorten.
          if (oversized(recorded.size)) { setError(limitMessage('size')); return; }
          // Named with the stored type, not the recorded one: SRS-215.1 seeded audio/webm, not
          // audio/webm;codecs=opus, and a message stored under the other would be refused.
          const extension = storedVoiceType(type).split('/')[1] ?? 'webm';
          const file = new File([recorded], `voice-${Date.now()}.${extension}`, { type: storedVoiceType(type) });
          // SRS-215.2, the duration limit. The recording is good and the student keeps it if they want
          // it -- but they are told it was cut, which means this panel has to stay up to tell them.
          if (hitLimit) { setNote(limitMessage('duration')); setCapped(file); return; }
          handlers.current.onRecorded(file);
        };
        media.start();
        startedAt.current = Date.now();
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

  // SRS-215.2: the clock, and the limit it is counting towards. Its own effect, keyed on whether a
  // recording is running -- the microphone effect above depends on nothing by design and must stay
  // that way, so the timer cannot live in it.
  useEffect(() => {
    if (!recording) return;
    const began = startedAt.current;
    const tick = () => {
      // Wall-clock from the start, never a count of ticks. A background tab throttles setInterval to
      // once a second or worse, so a counted clock would under-report the length of exactly the
      // recording this limit exists to stop.
      const ms = Date.now() - began;
      setElapsedMs(ms);
      if (!reachedDurationLimit(ms)) return;
      stoppedByLimit.current = true;
      if (recorder.current?.state === 'recording') recorder.current.stop();
    };
    tick();
    const timer = setInterval(tick, 200);
    return () => clearInterval(timer);
  }, [recording]);

  function stop() {
    if (recorder.current?.state === 'recording') recorder.current.stop();
  }

  // SRS-215.8, the recording that is discarded. Released here rather than left to unmount: the
  // microphone goes out when the student says so, not whenever React gets round to it, and this keeps
  // holding once SRS-215.7's discard wants the recorder to stay mounted.
  function discard() {
    releaseMicrophone(recorder.current, stream.current);
    recorder.current = null;
    stream.current = null;
    chunks.current = [];
    stoppedByLimit.current = false;
    setRecording(false);
    handlers.current.onClose();
  }

  return (
    <div id={id} className={styles.recorder} role="group" aria-label="Voice recorder">
      {!recording && !error && !note && <p className={styles.cameraNote} role="status">Opening the microphone… allow access if your browser asks.</p>}
      {recording && (
        <p className={styles.recordingNow} role="status">
          <span className={styles.recordingDot} aria-hidden="true" />Recording
          {/* SRS-215.2: hidden from assistive technology on purpose. This sits inside a role="status",
              and a status that changes five times a second is unusable with a screen reader. Reaching
              the limit is what matters, and that is announced by the role="status" note below. */}
          <span className={styles.recordingTime} aria-hidden="true">{formatElapsed(elapsedMs)}</span>
          <span className={styles.srOnly}>Limit {VOICE_MAX_LABEL}</span>
        </p>
      )}
      {note && <p className={styles.cameraNote} role="status">{note}</p>}
      {error && <p className={styles.cameraError} role="alert">{error}</p>}
      <div className={styles.cameraActions}>
        <button type="button" className={styles.cameraButton} disabled={!recording} onClick={stop}>Stop recording</button>
        {capped && <button type="button" className={styles.cameraButton} onClick={() => handlers.current.onRecorded(capped)}>Keep it</button>}
        <button type="button" className={styles.cameraButton} onClick={discard}>Close</button>
      </div>
    </div>
  );
}
