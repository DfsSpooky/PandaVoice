import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open, save } from "@tauri-apps/plugin-dialog";
import {
  CheckCircle2,
  Download,
  FileAudio,
  Film,
  FolderPlus,
  Layers,
  Loader2,
  RefreshCw,
  Sparkles,
  Upload,
} from "lucide-react";
import { BackstageView } from "./components/BackstageView";
import { BatchModal } from "./components/BatchModal";
import {
  Ribbon,
  type BatchFormat,
  type RibbonTabId,
  type StudioTheme,
} from "./components/Ribbon";
import { SuperTip } from "./components/SuperTip";
import { WaveformABPlayer } from "./components/WaveformABPlayer";
import type {
  AudioStats,
  BatchItemResult,
  BatchProgressEvent,
  Capabilities,
  ExportResult,
  MediaInspection,
  PresetInfo,
  ProcessingOptions,
  ProcessResponse,
  ProgressEvent,
} from "./types";

const ACCEPTED_EXTENSIONS = new Set([
  "wav",
  "mp3",
  "m4a",
  "flac",
  "ogg",
  "aac",
  "aiff",
  "opus",
  "mp4",
  "mov",
  "mkv",
  "webm",
  "m4v",
  "avi",
]);

function extOf(path: string): string {
  const parts = path.split(".");
  return parts.length > 1 ? parts[parts.length - 1].toLowerCase() : "";
}

function stemOf(fileName: string): string {
  const idx = fileName.lastIndexOf(".");
  return idx > 0 ? fileName.slice(0, idx) : fileName;
}

