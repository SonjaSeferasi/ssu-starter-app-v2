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
// SRS-215.7 (#1554): a finished recording waits here for a decision rather than being handed straight
// to the composer. Keep it, or discard it and nothing leaves this panel.
//
// Deliberately NOT here: sending is SRS-215.10.
import { useEffect, useRef, useState } from 'react';
import {
  type RecorderAction,
  VOICE_MAX_LABEL, formatElapsed, limitMessage, microphoneError, oversized,
  reachedDurationLimit, recorderActions, recordingType, releaseMicrophone, storedVoiceType,
  samplesToPeaks, startListening, stopListening,
} from '../../lib/chat-voice';
import styles from './messages.module.css';

const ACTION_LABELS: Record<RecorderAction, string> = {
  stop: 'Stop recording',
  keep: 'Keep it',
  // SRS-215.7: Discard and Close are the same act -- give the recording back to nobody and go away --
  // but they are not the same sentence. "Close" on a running recording hides what it does.
  discard: 'Discard',
  close: 'Close',
};

export function MessageRecorder({ id, onRecorded, onClose }:
  // SRS-215.13 (#1560): the duration goes with the file. This panel is the only place that knows it --
  // it timed the recording for SRS-215.2's clock -- and the encoder does not write it into the WebM, so
  // if it is not handed over here it cannot be recovered without downloading the whole recording back.
  { id: string; onRecorded: (voice: File, durationMs: number, peaks: number[]) => void; onClose: () => void }) {
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  // SRS-215.15: the amplitudes collected while recording, and the graph that reads them. Separate from
  // the MediaRecorder on purpose -- that one encodes, this one only listens, and neither needs the other.
  const samples = useRef<number[]>([]);
  const listening = useRef<{ context: AudioContext; source: MediaStreamAudioSourceNode; analyser: AnalyserNode; timer: number } | null>(null);
  const chunks = useRef<Blob[]>([]);
  const mounted = useRef(false);
  const startedAt = useRef(0);
  // Set by the timer just before it stops the recorder, read by onstop. A ref rather than state because
  // onstop fires outside React's rendering and needs the value as it is now, not as it was last render.
  const stoppedByLimit = useRef(false);
  // SRS-215.8: the callbacks live in a ref so the microphone effect can depend on nothing at all. The
  // composer passes them inline, so they are a new pair on every render, and with onRecorded in the
  // dependency list that effect re-ran whenever the conversation re-rendered -- typing one character
  // into the message box closed the microphone and opened it again.
  const handlers = useRef({ onRecorded, onClose });
  useEffect(() => { handlers.current = { onRecorded, onClose }; });
  const [recording, setRecording] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [recordedMs, setRecordedMs] = useState(0);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [pending, setPending] = useState<File | null>(null);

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
          const ran = Date.now() - startedAt.current;
          stoppedByLimit.current = false;
          chunks.current = [];
          // SRS-215.8, the recording that ends: hand back, because this is the path with a file in it.
          stopListening(listening.current); listening.current = null;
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
          // SRS-215.2, the duration limit: say that it was the limit that ended this, not the student.
          if (hitLimit) setNote(limitMessage('duration'));
          // SRS-215.7: every finished recording waits here, however it ended. Handing it straight to
          // the composer would close this panel and move the only way back to a Remove button in
          // another place, under another name, that the student was not looking at.
          setRecordedMs(ran);
          setPending(file);
        };
        media.start();
        // SRS-215.15: listen alongside the encoder. The samples are taken here, while the microphone is
        // already open, because the alternative -- decoding the finished file -- is the download that
        // SRS-215.13's preload="none" exists to avoid, and it would have to happen on every recipient's
        // device rather than once on the sender's.
        samples.current = [];
        listening.current = startListening(microphone, (level) => { samples.current.push(level); });
        startedAt.current = Date.now();
        if (!canceled) setRecording(true);
      } catch (cause) {
        stopListening(listening.current); listening.current = null;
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
      stopListening(listening.current); listening.current = null;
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

  // SRS-215.7: the recording the student decided to keep, and the only path out of this panel that
  // carries a file with it.
  function keep() {
    if (pending) handlers.current.onRecorded(pending, recordedMs, samplesToPeaks(samples.current));
  }

  // SRS-215.7 and SRS-215.8: throw the recording away and give the microphone back. onRecorded is
  // never called from here, so nothing reaches the composer and nothing is uploaded -- which costs
  // nothing today, since nothing uploads until SRS-215.10, and stays true when it stops being free.
  //
  // Released here rather than left to unmount: the microphone goes out when the student says so, not
  // whenever React gets round to it, and that holds now that this panel stays mounted after a stop.
  function discard() {
    stopListening(listening.current); listening.current = null;
    releaseMicrophone(recorder.current, stream.current);
    recorder.current = null;
    stream.current = null;
    chunks.current = [];
    stoppedByLimit.current = false;
    setPending(null);
    setRecording(false);
    handlers.current.onClose();
  }

  const run: Record<RecorderAction, () => void> = { stop, keep, discard, close: discard };
  const actions = recorderActions({ recording, pending: Boolean(pending), failed: Boolean(error) });

  return (
    <div id={id} className={styles.recorder} role="group" aria-label="Voice recorder">
      {!recording && !error && !note && !pending && <p className={styles.cameraNote} role="status">Opening the microphone… allow access if your browser asks.</p>}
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
      {/* SRS-215.7: how long it ran. You cannot decide whether to keep something without knowing what
          it is, and the clock that was counting stopped the moment the recording did. */}
      {pending && !error && <p className={styles.cameraNote} role="status">Recorded {formatElapsed(recordedMs)}. Keep it, or discard it.</p>}
      {error && <p className={styles.cameraError} role="alert">{error}</p>}
      <div className={styles.cameraActions}>
        {actions.map((action) => (
          <button key={action} type="button" className={styles.cameraButton}
            disabled={action === 'stop' && !recording} onClick={run[action]}>{ACTION_LABELS[action]}</button>
        ))}
      </div>
    </div>
  );
}
