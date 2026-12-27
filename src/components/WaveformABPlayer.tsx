import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Pause, Play, RotateCcw, Scissors, Sparkles, Volume2, X } from "lucide-react";
import { COPY, type Lang } from "../i18n";
import { SuperTip } from "./SuperTip";

export interface TimeSelection {
  start: number;
  end: number;
}

interface WaveformABPlayerProps {
  originalWavPath: string;
  studioWavPath: string | null;
  originalWaveform: number[];
  studioWaveform: number[] | null;
  originalDuration: number;
  studioDuration: number | null;
  theme?: "obsidian" | "silver";
  lang?: Lang;
  selection?: TimeSelection | null;
  onSelectionChange?: (sel: TimeSelection | null) => void;
  onProcessSegment?: () => void;
  isProcessing?: boolean;
  isPreviewSegment?: boolean;
}

type MonitorMode = "original" | "studio";

function formatTime(secs: number): string {
  const safe = Math.max(0, Number.isFinite(secs) ? secs : 0);
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${tenths}`;
}

export function WaveformABPlayer({
  originalWavPath,
  studioWavPath,
  originalWaveform,
  studioWaveform,
  originalDuration,
  studioDuration,
  theme = "obsidian",
  lang = "es",
  selection = null,
  onSelectionChange,
  onProcessSegment,
  isProcessing = false,
  isPreviewSegment = false,
}: WaveformABPlayerProps) {
  const t = COPY[lang];
  const [mode, setMode] = useState<MonitorMode>("original");
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [hoverInfo, setHoverInfo] = useState<{ ratio: number; time: number } | null>(null);
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const dragStartRef = useRef<number | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const origBufRef = useRef<AudioBuffer | null>(null);
  const studioBufRef = useRef<AudioBuffer | null>(null);
  const origSrcRef = useRef<AudioBufferSourceNode | null>(null);
  const studioSrcRef = useRef<AudioBufferSourceNode | null>(null);
  const origGainRef = useRef<GainNode | null>(null);
  const studioGainRef = useRef<GainNode | null>(null);
  const startCtxTimeRef = useRef(0);
  const startOffsetRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const isPlayingRef = useRef(false);
  const modeRef = useRef<MonitorMode>("original");

  const activeDuration =
    mode === "studio" && studioDuration !== null ? studioDuration : originalDuration;
  const activeDurationRef = useRef(activeDuration);
  activeDurationRef.current = activeDuration;
  modeRef.current = mode;

  const ensureContext = useCallback(async () => {
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioContext();
    }
    if (audioCtxRef.current.state === "suspended") {
      await audioCtxRef.current.resume();
    }
    return audioCtxRef.current;
  }, []);

  const stopSources = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (origSrcRef.current) {
      try {
        origSrcRef.current.onended = null;
        origSrcRef.current.stop();
      } catch {
        // already stopped
      }
      origSrcRef.current.disconnect();
      origSrcRef.current = null;
    }
    if (studioSrcRef.current) {
      try {
        studioSrcRef.current.onended = null;
        studioSrcRef.current.stop();
      } catch {
        // already stopped
      }
      studioSrcRef.current.disconnect();
      studioSrcRef.current = null;
    }
    isPlayingRef.current = false;
    setIsPlaying(false);
  }, []);

  const applyGains = useCallback((targetMode: MonitorMode, ramp = true) => {
    const ctx = audioCtxRef.current;
    if (!ctx) return;
    const now = ctx.currentTime;
    const fade = ramp ? 0.015 : 0.001;
    const useStudio = targetMode === "studio" && Boolean(studioBufRef.current);
    if (origGainRef.current) {
      origGainRef.current.gain.cancelScheduledValues(now);
      origGainRef.current.gain.setValueAtTime(origGainRef.current.gain.value, now);
      origGainRef.current.gain.linearRampToValueAtTime(useStudio ? 0 : 1, now + fade);
    }
    if (studioGainRef.current) {
      studioGainRef.current.gain.cancelScheduledValues(now);
      studioGainRef.current.gain.setValueAtTime(studioGainRef.current.gain.value, now);
      studioGainRef.current.gain.linearRampToValueAtTime(useStudio ? 1 : 0, now + fade);
    }
  }, []);

  const decodePathToBuffer = useCallback(
    async (path: string) => {
      const ctx = await ensureContext();
      const raw = await invoke<ArrayBuffer>("get_audio_bytes", { path });
      const copy = raw.slice(0);
      return ctx.decodeAudioData(copy);
    },
    [ensureContext]
  );

  useEffect(() => {
    let cancelled = false;
    stopSources();
    origBufRef.current = null;
    studioBufRef.current = null;
    setMode("original");
    setCurrentTime(0);
    setAudioError(null);
    setLoadingAudio(true);

    decodePathToBuffer(originalWavPath)
      .then((buf) => {
        if (!cancelled) {
          origBufRef.current = buf;
          setLoadingAudio(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setAudioError(`No se pudo cargar la vista previa: ${String(err)}`);
          setLoadingAudio(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [originalWavPath, decodePathToBuffer, stopSources]);

  useEffect(() => {
    if (!studioWavPath) {
      studioBufRef.current = null;
      return;
    }
    let cancelled = false;
    stopSources();
    setCurrentTime(0);
    setLoadingAudio(true);
    setAudioError(null);

    decodePathToBuffer(studioWavPath)
      .then((buf) => {
        if (!cancelled) {
          studioBufRef.current = buf;
          setMode("studio");
          setLoadingAudio(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setAudioError(`No se pudo cargar el audio mejorado: ${String(err)}`);
          setLoadingAudio(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [studioWavPath, decodePathToBuffer, stopSources]);

  const startPlaybackFrom = useCallback(
    async (offsetSecs: number, targetMode: MonitorMode) => {
      if (!origBufRef.current) return;
      const ctx = await ensureContext();
      stopSources();

      const maxDur = Math.max(
        origBufRef.current.duration,
        studioBufRef.current?.duration ?? 0
      );
      const safeOffset = Math.max(0, Math.min(offsetSecs, Math.max(0, maxDur - 0.05)));

      const useStudio = targetMode === "studio" && Boolean(studioBufRef.current);

      const origGain = ctx.createGain();
      origGain.gain.value = useStudio ? 0 : 1;
      origGain.connect(ctx.destination);
      origGainRef.current = origGain;

      const origSrc = ctx.createBufferSource();
      origSrc.buffer = origBufRef.current;
      origSrc.connect(origGain);
      origSrcRef.current = origSrc;

      if (studioBufRef.current) {
        const studioGain = ctx.createGain();
        studioGain.gain.value = useStudio ? 1 : 0;
        studioGain.connect(ctx.destination);
        studioGainRef.current = studioGain;

        const studioSrc = ctx.createBufferSource();
        studioSrc.buffer = studioBufRef.current;
        studioSrc.connect(studioGain);
        studioSrcRef.current = studioSrc;

        if (safeOffset < studioBufRef.current.duration) {
          studioSrc.start(0, safeOffset);
        }
      } else {
        studioGainRef.current = null;
      }

      if (safeOffset < origBufRef.current.duration) {
        origSrc.start(0, safeOffset);
      }

      startCtxTimeRef.current = ctx.currentTime;
      startOffsetRef.current = safeOffset;
      isPlayingRef.current = true;
      setIsPlaying(true);

      const tick = () => {
        if (!isPlayingRef.current || !audioCtxRef.current) return;
        const elapsed =
          startOffsetRef.current + (audioCtxRef.current.currentTime - startCtxTimeRef.current);
        const dur =
          modeRef.current === "studio" && studioBufRef.current
            ? studioBufRef.current.duration
            : origBufRef.current?.duration ?? activeDurationRef.current;

        if (elapsed >= dur) {
          stopSources();
          setCurrentTime(0);
          return;
        }
        setCurrentTime(elapsed);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [ensureContext, stopSources]
  );

  const togglePlay = useCallback(() => {
    if (isPlayingRef.current) {
      const ctx = audioCtxRef.current;
      if (ctx) {
        const elapsed = startOffsetRef.current + (ctx.currentTime - startCtxTimeRef.current);
        setCurrentTime(elapsed);
      }
      stopSources();
    } else {
      void startPlaybackFrom(currentTime, modeRef.current);
    }
  }, [currentTime, startPlaybackFrom, stopSources]);

  const switchMode = useCallback(
    (next: MonitorMode) => {
      if (next === "studio" && !studioWavPath) return;
      setMode(next);
      if (isPlayingRef.current) {
        applyGains(next, true);
      }
    },
    [applyGains, studioWavPath]
  );

  const handleRestart = useCallback(() => {
    setCurrentTime(0);
    if (isPlayingRef.current) {
      void startPlaybackFrom(0, modeRef.current);
    }
  }, [startPlaybackFrom]);

  const ratioFromEvent = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
  };

  const handleMouseDown = useCallback(
    (event: React.MouseEvent<HTMLCanvasElement>) => {
      if (event.shiftKey && onSelectionChange && originalDuration > 1) {
        event.preventDefault();
        const tSec = ratioFromEvent(event) * originalDuration;
        dragStartRef.current = tSec;
        onSelectionChange({ start: tSec, end: Math.min(originalDuration, tSec + 0.5) });
      }
    },
    [onSelectionChange, originalDuration]
  );

  const handleCanvasClick = useCallback(
    (event: React.MouseEvent<HTMLCanvasElement>) => {
      if (event.shiftKey) return;
      const ratio = ratioFromEvent(event);
      const target = ratio * activeDuration;
      setCurrentTime(target);
      if (isPlayingRef.current) {
        void startPlaybackFrom(target, modeRef.current);
      }
    },
    [activeDuration, startPlaybackFrom]
  );

  const handleCanvasMove = useCallback(
    (event: React.MouseEvent<HTMLCanvasElement>) => {
      const ratio = ratioFromEvent(event);
      if (activeDuration > 0) {
        setHoverInfo({ ratio, time: ratio * activeDuration });
      }
      if (dragStartRef.current !== null && onSelectionChange && originalDuration > 1) {
        const cur = ratio * originalDuration;
        const a = Math.min(dragStartRef.current, cur);
        const b = Math.max(dragStartRef.current, cur);
        if (b - a >= 0.6) {
          onSelectionChange({ start: a, end: b });
        }
      }
    },
    [activeDuration, onSelectionChange, originalDuration]
  );

  const handleMouseUp = useCallback(() => {
    dragStartRef.current = null;
  }, []);

  const handleCanvasLeave = useCallback(() => {
    setHoverInfo(null);
    dragStartRef.current = null;
  }, []);

  const handleSelectQuick12s = () => {
    if (!onSelectionChange || originalDuration <= 1) return;
    const len = Math.min(12, originalDuration);
    const start = Math.max(0, Math.min(currentTime, originalDuration - len));
    onSelectionChange({ start, end: start + len });
  };

  // Keyboard shortcuts: Space (play/pause), Tab or B (A/B switch).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName ?? "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      } else if ((e.code === "Tab" || e.key.toLowerCase() === "b") && studioWavPath && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        switchMode(modeRef.current === "studio" ? "original" : "studio");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [studioWavPath, switchMode, togglePlay]);

  useEffect(() => {
    return () => {
      stopSources();
      if (audioCtxRef.current) {
        void audioCtxRef.current.close();
      }
    };
  }, [stopSources]);

  // Render high-DPI waveform canvas.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    canvas.width = Math.floor(rect.width * dpr);
    canvas.height = Math.floor(rect.height * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    const w = rect.width;
    const h = rect.height;
    const midY = h / 2;

    ctx.clearRect(0, 0, w, h);

    const isLight = theme === "silver";

    // Highlighted segment selection window.
    if (selection && originalDuration > 0 && !isPreviewSegment) {
      const sx = (selection.start / originalDuration) * w;
      const ex = (selection.end / originalDuration) * w;
      ctx.fillStyle = isLight ? "rgba(16, 185, 129, 0.16)" : "rgba(52, 211, 153, 0.16)";
      ctx.fillRect(sx, 0, Math.max(2, ex - sx), h);
      ctx.strokeStyle = isLight ? "#059669" : "#34d399";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, h);
      ctx.moveTo(ex, 0);
      ctx.lineTo(ex, h);
      ctx.stroke();
    }

    ctx.strokeStyle = isLight ? "rgba(21, 32, 51, 0.10)" : "rgba(148, 163, 184, 0.09)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(w, midY);
    ctx.moveTo(0, h * 0.25);
    ctx.lineTo(w, h * 0.25);
    ctx.moveTo(0, h * 0.75);
    ctx.lineTo(w, h * 0.75);
    ctx.stroke();

    const bars =
      mode === "studio" && studioWaveform && studioWaveform.length > 0
        ? studioWaveform
        : originalWaveform;
    const count = bars.length || 1;
    const gap = 1.6;
    const barW = Math.max(1.5, w / count - gap);
    const step = w / count;
    const progress = activeDuration > 0 ? Math.min(1, currentTime / activeDuration) : 0;
    const playX = progress * w;

    if (mode === "studio" && studioWaveform && originalWaveform.length > 0) {
      const oStep = w / originalWaveform.length;
      ctx.fillStyle = isLight ? "rgba(100, 116, 139, 0.20)" : "rgba(148, 163, 184, 0.16)";
      for (let i = 0; i < originalWaveform.length; i++) {
        const amp = Math.max(0.03, originalWaveform[i]);
        const bh = amp * (h * 0.78);
        ctx.fillRect(i * oStep, midY - bh / 2, Math.max(1.2, oStep - gap), bh);
      }
    }

    for (let i = 0; i < count; i++) {
      const x = i * step;
      const amp = Math.max(0.03, bars[i] ?? 0.03);
      const bh = amp * (h * 0.8);
      const played = x <= playX;

      if (mode === "studio") {
        ctx.fillStyle = played
          ? isLight
            ? "#059669"
            : "#34d399"
          : isLight
            ? "rgba(5, 150, 105, 0.34)"
            : "rgba(16, 185, 129, 0.42)";
      } else {
        ctx.fillStyle = played
          ? isLight
            ? "#334155"
            : "#cbd5e1"
          : isLight
            ? "rgba(71, 85, 105, 0.32)"
            : "rgba(148, 163, 184, 0.38)";
      }

      const radius = Math.min(2, barW / 2);
      ctx.beginPath();
      ctx.roundRect(x, midY - bh / 2, barW, bh, radius);
      ctx.fill();
    }

    if (hoverInfo) {
      const hx = hoverInfo.ratio * w;
      ctx.save();
      ctx.strokeStyle = isLight ? "rgba(15, 23, 42, 0.42)" : "rgba(248, 250, 252, 0.36)";
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(hx, 0);
      ctx.lineTo(hx, h);
      ctx.stroke();
      ctx.restore();
    }

    ctx.strokeStyle =
      mode === "studio"
        ? isLight
          ? "#047857"
          : "#6ee7b7"
        : isLight
          ? "#0f172a"
          : "#f8fafc";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(playX, 0);
    ctx.lineTo(playX, h);
    ctx.stroke();

    ctx.font = '700 10px ui-monospace, "SF Mono", Menlo, monospace';
    ctx.fillStyle =
      mode === "studio"
        ? isLight
          ? "#047857"
          : "#34d399"
        : isLight
          ? "#475569"
          : "#94a3b8";
    ctx.fillText(
      mode === "studio"
        ? isPreviewSegment
          ? "B · PREVIEW TRAMO (48 kHz)"
          : "B · MODO ESTUDIO (48 kHz)"
        : "A · ORIGINAL",
      12,
      18
    );
  }, [activeDuration, currentTime, hoverInfo, isPreviewSegment, mode, originalDuration, originalWaveform, selection, studioWaveform, theme]);

  return (
    <div className="panel waveform-card">
      <div className="waveform-toolbar">
        <div className="ab-switch" role="group" aria-label="Comparador A/B">
          <SuperTip
            title="Escuchar Original (A)"
            description="Reproduce tu grabación tal cual entró, sin ningún filtro ni mejora."
            shortcut="Tab / B"
          >
            <button
              type="button"
              className={`ab-btn ${mode === "original" ? "active-a" : ""}`}
              onClick={() => switchMode("original")}
            >
              {isPlaying && mode === "original" ? (
                <span className="live-dot live-dot-neutral" aria-hidden="true" />
              ) : null}
              <Volume2 size={14} />
              A · Original
            </button>
          </SuperTip>
          <SuperTip
            title="Escuchar Modo Estudio (B)"
            description="Alterna en tiempo real al sonido limpio, equilibrado y normalizado."
            shortcut="Tab / B"
            tip={!studioWavPath ? "Primero pulsa Mejorar a Modo Estudio." : "Cambia sin pausar para notar la diferencia."}
          >
            <button
              type="button"
              className={`ab-btn ${mode === "studio" ? "active-b" : ""}`}
              disabled={!studioWavPath}
              onClick={() => switchMode("studio")}
            >
              {isPlaying && mode === "studio" ? (
                <span className="live-dot" aria-hidden="true" />
              ) : null}
              <Sparkles size={14} />
              B · Modo Estudio
            </button>
          </SuperTip>
        </div>

        <div className="waveform-right-tools">
          {onSelectionChange && originalDuration > 3 ? (
            <div className="segment-tools">
              <SuperTip
                title={t.selectSegment12}
                description={
                  lang === "es"
                    ? "Selecciona 12 s desde el cursor para probar presets rápidamente (o usa Shift + arrastrar en la onda)."
                    : "Selects 12 s from playhead for fast preset testing (or Shift + drag on waveform)."
                }
              >
                <button
                  type="button"
                  className="seg-btn"
                  onClick={handleSelectQuick12s}
                >
                  <Scissors size={12} />
                  {t.selectSegment12}
                </button>
              </SuperTip>
              {selection ? (
                <>
                  <span className="seg-pill">
                    {formatTime(selection.start)}–{formatTime(selection.end)}
                  </span>
                  {onProcessSegment ? (
                    <button
                      type="button"
                      className="seg-btn seg-btn-accent"
                      onClick={onProcessSegment}
                      disabled={isProcessing}
                    >
                      <Sparkles size={12} />
                      {t.testSegment}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="seg-btn"
                    onClick={() => onSelectionChange(null)}
                    aria-label={t.clearSegment}
                    title={t.clearSegment}
                  >
                    <X size={12} />
                  </button>
                </>
              ) : null}
            </div>
          ) : null}

          <span className="shortcut-hint">
            <span className="kbd">Espacio</span> play
            {studioWavPath ? (
              <>
                {" · "}
                <span className="kbd">Tab</span>/<span className="kbd">B</span> A/B
              </>
            ) : null}
          </span>
        </div>
      </div>

      <div className="waveform-canvas-wrap">
        <canvas
          ref={canvasRef}
          className="waveform-canvas"
          onMouseDown={handleMouseDown}
          onMouseUp={handleMouseUp}
          onClick={handleCanvasClick}
          onMouseMove={handleCanvasMove}
          onMouseLeave={handleCanvasLeave}
          aria-label="Forma de onda interactiva; haz clic para saltar o Shift+arrastrar para elegir tramo"
        />
        {hoverInfo ? (
          <span
            className="waveform-hover-pill"
            style={{
              left: `clamp(34px, ${(hoverInfo.ratio * 100).toFixed(2)}%, calc(100% - 34px))`,
            }}
            aria-hidden="true"
          >
            {formatTime(hoverInfo.time)}
          </span>
        ) : null}
      </div>

      <div className="transport-row">
        <div className="transport-left">
          <SuperTip
            title={isPlaying ? "Pausar reproducción" : "Reproducir audio"}
            description="Escucha el audio desde el cursor actual."
            shortcut="Espacio"
            placement="top"
          >
            <button
              type="button"
              className="play-btn"
              onClick={togglePlay}
              disabled={loadingAudio || Boolean(audioError)}
              aria-label={isPlaying ? "Pausar" : "Reproducir"}
            >
              {isPlaying ? <Pause size={18} /> : <Play size={18} style={{ marginLeft: 2 }} />}
            </button>
          </SuperTip>
          <SuperTip
            title="Volver al inicio"
            description="Coloca el cursor de reproducción en el segundo 00:00."
            placement="top"
          >
            <button
              type="button"
              className="btn btn-ghost"
              onClick={handleRestart}
              disabled={loadingAudio || Boolean(audioError)}
              aria-label="Volver al inicio"
            >
              <RotateCcw size={16} />
            </button>
          </SuperTip>
          <SuperTip
            title="Posición actual / duración total"
            description="Haz clic en la forma de onda para saltar o Shift+arrastra para probar un tramo rápido."
            placement="top"
          >
            <div className="time-readout">
              {formatTime(currentTime)} <span>/ {formatTime(activeDuration)}</span>
            </div>
          </SuperTip>
        </div>

        <span className="shortcut-hint">
          {loadingAudio
            ? "Cargando audio en memoria..."
            : audioError
              ? audioError
              : studioWavPath
                ? "Shift + arrastrar en la onda para probar un tramo rápido"
                : "Procesa el archivo para activar la comparación A/B"}
        </span>
      </div>
    </div>
  );
}