function formatDuration(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function formatLufs(v: number): string {
  if (!Number.isFinite(v) || v <= -69) return "—";
  return `${v.toFixed(1)} LUFS`;
}

function formatDbtp(v: number): string {
  if (!Number.isFinite(v) || v <= -69) return "—";
  return `${v.toFixed(2)} dBTP`;
}

const DEFAULT_OPTIONS: ProcessingOptions = {
  preset: "podcast_warm",
  intensity: 0.85,
  denoiseStrength: 0.96,
  dereverbStrength: 0.55,
  targetLufs: -16,
  trimSilences: false,
  deesserStrength: 0.55,
  warmthDb: 0,
  clarityDb: 0,
};

function readInitialTheme(): StudioTheme {
  try {
    const saved = localStorage.getItem("pandavoice-theme");
    return saved === "silver" ? "silver" : "obsidian";
  } catch {
    return "obsidian";
  }
}

export default function App() {
  const [theme, setTheme] = useState<StudioTheme>(readInitialTheme);
  const [activeTab, setActiveTab] = useState<RibbonTabId>("inicio");
  const [ribbonCollapsed, setRibbonCollapsed] = useState(false);
  const [backstageOpen, setBackstageOpen] = useState(false);

  const [presets, setPresets] = useState<PresetInfo[]>([]);
  const [caps, setCaps] = useState<Capabilities>({ ffmpegAvailable: false, platform: "" });
  const [options, setOptions] = useState<ProcessingOptions>(DEFAULT_OPTIONS);

  const [media, setMedia] = useState<MediaInspection | null>(null);
  const [result, setResult] = useState<ProcessResponse | null>(null);
  const [lastProcessedKey, setLastProcessedKey] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isInspecting, setIsInspecting] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<ProgressEvent | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);

  const [batchPaths, setBatchPaths] = useState<string[]>([]);
  const [batchOutputDir, setBatchOutputDir] = useState("");
  const [batchFormat, setBatchFormat] = useState<BatchFormat>("wav24");
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchResults, setBatchResults] = useState<BatchItemResult[] | null>(null);
  const [batchProgress, setBatchProgress] = useState<BatchProgressEvent | null>(null);
  const [batchError, setBatchError] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Sync theme attribute on <html> and persist preference.
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("pandavoice-theme", theme);
    } catch {
      /* ignore storage errors */
    }
  }, [theme]);

  // Load presets & capabilities from Rust backend on mount.
  useEffect(() => {
    invoke<PresetInfo[]>("get_presets")
      .then((list) => {
        setPresets(list);
        if (list.length > 0) {
          setOptions(list[0].defaults);
        }
      })
      .catch((e) => setError(`Error cargando presets: ${String(e)}`));

    invoke<Capabilities>("check_capabilities")
      .then(setCaps)
      .catch(() => {
        /* ignore */
      });
  }, []);

  // Listen to Rust processing progress events.
  useEffect(() => {
    let unlistenStudio: (() => void) | undefined;
    let unlistenBatch: (() => void) | undefined;

    listen<ProgressEvent>("studio-progress", (event) => {
      setProgress(event.payload);
    }).then((fn) => {
      unlistenStudio = fn;
    });

    listen<BatchProgressEvent>("batch-progress", (event) => {
      setBatchProgress(event.payload);
    }).then((fn) => {
      unlistenBatch = fn;
    });

    return () => {
      unlistenStudio?.();
      unlistenBatch?.();
    };
  }, []);

  const loadSingleFile = useCallback(async (filePath: string) => {
    setError(null);
    setNotice(null);
    setResult(null);
    setLastProcessedKey(null);
    setProgress(null);
    setIsInspecting(true);
    setActiveTab("inicio");
    setBackstageOpen(false);
    try {
      const info = await invoke<MediaInspection>("inspect_media", { path: filePath });
      setMedia(info);
    } catch (e) {
      setError(String(e));
    } finally {
      setIsInspecting(false);
    }
  }, []);

  // Native Tauri drag-and-drop (macOS & Windows).
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    getCurrentWebview()
      .onDragDropEvent((event) => {
        if (event.payload.type === "over") {
          setIsDragging(true);
        } else if (event.payload.type === "leave") {
          setIsDragging(false);
        } else if (event.payload.type === "drop") {
          setIsDragging(false);
          const valid = event.payload.paths.filter((p) => ACCEPTED_EXTENSIONS.has(extOf(p)));
          if (valid.length === 0) {
            setError(
              "Formato no compatible. Usa WAV, MP3, M4A, FLAC, OGG, MP4, MOV, MKV o WEBM."
            );
            return;
          }
          if (valid.length === 1) {
            void loadSingleFile(valid[0]);
          } else {
            setBatchPaths((prev) => Array.from(new Set([...prev, ...valid])));
            setBatchResults(null);
            setActiveTab("lote");
            setBackstageOpen(false);
          }
        }
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {
        /* running outside Tauri webview */
      });

    return () => {
      unlisten?.();
    };
  }, [loadSingleFile]);

  const handleOpenDialog = async () => {
    const selected = await open({
      multiple: true,
      filters: [
        {
          name: "Audio y Video",
          extensions: Array.from(ACCEPTED_EXTENSIONS),
        },
      ],
    });
    if (!selected) return;
    if (Array.isArray(selected)) {
      if (selected.length === 1) {
        await loadSingleFile(selected[0]);
      } else if (selected.length > 1) {
        setBatchPaths((prev) => Array.from(new Set([...prev, ...selected])));
        setBatchResults(null);
        setActiveTab("lote");
      }
    } else if (typeof selected === "string") {
      await loadSingleFile(selected);
    }
  };

  const handleBatchAddFiles = async () => {
    const selected = await open({
      multiple: true,
      filters: [
        {
          name: "Audio o Video",
          extensions: Array.from(ACCEPTED_EXTENSIONS),
        },
      ],
    });
    if (Array.isArray(selected) && selected.length > 0) {
      setBatchPaths((prev) => Array.from(new Set([...prev, ...selected])));
      setBatchResults(null);
    } else if (typeof selected === "string") {
      setBatchPaths((prev) => Array.from(new Set([...prev, selected])));
      setBatchResults(null);
    }
    setActiveTab("lote");
  };

  const handleBatchPickFolder = async () => {
    const dir = await open({ directory: true, multiple: false });
    if (typeof dir === "string") {
      setBatchOutputDir(dir);
    }
  };

  const handleBatchRun = async () => {
    if (batchPaths.length === 0) return;
    let targetDir = batchOutputDir;
    if (!targetDir) {
      const dir = await open({ directory: true, multiple: false });
      if (typeof dir !== "string") return;
      targetDir = dir;
      setBatchOutputDir(dir);
    }
    setBatchRunning(true);
    setBatchError(null);
    setBatchResults(null);
    try {
      const res = await invoke<BatchItemResult[]>("batch_process", {
        paths: batchPaths,
        outputDir: targetDir,
        options,
        format: batchFormat,
      });
      setBatchResults(res);
      setNotice(`Lote finalizado: ${res.filter((r) => r.ok).length}/${res.length} archivos listos.`);
    } catch (e) {
      setBatchError(String(e));
    } finally {
      setBatchRunning(false);
    }
  };

  const handleSelectPreset = (preset: PresetInfo) => {
    setOptions({ ...preset.defaults });
    setNotice(null);
  };

  const handleUpdateOptions = (patch: Partial<ProcessingOptions>) => {
    setOptions((prev) => ({ ...prev, ...patch }));
  };

  const handleProcess = async () => {
    if (!media) return;
    setError(null);
    setNotice(null);
    setIsProcessing(true);
    setProgress({ sessionId: media.sessionId, stage: "Iniciando motor Rust...", percent: 2 });
    const snapshotKey = JSON.stringify(options);
    try {
      const res = await invoke<ProcessResponse>("process_studio", {
        sessionId: media.sessionId,
        path: media.path,
        options,
      });
      setResult(res);
      setLastProcessedKey(snapshotKey);
      setNotice("¡Listo en Modo Estudio! Alterna A/B con Tab o exporta desde la cinta.");
    } catch (e) {
      setError(String(e));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleExport = async (format: "wav24" | "mp3" | "video_remux") => {
    if (!media || !result) return;
    setError(null);
    setNotice(null);

    const baseStem = stemOf(media.fileName);
    const origExt = extOf(media.fileName) || "mp4";
    const defaultName =
      format === "wav24"
        ? `${baseStem}_studio_24bit.wav`
        : format === "mp3"
          ? `${baseStem}_studio_320k.mp3`
          : `${baseStem}_studio.${origExt === "mov" ? "mov" : "mp4"}`;

    const filters =
      format === "wav24"
        ? [{ name: "WAV 24-bit Estudio", extensions: ["wav"] }]
        : format === "mp3"
          ? [{ name: "MP3 320 kbps", extensions: ["mp3"] }]
          : [{ name: "Video con audio mejorado", extensions: [origExt === "mov" ? "mov" : "mp4"] }];

    const destination = await save({
      defaultPath: defaultName,
      filters,
    });
    if (!destination) return;

    setExporting(format);
    try {
      const out = await invoke<ExportResult>("export_audio", {
        studioWavPath: result.studioWavPath,
        originalPath: media.path,
        destinationPath: destination,
        format,
      });
      setNotice(`Exportado correctamente en: ${out.outputPath}`);
    } catch (e) {
      setError(String(e));
    } finally {
      setExporting(null);
    }
  };

  const beforeStats: AudioStats | null = result?.beforeStats ?? media?.stats ?? null;
  const afterStats: AudioStats | null = result?.afterStats ?? null;
  const optionsDirty =
    Boolean(result && lastProcessedKey) && JSON.stringify(options) !== lastProcessedKey;
  const stepState = result ? 3 : media ? 2 : 1;
  const statusText = isProcessing && progress
    ? `${progress.stage} (${progress.percent}%)`
    : batchRunning && batchProgress
      ? `Lote ${batchProgress.index + 1}/${batchProgress.total}: ${batchProgress.stage} (${batchProgress.percent}%)`
      : isInspecting
        ? "Analizando archivo..."
        : result
          ? "Modo Estudio listo para exportar"
          : media
            ? "Archivo cargado · Pulsa Mejorar en la cinta"
            : "Listo · Arrastra un audio o video";

  return (
    <div className="office-shell">
      <Ribbon
        activeTab={activeTab}
        onTabChange={(tab) => {
          setBackstageOpen(false);
          setActiveTab(tab);
        }}
        collapsed={ribbonCollapsed}
        onToggleCollapse={() => setRibbonCollapsed((v) => !v)}
        onOpenBackstage={() => setBackstageOpen((v) => !v)}
        backstageOpen={backstageOpen}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === "obsidian" ? "silver" : "obsidian"))}
        caps={caps}
        presets={presets}
        options={options}
        optionsDirty={optionsDirty}
        onSelectPreset={handleSelectPreset}
        onUpdateOptions={handleUpdateOptions}
        onResetEq={() => handleUpdateOptions({ warmthDb: 0, clarityDb: 0 })}
        media={media}
        result={result}
        isProcessing={isProcessing}
        progress={progress}
        exporting={exporting}
        onOpenFile={handleOpenDialog}
        onProcess={handleProcess}
        onExport={handleExport}
        batchCount={batchPaths.length}
        batchFormat={batchFormat}
        batchOutputDir={batchOutputDir}
        batchRunning={batchRunning}
        onBatchAddFiles={handleBatchAddFiles}
        onBatchPickFolder={handleBatchPickFolder}
        onBatchFormatChange={setBatchFormat}
        onBatchRun={handleBatchRun}
      />

      {/* Central Office Workspace / Document Stage */}
      <div className="workspace-stage">
        {backstageOpen ? (
          <BackstageView
            media={media}
            result={result}
            caps={caps}
            exporting={exporting}
            onClose={() => setBackstageOpen(false)}
            onOpenFile={handleOpenDialog}
            onExport={handleExport}
            onOpenBatch={() => setActiveTab("lote")}
          />
        ) : (
          <main className="stage-inner">
            {error ? (
              <div className="banner error" role="alert">
                <span>{error}</span>
                <button type="button" className="btn btn-ghost" onClick={() => setError(null)}>
                  Cerrar
                </button>
              </div>
            ) : null}

            {notice ? (
              <div className="banner success" role="status">
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                  <CheckCircle2 size={15} />
                  {notice}
                </span>
                <button type="button" className="btn btn-ghost" onClick={() => setNotice(null)}>
                  OK
                </button>
              </div>
            ) : null}

            {isProcessing && progress ? (
              <div className="progress-banner" role="status" aria-live="polite">
                <div className="progress-meta">
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                    <Loader2 size={14} className="spin" />
                    {progress.stage}
                  </span>
                  <strong>{progress.percent}%</strong>
                </div>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${progress.percent}%` }} />
                </div>
              </div>
            ) : null}

            {/* Active Batch View when Lote tab is selected */}
            {activeTab === "lote" ? (
              <BatchModal
                paths={batchPaths}
                outputDir={batchOutputDir}
                format={batchFormat}
                running={batchRunning}
                results={batchResults}
                progress={batchProgress}
                error={batchError}
                onAddFiles={handleBatchAddFiles}
                onPickFolder={handleBatchPickFolder}
                onRun={handleBatchRun}
                onRemoveFile={(p) =>
                  setBatchPaths((prev) => prev.filter((item) => item !== p))
                }
              />
            ) : !media ? (
              /* Empty Document Sheet (DropZone) */
              <section
                className={`document-sheet dropzone ${isDragging ? "dragging" : ""}`}
                aria-label="Zona para arrastrar archivos"
              >
                <div className="dropzone-icon">
                  {isInspecting ? <Loader2 size={32} className="spin" /> : <Upload size={32} />}
                </div>
                <h2>
                  {isInspecting
                    ? "Analizando tu grabación…"
                    : "Arrastra tu audio o video aquí"}
                </h2>
                <p>
                  Usa la <strong>Cinta superior</strong> al estilo clásico de Office 2010:
                  elige un estilo en <em>Inicio</em>, afina la voz en <em>Limpieza IA</em> y{" "}
                  <em>Mastering</em>, y exporta listo para editar.
                </p>
                <div className="dropzone-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ padding: "10px 20px", fontSize: 13 }}
                    onClick={handleOpenDialog}
                    disabled={isInspecting}
                  >
                    <FolderPlus size={16} />
                    Seleccionar archivo
                  </button>
                  <button
                    type="button"
                    className="btn"
                    style={{ padding: "10px 18px", fontSize: 13 }}
                    onClick={() => setActiveTab("lote")}
                    disabled={isInspecting}
                  >
                    <Layers size={16} />
                    Ir a Modo Lote
                  </button>
                </div>
                <div className="format-chips">
                  {["WAV", "MP3", "M4A", "FLAC", "OGG", "MP4", "MOV", "MKV", "WEBM"].map((fmt) => (
                    <span className="chip" key={fmt}>
                      {fmt}
                    </span>
                  ))}
                </div>

                <div className="welcome-steps" aria-label="Cómo funciona en 3 pasos">
                  <div className="welcome-step">
                    <span className="welcome-step-num">1</span>
                    <div>
                      <strong>Carga tu archivo</strong>
                      <small>Audio o video desde tu equipo, 100% local y privado.</small>
                    </div>
                  </div>
                  <div className="welcome-step">
                    <span className="welcome-step-num">2</span>
                    <div>
                      <strong>Elige un estilo</strong>
                      <small>Podcast, YouTube, Radio o Natural desde la cinta Inicio.</small>
                    </div>
                  </div>
                  <div className="welcome-step">
                    <span className="welcome-step-num">3</span>
                    <div>
                      <strong>Compara y exporta</strong>
                      <small>Alterna A/B con Tab y descarga en 24-bit listo para editar.</small>
                    </div>
                  </div>
                </div>
              </section>
            ) : (
              /* Active Studio Document Sheet */
              <div className="document-sheet studio-sheet">
                {/* Friendly 3-Step Workflow Stepper */}
                <ol className="workflow-stepper" aria-label="Pasos del flujo de estudio">
                  <li className={stepState >= 1 ? (stepState > 1 ? "done" : "current") : ""}>
                    <span className="ws-badge">{stepState > 1 ? <CheckCircle2 size={12} /> : "1"}</span>
                    <span>Archivo cargado</span>
                  </li>
                  <li className={stepState >= 2 ? (stepState > 2 ? "done" : "current") : ""}>
                    <span className="ws-badge">{stepState > 2 ? <CheckCircle2 size={12} /> : "2"}</span>
                    <span>Mejorar a Modo Estudio</span>
                  </li>
                  <li className={stepState >= 3 ? "done" : ""}>
                    <span className="ws-badge">{stepState >= 3 ? <CheckCircle2 size={12} /> : "3"}</span>
                    <span>Comparar A/B y Exportar</span>
                  </li>
                </ol>

                {optionsDirty ? (
                  <div className="dirty-callout" role="status">
                    <span className="dirty-callout-text">
                      <RefreshCw size={14} />
                      Cambiaste los ajustes — pulsa <strong>Reprocesar</strong> para escuchar los nuevos cambios.
                    </span>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={handleProcess}
                      disabled={isProcessing}
                    >
                      <Sparkles size={14} />
                      Reprocesar ahora
                    </button>
                  </div>
                ) : null}

                <div className="file-header">
                  <div className="file-meta">
                    <div className="file-icon">
                      {media.isVideo ? <Film size={19} /> : <FileAudio size={19} />}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <h2 className="file-name" title={media.path}>
                        {media.fileName}
                      </h2>
                      <p className="file-specs">
                        {media.isVideo ? "VIDEO" : "AUDIO"} · {media.stats.sampleRate} Hz ·{" "}
                        {media.stats.channels === 1 ? "Mono" : "Estéreo"} ·{" "}
                        {formatDuration(media.stats.durationSecs)}
                      </p>
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                    {result ? (
                      <span className="ready-badge">
                        <CheckCircle2 size={13} />
                        Listo para editar
                      </span>
                    ) : null}
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={handleProcess}
                      disabled={isProcessing}
                    >
                      {isProcessing ? (
                        <Loader2 size={15} className="spin" />
                      ) : (
                        <Sparkles size={15} />
                      )}
                      {result ? "Reprocesar" : "Mejorar a Modo Estudio"}
                    </button>
                  </div>
                </div>

                <WaveformABPlayer
                  originalWavPath={media.previewWavPath}
                  studioWavPath={result?.studioPreviewPath ?? null}
                  originalWaveform={result?.beforeWaveform ?? media.waveform}
                  studioWaveform={result?.afterWaveform ?? null}
                  originalDuration={beforeStats?.durationSecs ?? media.stats.durationSecs}
                  studioDuration={afterStats?.durationSecs ?? null}
                  theme={theme}
                />

                {/* Sleek Studio Telemetry Strip (Before -> After) */}
                <div className="telemetry-grid">
                  <div className="meter-box">
                    <div className="meter-title">Original (A)</div>
                    <div className="meter-metrics">
                      <SuperTip
                        title="Volumen percibido (LUFS)"
                        description="Mide qué tan fuerte suena tu voz para el oído humano. Las plataformas suelen pedir entre -14 y -16 LUFS."
                        placement="top"
                      >
                        <div>
                          <span>Volumen</span>
                          <strong>{beforeStats ? formatLufs(beforeStats.integratedLufs) : "—"}</strong>
                        </div>
                      </SuperTip>
                      <SuperTip
                        title="Pico real (dBTP)"
                        description="El punto más alto de volumen del archivo. Si supera 0.0 dBTP puede sonar saturado o distorsionado."
                        placement="top"
                      >
                        <div>
                          <span>Pico real</span>
                          <strong>{beforeStats ? formatDbtp(beforeStats.truePeakDbtp) : "—"}</strong>
                        </div>
                      </SuperTip>
                      <SuperTip
                        title="Duración original"
                        description="Tiempo total de la grabación antes de recortar silencios (si activas esa opción)."
                        placement="top"
                      >
                        <div>
                          <span>Duración</span>
                          <strong>{beforeStats ? formatDuration(beforeStats.durationSecs) : "—"}</strong>
                        </div>
                      </SuperTip>
                      <SuperTip
                        title="Frecuencia original"
                        description="Cantidad de muestras por segundo del archivo original. PandaVoice la estandariza a 48 kHz."
                        placement="top"
                      >
                        <div>
                          <span>Formato</span>
                          <strong>{beforeStats ? `${beforeStats.sampleRate / 1000} kHz` : "—"}</strong>
                        </div>
                      </SuperTip>
                    </div>
                  </div>

                  <div className={`meter-box ${afterStats ? "studio" : ""}`}>
                    <div className="meter-title">
                      <span>Modo Estudio (B)</span>
                      {afterStats && afterStats.truePeakDbtp <= -0.95 ? (
                        <SuperTip
                          title="Protección anti-distorsión activa"
                          description="El limitador True-Peak mantiene la señal por debajo de -1.0 dBTP para que nunca sature en YouTube, Spotify ni celulares."
                          placement="top"
                        >
                          <span className="safe-peak-pill">
                            <CheckCircle2 size={11} />
                            Sin distorsión
                          </span>
                        </SuperTip>
                      ) : afterStats ? (
                        <Sparkles size={12} />
                      ) : null}
                    </div>
                    <div className="meter-metrics">
                      <SuperTip
                        title="Volumen normalizado (LUFS)"
                        description="Nivel final ajustado con estándar profesional EBU R128 para sonar consistente en cualquier plataforma."
                        placement="top"
                      >
                        <div>
                          <span>Volumen</span>
                          <strong>{afterStats ? formatLufs(afterStats.integratedLufs) : "—"}</strong>
                        </div>
                      </SuperTip>
                      <SuperTip
                        title="Pico real final (dBTP)"
                        description="Límite de seguridad de -1.0 dBTP para evitar saturación al subir a redes o convertir a MP3/AAC."
                        placement="top"
                      >
                        <div>
                          <span>Pico real</span>
                          <strong>{afterStats ? formatDbtp(afterStats.truePeakDbtp) : "—"}</strong>
                        </div>
                      </SuperTip>
                      <SuperTip
                        title="Duración final"
                        description="Si activaste «Recortar silencios», verás aquí cuánto tiempo se ahorró."
                        placement="top"
                      >
                        <div>
                          <span>Duración</span>
                          <strong>{afterStats ? formatDuration(afterStats.durationSecs) : "—"}</strong>
                        </div>
                      </SuperTip>
                      <SuperTip
                        title="Formato de salida"
                        description="48 kHz / 24-bit es el estándar profesional de video y podcast (Premiere, DaVinci, Final Cut, CapCut)."
                        placement="top"
                      >
                        <div>
                          <span>Salida</span>
                          <strong>{afterStats ? "48 kHz / 24b" : "—"}</strong>
                        </div>
                      </SuperTip>
                    </div>
                  </div>
                </div>

                {result ? (
                  <div className="quick-export-bar">
                    <SuperTip
                      title="Ganancia automática aplicada"
                      description="Cuantos decibelios (dB) se subió o bajó el volumen general después de limpiar el ruido para llegar a tu objetivo LUFS."
                      placement="top"
                    >
                      <span className="quick-export-label">
                        Ganancia aplicada:{" "}
                        <strong>
                          {result.appliedGainDb >= 0 ? "+" : ""}
                          {result.appliedGainDb.toFixed(1)} dB
                        </strong>
                      </span>
                    </SuperTip>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <SuperTip
                        title="Guardar WAV 24-bit"
                        description="Máxima calidad sin pérdida para importar en tu editor de video."
                        placement="top"
                      >
                        <button
                          type="button"
                          className="btn"
                          disabled={Boolean(exporting)}
                          onClick={() => handleExport("wav24")}
                        >
                          <Download size={14} />
                          WAV 24-bit
                        </button>
                      </SuperTip>
                      {media.isVideo ? (
                        <SuperTip
                          title="Exportar video listo"
                          description="Conserva la imagen original intacta y reemplaza solo el audio en segundos."
                          placement="top"
                        >
                          <button
                            type="button"
                            className="btn btn-primary"
                            disabled={!caps.ffmpegAvailable || Boolean(exporting)}
                            onClick={() => handleExport("video_remux")}
                          >
                            <Film size={14} />
                            Video con Audio Mejorado
                          </button>
                        </SuperTip>
                      ) : null}
                      <SuperTip
                        title="Guardar MP3 320 kbps"
                        description="Versión ligera universal para compartir rápido o subir a plataformas."
                        placement="top"
                      >
                        <button
                          type="button"
                          className="btn"
                          disabled={!caps.ffmpegAvailable || Boolean(exporting)}
                          onClick={() => handleExport("mp3")}
                        >
                          <FileAudio size={14} />
                          MP3 320 kbps
                        </button>
                      </SuperTip>
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </main>
        )}
      </div>

      {/* Classic Office 2010 Bottom Status Bar */}
      <footer className="office-statusbar" role="status" aria-live="polite">
        <div className="sb-left">
          <span className="sb-item sb-strong">{statusText}</span>
          {media ? (
            <>
              <span className="sb-sep" />
              <span className="sb-item">
                {media.stats.sampleRate} Hz · {media.stats.channels === 1 ? "Mono" : "Estéreo"}
              </span>
            </>
          ) : null}
        </div>
        <div className="sb-right">
          {beforeStats ? (
            <SuperTip
              title="Comparación de volumen (LUFS)"
              description="Muestra el volumen original (izquierda) y el volumen normalizado tras procesar (derecha)."
              placement="top"
            >
              <span className="sb-item">
                {formatLufs(beforeStats.integratedLufs)}
                {afterStats ? ` → ${formatLufs(afterStats.integratedLufs)}` : ""}
              </span>
            </SuperTip>
          ) : null}
          {afterStats ? (
            <>
              <span className="sb-sep" />
              <SuperTip
                title="Pico real de seguridad (dBTP)"
                description="Valores por debajo de -1.0 dBTP garantizan que el audio no distorsione en ninguna plataforma."
                placement="top"
              >
                <span className="sb-item">{formatDbtp(afterStats.truePeakDbtp)}</span>
              </SuperTip>
            </>
          ) : null}
          <span className="sb-sep" />
          <span className="sb-item">v{caps.appVersion ?? "0.1.0"}</span>
          <span className="sb-sep" />
          <span className="sb-item">Espacio: Play · Tab: A/B</span>
        </div>
      </footer>
    </div>
  );
}
