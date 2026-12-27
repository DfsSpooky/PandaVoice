import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open, save } from "@tauri-apps/plugin-dialog";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileAudio,
  Film,
  FolderOpen,
  FolderPlus,
  Layers,
  Loader2,
  Mic,
  RefreshCw,
  Sparkles,
  Upload,
} from "lucide-react";
import { BackstageView } from "./components/BackstageView";
import { BatchModal } from "./components/BatchModal";
import { MicRecorderModal } from "./components/MicRecorderModal";
import {
  Ribbon,
  type BatchFormat,
  type RibbonTabId,
  type StudioTheme,
} from "./components/Ribbon";
import { SuperTip } from "./components/SuperTip";
import { WaveformABPlayer, type TimeSelection } from "./components/WaveformABPlayer";
import { COPY, readInitialLang, saveLang, type Lang } from "./i18n";
import type {
  AudioStats,
  BatchItemResult,
  BatchProgressEvent,
  Capabilities,
  CustomPreset,
  ExportFormat,
  ExportResult,
  MediaInspection,
  PresetInfo,
  ProcessingOptions,
  ProcessResponse,
  ProgressEvent,
  RecentFile,
  StudioPreset,
  UpdateInfo,
  WatchFolderEvent,
  WatchFolderStatus,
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

const CUSTOM_PRESETS_KEY = "pandavoice-custom-presets";
const RECENT_FILES_KEY = "pandavoice-recent-files";
const RELEASES_API_URL = "https://api.github.com/repos/DfsSpooky/PandaVoice/releases/latest";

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

function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/, "").split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/, "").split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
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
  forceMono: false,
  vocalRiderStrength: 0.5,
  deplosiveStrength: 0.55,
  previewStartSecs: null,
  previewEndSecs: null,
};

function readInitialTheme(): StudioTheme {
  try {
    const saved = localStorage.getItem("pandavoice-theme");
    return saved === "silver" ? "silver" : "obsidian";
  } catch {
    return "obsidian";
  }
}

