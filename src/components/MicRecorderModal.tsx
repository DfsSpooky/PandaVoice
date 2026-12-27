import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Mic, Square, X } from "lucide-react";
import { COPY, type Lang } from "../i18n";

interface MicRecorderModalProps {
  lang: Lang;
  onClose: () => void;
  onRecorded: (wavPath: string) => void;
}

function encodeWav16Mono(chunks: Float32Array[], sampleRate: number): Uint8Array {
  const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
  const buffer = new ArrayBuffer(44 + totalLen * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + totalLen * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeStr(36, "data");
  view.setUint32(40, totalLen * 2, true);

  let offset = 44;
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.length; i++) {
      const s = Math.max(-1, Math.min(1, chunk[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }
  return new Uint8Array(buffer);
}

function formatTimer(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function MicRecorderModal({ lang, onClose, onRecorded }: MicRecorderModalProps) {
  const t = COPY[lang].recorder;
  const [recording, setRecording] = useState(false);
  const [saving, setSaving] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [level, setLevel] = useState(0);
  const [err, setErr] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const chunksRef = useRef<Float32Array[]>([]);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const sampleRateRef = useRef(48000);

  const cleanup = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (analyserRef.current) {
      analyserRef.current.disconnect();
      analyserRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    if (ctxRef.current) {
      void ctxRef.current.close();
      ctxRef.current = null;
    }
  }, []);

  useEffect(() => {
    return cleanup;
  }, [cleanup]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) {
        cleanup();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cleanup, onClose, saving]);

  const startRecording = async () => {
    setErr(null);
    chunksRef.current = [];
    setElapsed(0);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      streamRef.current = stream;

      const ctx = new AudioContext();
      ctxRef.current = ctx;
      sampleRateRef.current = ctx.sampleRate;
      const source = ctx.createMediaStreamSource(stream);

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyserRef.current = analyser;

      const processor = ctx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;
      processor.onaudioprocess = (ev) => {
        const input = ev.inputBuffer.getChannelData(0);
        chunksRef.current.push(new Float32Array(input));
      };

      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;

      source.connect(analyser);
      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(ctx.destination);

      setRecording(true);
      const startedAt = Date.now();
      timerRef.current = window.setInterval(() => {
        setElapsed((Date.now() - startedAt) / 1000);
      }, 200);

      const buf = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!analyserRef.current) return;
        analyserRef.current.getByteTimeDomainData(buf);
        let peak = 0;
        for (let i = 0; i < buf.length; i++) {
          const v = Math.abs((buf[i] - 128) / 128);
          if (v > peak) peak = v;
        }
        setLevel(Math.min(1, peak * 1.6));
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      cleanup();
      setErr(t.permissionError);
    }
  };

  const stopAndSave = async () => {
    const chunks = chunksRef.current;
    const sr = sampleRateRef.current;
    cleanup();
    setRecording(false);
    setLevel(0);

    if (chunks.length === 0) {
      onClose();
      return;
    }

    setSaving(true);
    try {
      const wav = encodeWav16Mono(chunks, sr);
      const savedPath = await invoke<string>("save_recorded_wav", {
        wavBytes: Array.from(wav),
      });
      onRecorded(savedPath);
    } catch (e) {
      setErr(String(e));
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={t.title}>
      <div className="modal-card recorder-modal">
        <div className="modal-header">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div className={`recorder-icon ${recording ? "live" : ""}`}>
              <Mic size={18} />
            </div>
            <div>
              <h3>{t.title}</h3>
              <p>{t.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              cleanup();
              onClose();
            }}
            disabled={saving}
            aria-label={t.cancel}
          >
            <X size={16} />
          </button>
        </div>

        <div className="recorder-body">
          <div className="recorder-timer">{formatTimer(elapsed)}</div>
          <div className="recorder-status">
            {saving ? t.saving : recording ? t.recording : t.ready}
          </div>
          <div className="vu-track" aria-hidden="true">
            <div
              className="vu-fill"
              style={{ width: `${Math.round(level * 100)}%` }}
            />
          </div>
          {err ? (
            <div className="banner error" style={{ width: "100%", marginTop: 8 }}>
              {err}
            </div>
          ) : null}
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn"
            onClick={() => {
              cleanup();
              onClose();
            }}
            disabled={saving}
          >
            {t.cancel}
          </button>
          {recording ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={stopAndSave}
              disabled={saving}
            >
              <Square size={14} />
              {t.stop}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              onClick={startRecording}
              disabled={saving}
            >
              <Mic size={15} />
              {t.start}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