function readCustomPresets(): CustomPreset[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function readRecentFiles(): RecentFile[] {
  try {
    const raw = localStorage.getItem(RECENT_FILES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [lang, setLang] = useState<Lang>(readInitialLang);
  const [theme, setTheme] = useState<StudioTheme>(readInitialTheme);
  const [activeTab, setActiveTab] = useState<RibbonTabId>("inicio");
  const [ribbonCollapsed, setRibbonCollapsed] = useState(false);
  const [backstageOpen, setBackstageOpen] = useState(false);

  const [presets, setPresets] = useState<PresetInfo[]>([]);
  const [customPresets, setCustomPresets] = useState<CustomPreset[]>(readCustomPresets);
  const [activeCustomPresetId, setActiveCustomPresetId] = useState<string | null>(null);
  const [savePresetModalOpen, setSavePresetModalOpen] = useState(false);
  const [newPresetName, setNewPresetName] = useState("");

  const [recentFiles, setRecentFiles] = useState<RecentFile[]>(readRecentFiles);
  const [recorderOpen, setRecorderOpen] = useState(false);

  const [caps, setCaps] = useState<Capabilities>({ ffmpegAvailable: false, platform: "" });
  const [options, setOptions] = useState<ProcessingOptions>(DEFAULT_OPTIONS);
  const [selection, setSelection] = useState<TimeSelection | null>(null);

  const [media, setMedia] = useState<MediaInspection | null>(null);
  const [result, setResult] = useState<ProcessResponse | null>(null);
  const [lastProcessedKey, setLastProcessedKey] = useState<string | null>(null);
  const [lastExportPath, setLastExportPath] = useState<string | null>(null);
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

  const [watchStatus, setWatchStatus] = useState<WatchFolderStatus>({
    active: false,
    inputDir: null,
    outputDir: null,
    format: "wav24",
    processedCount: 0,
  });
  const [watchInputDir, setWatchInputDir] = useState("");
  const [watchOutputDir, setWatchOutputDir] = useState("");
  const [watchEvents, setWatchEvents] = useState<WatchFolderEvent[]>([]);

  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const t = COPY[lang];

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("pandavoice-theme", theme);
    } catch {
      /* ignore */
    }
  }, [theme]);

  useEffect(() => {
    saveLang(lang);
  }, [lang]);

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(customPresets));
    } catch {
      /* ignore */
    }
  }, [customPresets]);

  useEffect(() => {
    try {
      localStorage.setItem(RECENT_FILES_KEY, JSON.stringify(recentFiles));
    } catch {
      /* ignore */
    }
  }, [recentFiles]);

  const checkForUpdates = useCallback(async (currentVersion: string, silent = false) => {
    if (!silent) setCheckingUpdate(true);
    try {
      const res = await fetch(RELEASES_API_URL, {
        headers: { Accept: "application/vnd.github+json" },
      });
      if (!res.ok) return;
      const data = await res.json();
      const latestRaw = String(data?.tag_name ?? "").replace(/^v/, "");
      const releaseUrl = String(data?.html_url ?? "https://github.com/DfsSpooky/PandaVoice/releases/latest");
      if (latestRaw) {
        setUpdateInfo({
          currentVersion,
          latestVersion: latestRaw,
          releaseUrl,
          hasUpdate: compareSemver(latestRaw, currentVersion) > 0,
          checkedAt: Date.now(),
        });
      }
    } catch {
      /* offline or rate limited */
    } finally {
      if (!silent) setCheckingUpdate(false);
    }
  }, []);

  const loadSingleFile = useCallback(async (filePath: string) => {
    setError(null);
    setNotice(null);
    setResult(null);
    setLastProcessedKey(null);
    setLastExportPath(null);
    setSelection(null);
    setProgress(null);
    setIsInspecting(true);
    setActiveTab("inicio");
    setBackstageOpen(false);
    try {
      const info = await invoke<MediaInspection>("inspect_media", { path: filePath });
      setMedia(info);
      setRecentFiles((prev) => {
        const filtered = prev.filter((item) => item.path !== info.path);
        return [
          { path: info.path, fileName: info.fileName, isVideo: info.isVideo, openedAt: Date.now() },
          ...filtered,
        ].slice(0, 8);
      });
    } catch (e) {
      setError(String(e));
    } finally {
      setIsInspecting(false);
    }
  }, []);

  // Load presets, capabilities, pending CLI/OS files, watch status & silent update check.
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
      .then((c) => {
        setCaps(c);
        void checkForUpdates(c.appVersion ?? "0.1.0", true);
      })
      .catch(() => {
        /* ignore */
      });

    invoke<WatchFolderStatus>("get_watch_folder_status")
      .then((st) => {
        setWatchStatus(st);
        if (st.inputDir) setWatchInputDir(st.inputDir);
        if (st.outputDir) setWatchOutputDir(st.outputDir);
      })
      .catch(() => {
        /* ignore */
      });

    invoke<string[]>("take_pending_open_files")
      .then((files) => {
        if (files.length === 1) {
          void loadSingleFile(files[0]);
        } else if (files.length > 1) {
          setBatchPaths((prev) => Array.from(new Set([...prev, ...files])));
          setActiveTab("lote");
        }
      })
      .catch(() => {
        /* ignore */
      });
  }, [checkForUpdates, loadSingleFile]);

  // Listen to Rust progress, watch-folder, and macOS Open-With events.
  useEffect(() => {
    let unlistenStudio: (() => void) | undefined;
    let unlistenBatch: (() => void) | undefined;
    let unlistenWatch: (() => void) | undefined;
    let unlistenOpen: (() => void) | undefined;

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

    listen<WatchFolderEvent>("watch-folder-event", (event) => {
      setWatchEvents((prev) => [event.payload, ...prev].slice(0, 20));
      setWatchStatus((prev) => ({
        ...prev,
        processedCount: prev.processedCount + (event.payload.ok ? 1 : 0),
      }));
    }).then((fn) => {
      unlistenWatch = fn;
    });

    listen<string[]>("open-external-files", (event) => {
      const files = event.payload;
      if (files.length === 1) {
        void loadSingleFile(files[0]);
      } else if (files.length > 1) {
        setBatchPaths((prev) => Array.from(new Set([...prev, ...files])));
        setActiveTab("lote");
      }
    }).then((fn) => {
      unlistenOpen = fn;
    });

    return () => {
      unlistenStudio?.();
      unlistenBatch?.();
      unlistenWatch?.();
      unlistenOpen?.();
    };
  }, [loadSingleFile]);

  // Native Tauri drag-and-drop.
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
        /* outside Tauri webview */
      });

    return () => {
      unlisten?.();
    };
  }, [loadSingleFile]);

  const handleOpenDialog = useCallback(async () => {
    const selected = await open({
      multiple: true,
      filters: [{ name: "Audio y Video", extensions: Array.from(ACCEPTED_EXTENSIONS) }],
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
  }, [loadSingleFile]);

  const handleBatchAddFiles = async () => {
    const selected = await open({
      multiple: true,
      filters: [{ name: "Audio o Video", extensions: Array.from(ACCEPTED_EXTENSIONS) }],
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
        options: { ...options, previewStartSecs: null, previewEndSecs: null },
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

  const handleWatchPickInput = async () => {
    const dir = await open({ directory: true, multiple: false });
    if (typeof dir === "string") setWatchInputDir(dir);
  };

  const handleWatchPickOutput = async () => {
    const dir = await open({ directory: true, multiple: false });
    if (typeof dir === "string") setWatchOutputDir(dir);
  };

  const handleWatchStart = async () => {
    if (!watchInputDir || !watchOutputDir) return;
    setError(null);
    try {
      const st = await invoke<WatchFolderStatus>("start_watch_folder", {
        inputDir: watchInputDir,
        outputDir: watchOutputDir,
        options: { ...options, previewStartSecs: null, previewEndSecs: null },
        format: batchFormat,
      });
      setWatchStatus(st);
      setWatchEvents([]);
    } catch (e) {
      setError(String(e));
    }
  };

  const handleWatchStop = async () => {
    try {
      const st = await invoke<WatchFolderStatus>("stop_watch_folder");
      setWatchStatus(st);
    } catch (e) {
      setError(String(e));
    }
  };

  const handleSelectPreset = (preset: PresetInfo) => {
    setActiveCustomPresetId(null);
    setOptions({ ...preset.defaults, previewStartSecs: null, previewEndSecs: null });
    setNotice(null);
  };

  const handleSelectCustomPreset = (cp: CustomPreset) => {
    setActiveCustomPresetId(cp.id);
    setOptions({ ...cp.options, previewStartSecs: null, previewEndSecs: null });
    setNotice(null);
  };

  const handleConfirmSavePreset = () => {
    const trimmed = newPresetName.trim();
    if (!trimmed) return;
    const cleanOpts: ProcessingOptions = {
      ...options,
      previewStartSecs: null,
      previewEndSecs: null,
    };
    const cp: CustomPreset = {
      id: `custom-${Date.now()}`,
      name: trimmed,
      createdAt: new Date().toISOString(),
      options: cleanOpts,
    };
    setCustomPresets((prev) => [...prev, cp]);
    setActiveCustomPresetId(cp.id);
    setNewPresetName("");
    setSavePresetModalOpen(false);
    setNotice(`Preset personalizado guardado: "${trimmed}"`);
  };

  const handleDeleteCustomPreset = (id: string) => {
    setCustomPresets((prev) => prev.filter((p) => p.id !== id));
    if (activeCustomPresetId === id) setActiveCustomPresetId(null);
  };

  const handleExportCustomPreset = async () => {
    const dest = await save({
      defaultPath: "pandavoice-preset.json",
      filters: [{ name: "JSON Preset", extensions: ["json"] }],
    });
    if (!dest) return;
    try {
      const payload = {
        name: "PandaVoice Custom Preset",
        version: 1,
        options: { ...options, previewStartSecs: null, previewEndSecs: null },
      };
      await invoke("write_preset_json", {
        path: dest,
        content: JSON.stringify(payload, null, 2),
      });
      setNotice(`Preset exportado en: ${dest}`);
    } catch (e) {
      setError(String(e));
    }
  };

  const handleImportCustomPreset = async () => {
    const picked = await open({
      multiple: false,
      filters: [{ name: "JSON Preset", extensions: ["json"] }],
    });
    if (typeof picked !== "string") return;
    try {
      const raw = await invoke<string>("read_preset_json", { path: picked });
      const parsed = JSON.parse(raw);
      const opts = parsed?.options ?? parsed;
      if (!opts || typeof opts !== "object") {
        throw new Error("El JSON no tiene formato de preset válido.");
      }
      const name = String(parsed?.name || "Preset importado");
      const merged: ProcessingOptions = {
        ...DEFAULT_OPTIONS,
        ...opts,
        previewStartSecs: null,
        previewEndSecs: null,
      };
      const cp: CustomPreset = {
        id: `custom-${Date.now()}`,
        name,
        createdAt: new Date().toISOString(),
        options: merged,
      };
      setCustomPresets((prev) => [...prev, cp]);
      setActiveCustomPresetId(cp.id);
      setOptions(merged);
      setNotice(`Preset importado: "${name}"`);
    } catch (e) {
      setError(String(e));
    }
  };

  const handleUpdateOptions = (patch: Partial<ProcessingOptions>) => {
    setActiveCustomPresetId(null);
    setOptions((prev) => ({ ...prev, ...patch }));
  };

  const handleProcess = useCallback(
    async (segmentOnly?: TimeSelection | null) => {
      if (!media) return;
      setError(null);
      setNotice(null);
      setLastExportPath(null);
      setIsProcessing(true);
      setProgress({ sessionId: media.sessionId, stage: "Iniciando motor Rust...", percent: 2 });

      const effectiveOpts: ProcessingOptions = segmentOnly
        ? { ...options, previewStartSecs: segmentOnly.start, previewEndSecs: segmentOnly.end }
        : { ...options, previewStartSecs: null, previewEndSecs: null };

      const snapshotKey = JSON.stringify({ ...options, previewStartSecs: null, previewEndSecs: null });
      try {
        const res = await invoke<ProcessResponse>("process_studio", {
          sessionId: media.sessionId,
          path: media.path,
          options: effectiveOpts,
        });
        setResult(res);
        setLastProcessedKey(res.isPreviewSegment ? null : snapshotKey);
        setNotice(
          res.isPreviewSegment
            ? "Vista previa de tramo lista. Si te gusta cómo suena, pulsa Procesar archivo completo."
            : "¡Listo en Modo Estudio! Alterna A/B con Tab/B o exporta desde la cinta."
        );
      } catch (e) {
        setError(String(e));
      } finally {
        setIsProcessing(false);
      }
    },
    [media, options]
  );

  const handleExport = useCallback(
    async (format: ExportFormat) => {
      if (!media || !result) return;
      if (result.isPreviewSegment) {
        setError("Primero procesa el archivo completo antes de exportar.");
        return;
      }
      setError(null);
      setNotice(null);
      setLastExportPath(null);

      const baseStem = stemOf(media.fileName);
      const origExt = extOf(media.fileName) || "mp4";
      const map: Record<ExportFormat, { name: string; label: string; exts: string[] }> = {
        wav24: { name: `${baseStem}_studio_24bit.wav`, label: "WAV 24-bit Estudio", exts: ["wav"] },
        wav16_44k: { name: `${baseStem}_studio_44k.wav`, label: "WAV 16-bit 44.1 kHz", exts: ["wav"] },
        mp3: { name: `${baseStem}_studio_320k.mp3`, label: "MP3 320 kbps", exts: ["mp3"] },
        flac: { name: `${baseStem}_studio.flac`, label: "FLAC Lossless", exts: ["flac"] },
        m4a: { name: `${baseStem}_studio.m4a`, label: "M4A / AAC 256 kbps", exts: ["m4a"] },
        video_remux: {
          name: `${baseStem}_studio.${origExt === "mov" ? "mov" : "mp4"}`,
          label: "Video con audio mejorado",
          exts: [origExt === "mov" ? "mov" : "mp4"],
        },
      };
      const cfg = map[format];

      const destination = await save({
        defaultPath: cfg.name,
        filters: [{ name: cfg.label, extensions: cfg.exts }],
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
        setLastExportPath(out.outputPath);
        setNotice(`Exportado correctamente en: ${out.outputPath}`);
      } catch (e) {
        setError(String(e));
      } finally {
        setExporting(null);
      }
    },
    [media, result]
  );

  const handleRevealPath = async (path: string) => {
    try {
      await invoke("reveal_in_folder", { path });
    } catch (e) {
      setError(String(e));
    }
  };

  const handleOpenExternalUrl = async (url: string) => {
    try {
      await invoke("open_external_url", { url });
    } catch (e) {
      setError(String(e));
    }
  };

  // Global studio keyboard shortcuts: Cmd/Ctrl + O, Enter, S, R
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      if (key === "o") {
        e.preventDefault();
        void handleOpenDialog();
      } else if (key === "enter" && media && !isProcessing) {
        e.preventDefault();
        void handleProcess(null);
      } else if (key === "s" && media && result && !result.isPreviewSegment && !exporting) {
        e.preventDefault();
        void handleExport("wav24");
      } else if (key === "r") {
        e.preventDefault();
        setRecorderOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [exporting, handleExport, handleOpenDialog, handleProcess, isProcessing, media, result]);

  const beforeStats: AudioStats | null = result?.beforeStats ?? media?.stats ?? null;
  const afterStats: AudioStats | null = result?.afterStats ?? null;
  const beforeDiag = result?.beforeDiagnosis ?? media?.diagnosis ?? null;
  const afterDiag = result?.afterDiagnosis ?? null;
  const optionsDirty =
    Boolean(result && lastProcessedKey) &&
    JSON.stringify({ ...options, previewStartSecs: null, previewEndSecs: null }) !== lastProcessedKey;
  const stepState = result && !result.isPreviewSegment ? 3 : media ? 2 : 1;

  const presetNameById = (id: StudioPreset) => presets.find((p) => p.id === id)?.name ?? id;

  const statusText =
    isProcessing && progress
      ? `${progress.stage} (${progress.percent}%)`
      : batchRunning && batchProgress
        ? `Lote ${batchProgress.index + 1}/${batchProgress.total}: ${batchProgress.stage} (${batchProgress.percent}%)`
        : isInspecting
          ? "Analizando archivo..."
          : result?.isPreviewSegment
            ? "Vista previa de tramo lista"
            : result
              ? "Modo Estudio listo para exportar"
              : media
                ? "Archivo cargado · Pulsa Mejorar en la cinta"
                : "Listo · Arrastra un audio o video";

  return (
    <div className="office-shell">
      <Ribbon
        lang={lang}
        onToggleLang={() => setLang((l) => (l === "es" ? "en" : "es"))}
        updateInfo={updateInfo}
        onOpenUpdate={() => {
          if (updateInfo?.releaseUrl) {
            void handleOpenExternalUrl(updateInfo.releaseUrl);
          } else {
            setBackstageOpen(true);
          }
        }}
        watchActive={watchStatus.active}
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
        onToggleTheme={() => setTheme((th) => (th === "obsidian" ? "silver" : "obsidian"))}
        caps={caps}
        presets={presets}
        customPresets={customPresets}
        activeCustomPresetId={activeCustomPresetId}
        options={options}
        optionsDirty={optionsDirty}
        onSelectPreset={handleSelectPreset}
        onSelectCustomPreset={handleSelectCustomPreset}
        onSaveCustomPreset={() => {
          setNewPresetName("");
          setSavePresetModalOpen(true);
        }}
        onDeleteCustomPreset={handleDeleteCustomPreset}
        onImportCustomPreset={handleImportCustomPreset}
        onExportCustomPreset={handleExportCustomPreset}
        onUpdateOptions={handleUpdateOptions}
        onResetEq={() => handleUpdateOptions({ warmthDb: 0, clarityDb: 0 })}
        media={media}
        result={result}
        isProcessing={isProcessing}
        progress={progress}
        exporting={exporting}
        onOpenFile={handleOpenDialog}
        onOpenRecorder={() => setRecorderOpen(true)}
        onProcess={() => void handleProcess(null)}
        onExport={(fmt) => void handleExport(fmt)}
        batchCount={batchPaths.length}
        batchFormat={batchFormat}
        batchOutputDir={batchOutputDir}
        batchRunning={batchRunning}
        onBatchAddFiles={handleBatchAddFiles}
        onBatchPickFolder={handleBatchPickFolder}
        onBatchFormatChange={setBatchFormat}
        onBatchRun={handleBatchRun}
      />

      <div className="workspace-stage">
        {backstageOpen ? (
          <BackstageView
            lang={lang}
            onToggleLang={() => setLang((l) => (l === "es" ? "en" : "es"))}
            media={media}
            result={result}
            caps={caps}
            exporting={exporting}
            recentFiles={recentFiles}
            onOpenRecent={(p) => void loadSingleFile(p)}
            updateInfo={updateInfo}
            checkingUpdate={checkingUpdate}
            onCheckUpdates={() => void checkForUpdates(caps.appVersion ?? "0.1.0", false)}
            onOpenReleaseUrl={(url) => void handleOpenExternalUrl(url)}
            onClose={() => setBackstageOpen(false)}
            onOpenFile={handleOpenDialog}
            onExport={(fmt) => void handleExport(fmt)}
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
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  {lastExportPath ? (
                    <button
                      type="button"
                      className="btn"
                      onClick={() => void handleRevealPath(lastExportPath)}
                    >
                      <FolderOpen size={13} />
                      {t.showInFolder}
                    </button>
                  ) : null}
                  <button type="button" className="btn btn-ghost" onClick={() => setNotice(null)}>
                    OK
                  </button>
                </div>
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

            {activeTab === "lote" ? (
              <BatchModal
                lang={lang}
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
                onRevealPath={(p) => void handleRevealPath(p)}
                watchStatus={watchStatus}
                watchInputDir={watchInputDir}
                watchOutputDir={watchOutputDir}
                watchEvents={watchEvents}
                onWatchPickInput={handleWatchPickInput}
                onWatchPickOutput={handleWatchPickOutput}
                onWatchStart={handleWatchStart}
                onWatchStop={handleWatchStop}
              />
            ) : !media ? (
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
                    onClick={() => setRecorderOpen(true)}
                    disabled={isInspecting}
                  >
                    <Mic size={16} />
                    Grabar micrófono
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
                      <strong>Carga o graba</strong>
                      <small>Audio, video o micrófono directo, 100% local y privado.</small>
                    </div>
                  </div>
                  <div className="welcome-step">
                    <span className="welcome-step-num">2</span>
                    <div>
                      <strong>Diagnóstico y estilo</strong>
                      <small>Detectamos ruido, volumen y mic en 1 canal automáticamente.</small>
                    </div>
                  </div>
                  <div className="welcome-step">
                    <span className="welcome-step-num">3</span>
                    <div>
                      <strong>Compara y exporta</strong>
                      <small>Prueba tramos, alterna A/B con Tab/B y exporta en 6 formatos.</small>
                    </div>
                  </div>
                </div>
              </section>
            ) : (
              <div className="document-sheet studio-sheet">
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

                {/* Smart Diagnosis Bar */}
                {beforeDiag ? (
                  <div className="diagnosis-bar" role="status">
                    <div className="diagnosis-left">
                      <span className="diag-score-pill">
                        <Activity size={13} />
                        {t.scoreLabel}: <strong>{beforeDiag.qualityScore}</strong>
                        {afterDiag ? (
                          <>
                            {" → "}
                            <strong className="diag-score-after">{afterDiag.qualityScore}/100</strong>
                          </>
                        ) : (
                          "/100"
                        )}
                      </span>
                      <span className="diag-snr">
                        {t.snrLabel}: <strong>{beforeDiag.estimatedSnrDb.toFixed(0)} dB</strong>
                        {afterDiag ? ` → ${afterDiag.estimatedSnrDb.toFixed(0)} dB` : ""}
                      </span>
                      {beforeDiag.issues.map((code) => (
                        <span className="diag-issue-chip" key={code}>
                          <AlertTriangle size={11} />
                          {t.issues[code] ?? code}
                        </span>
                      ))}
                    </div>
                    <div className="diagnosis-actions">
                      {beforeDiag.singleChannelMic && !options.forceMono ? (
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => handleUpdateOptions({ forceMono: true })}
                        >
                          {t.fixMonoBtn}
                        </button>
                      ) : null}
                      {options.preset !== beforeDiag.suggestedPreset && !result ? (
                        <button
                          type="button"
                          className="btn"
                          onClick={() => {
                            const found = presets.find((p) => p.id === beforeDiag.suggestedPreset);
                            if (found) handleSelectPreset(found);
                          }}
                        >
                          <Sparkles size={12} />
                          {t.applySuggested}: {presetNameById(beforeDiag.suggestedPreset)}
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {result?.isPreviewSegment ? (
                  <div className="dirty-callout" role="status">
                    <span className="dirty-callout-text">
                      <Sparkles size={14} />
                      <strong>{t.previewSegmentBadge}</strong> — estás escuchando solo el fragmento seleccionado.
                    </span>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => void handleProcess(null)}
                      disabled={isProcessing}
                    >
                      {t.processFullFile}
                    </button>
                  </div>
                ) : optionsDirty ? (
                  <div className="dirty-callout" role="status">
                    <span className="dirty-callout-text">
                      <RefreshCw size={14} />
                      Cambiaste los ajustes — pulsa <strong>Reprocesar</strong> para escuchar los nuevos cambios.
                    </span>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => void handleProcess(null)}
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
                    {result && !result.isPreviewSegment ? (
                      <span className="ready-badge">
                        <CheckCircle2 size={13} />
                        Listo para editar
                      </span>
                    ) : null}
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => void handleProcess(null)}
                      disabled={isProcessing}
                    >
                      {isProcessing ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />}
                      {result && !result.isPreviewSegment ? "Reprocesar" : "Mejorar a Modo Estudio"}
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
                  lang={lang}
                  selection={selection}
                  onSelectionChange={setSelection}
                  onProcessSegment={() => {
                    if (selection) void handleProcess(selection);
                  }}
                  isProcessing={isProcessing}
                  isPreviewSegment={Boolean(result?.isPreviewSegment)}
                />

                <div className="telemetry-grid">
                  <div className="meter-box">
                    <div className="meter-title">Original (A)</div>
                    <div className="meter-metrics">
                      <SuperTip title="Volumen percibido (LUFS)" description="Mide qué tan fuerte suena tu voz para el oído humano." placement="top">
                        <div>
                          <span>Volumen</span>
                          <strong>{beforeStats ? formatLufs(beforeStats.integratedLufs) : "—"}</strong>
                        </div>
                      </SuperTip>
                      <SuperTip title="Pico real (dBTP)" description="El punto más alto de volumen del archivo." placement="top">
                        <div>
                          <span>Pico real</span>
                          <strong>{beforeStats ? formatDbtp(beforeStats.truePeakDbtp) : "—"}</strong>
                        </div>
                      </SuperTip>
                      <SuperTip title="Duración original" description="Tiempo total de la grabación." placement="top">
                        <div>
                          <span>Duración</span>
                          <strong>{beforeStats ? formatDuration(beforeStats.durationSecs) : "—"}</strong>
                        </div>
                      </SuperTip>
                      <SuperTip title="Frecuencia original" description="PandaVoice estandariza la salida a 48 kHz." placement="top">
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
                        <span className="safe-peak-pill">
                          <CheckCircle2 size={11} />
                          Sin distorsión
                        </span>
                      ) : afterStats ? (
                        <Sparkles size={12} />
                      ) : null}
                    </div>
                    <div className="meter-metrics">
                      <div>
                        <span>Volumen</span>
                        <strong>{afterStats ? formatLufs(afterStats.integratedLufs) : "—"}</strong>
                      </div>
                      <div>
                        <span>Pico real</span>
                        <strong>{afterStats ? formatDbtp(afterStats.truePeakDbtp) : "—"}</strong>
                      </div>
                      <div>
                        <span>Duración</span>
                        <strong>{afterStats ? formatDuration(afterStats.durationSecs) : "—"}</strong>
                      </div>
                      <div>
                        <span>Salida</span>
                        <strong>
                          {afterStats
                            ? `48 kHz · ${afterStats.channels === 1 ? "Mono" : "Estéreo"}`
                            : "—"}
                        </strong>
                      </div>
                    </div>
                  </div>
                </div>

                {result && !result.isPreviewSegment ? (
                  <div className="quick-export-bar">
                    <span className="quick-export-label">
                      Ganancia aplicada:{" "}
                      <strong>
                        {result.appliedGainDb >= 0 ? "+" : ""}
                        {result.appliedGainDb.toFixed(1)} dB
                      </strong>
                    </span>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <button type="button" className="btn" disabled={Boolean(exporting)} onClick={() => void handleExport("wav24")}>
                        <Download size={14} /> WAV 24b
                      </button>
                      <button type="button" className="btn" disabled={Boolean(exporting)} onClick={() => void handleExport("wav16_44k")}>
                        <Download size={14} /> WAV 16b
                      </button>
                      <button type="button" className="btn" disabled={!caps.ffmpegAvailable || Boolean(exporting)} onClick={() => void handleExport("mp3")}>
                        <FileAudio size={14} /> MP3
                      </button>
                      <button type="button" className="btn" disabled={!caps.ffmpegAvailable || Boolean(exporting)} onClick={() => void handleExport("flac")}>
                        <FileAudio size={14} /> FLAC
                      </button>
                      <button type="button" className="btn" disabled={!caps.ffmpegAvailable || Boolean(exporting)} onClick={() => void handleExport("m4a")}>
                        <FileAudio size={14} /> M4A
                      </button>
                      {media.isVideo ? (
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={!caps.ffmpegAvailable || Boolean(exporting)}
                          onClick={() => void handleExport("video_remux")}
                        >
                          <Film size={14} /> Video + Audio
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </main>
        )}
      </div>

      {/* Inline Save Custom Preset Modal */}
      {savePresetModalOpen ? (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Guardar preset personalizado">
          <div className="modal-card" style={{ maxWidth: 400 }}>
            <div className="modal-header">
              <div>
                <h3>Guardar preset personalizado</h3>
                <p>Se guardará en la galería de Inicio con tus ajustes actuales.</p>
              </div>
            </div>
            <div style={{ padding: "14px 18px" }}>
              <input
                type="text"
                className="preset-name-input"
                placeholder="Ej. Mi mic podcast"
                value={newPresetName}
                onChange={(e) => setNewPresetName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleConfirmSavePreset();
                  if (e.key === "Escape") setSavePresetModalOpen(false);
                }}
                autoFocus
              />
            </div>
            <div className="modal-footer">
              <button type="button" className="btn" onClick={() => setSavePresetModalOpen(false)}>
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleConfirmSavePreset}
                disabled={!newPresetName.trim()}
              >
                Guardar
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Microphone Recorder Modal */}
      {recorderOpen ? (
        <MicRecorderModal
          lang={lang}
          onClose={() => setRecorderOpen(false)}
          onRecorded={(wavPath) => {
            setRecorderOpen(false);
            void loadSingleFile(wavPath);
          }}
        />
      ) : null}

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
            <span className="sb-item">
              {formatLufs(beforeStats.integratedLufs)}
              {afterStats ? ` → ${formatLufs(afterStats.integratedLufs)}` : ""}
            </span>
          ) : null}
          {afterStats ? (
            <>
              <span className="sb-sep" />
              <span className="sb-item">{formatDbtp(afterStats.truePeakDbtp)}</span>
            </>
          ) : null}
          <span className="sb-sep" />
          <span className="sb-item">v{caps.appVersion ?? "0.1.0"}</span>
          <span className="sb-sep" />
          <span className="sb-item">Espacio: Play · Tab/B: A/B</span>
        </div>
      </footer>
    </div>
  );
}
