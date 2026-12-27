import { useEffect, useRef } from "react";
import {
  AudioLines,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Feather,
  FileAudio,
  Film,
  FolderOpen,
  FolderPlus,
  Gauge,
  Layers,
  Loader2,
  Mic,
  Moon,
  Radio,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Tv,
  Wand2,
  Waves,
} from "lucide-react";
import { SuperTip } from "./SuperTip";
import type {
  Capabilities,
  MediaInspection,
  PresetInfo,
  ProcessingOptions,
  ProcessResponse,
  ProgressEvent,
  StudioPreset,
} from "../types";

export type RibbonTabId = "inicio" | "limpieza" | "mastering" | "exportar" | "lote";
export type StudioTheme = "obsidian" | "silver";
export type BatchFormat = "wav24" | "mp3" | "video_remux";

interface RibbonProps {
  activeTab: RibbonTabId;
  onTabChange: (tab: RibbonTabId) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onOpenBackstage: () => void;
  backstageOpen: boolean;

  theme: StudioTheme;
  onToggleTheme: () => void;
  caps: Capabilities;

  presets: PresetInfo[];
  options: ProcessingOptions;
  optionsDirty: boolean;
  onSelectPreset: (preset: PresetInfo) => void;
  onUpdateOptions: (patch: Partial<ProcessingOptions>) => void;
  onResetEq: () => void;

  media: MediaInspection | null;
  result: ProcessResponse | null;
  isProcessing: boolean;
  progress: ProgressEvent | null;
  exporting: string | null;

  onOpenFile: () => void;
  onProcess: () => void;
  onExport: (format: "wav24" | "mp3" | "video_remux") => void;

  batchCount: number;
  batchFormat: BatchFormat;
  batchOutputDir: string;
  batchRunning: boolean;
  onBatchAddFiles: () => void;
  onBatchPickFolder: () => void;
  onBatchFormatChange: (fmt: BatchFormat) => void;
  onBatchRun: () => void;
}

const RIBBON_TABS: {
  id: RibbonTabId;
  label: string;
  tipTitle: string;
  tipDesc: string;
}[] = [
  {
    id: "inicio",
    label: "Inicio",
    tipTitle: "Pestaña Inicio",
    tipDesc: "Todo lo esencial en un solo lugar: abrir archivo, elegir estilo, mejorar y exportar.",
  },
  {
    id: "limpieza",
    label: "Limpieza IA",
    tipTitle: "Pestaña Limpieza IA",
    tipDesc: "Elimina ruido de fondo (ventiladores, calle), eco del cuarto y silencios largos.",
  },
  {
    id: "mastering",
    label: "Mastering",
    tipTitle: "Pestaña Mastering",
    tipDesc: "Ajusta calidez, claridad, sibilancias («S») y el volumen estándar para cada plataforma.",
  },
  {
    id: "exportar",
    label: "Exportar",
    tipTitle: "Pestaña Exportar",
    tipDesc: "Guarda tu resultado en WAV 24-bit, MP3 320k o video con audio reemplazado.",
  },
  {
    id: "lote",
    label: "Lote",
    tipTitle: "Pestaña Lote",
    tipDesc: "Mejora varios archivos seguidos con un solo clic y guárdalos en una carpeta.",
  },
];

function PresetIcon({ id }: { id: StudioPreset }) {
  switch (id) {
    case "podcast_warm":
      return <Mic size={16} />;
    case "youtube_crisp":
      return <Tv size={16} />;
    case "broadcast_radio":
      return <Radio size={16} />;
    case "natural_clean":
      return <Feather size={16} />;
  }
}

function presetAdvice(id: StudioPreset): string {
  switch (id) {
    case "podcast_warm":
      return "Ideal para entrevistas, charlas y voice-overs largos.";
    case "youtube_crisp":
      return "Ideal para YouTube, Reels, TikTok y tutoriales dinámicos.";
    case "broadcast_radio":
      return "Ideal para locuciones comerciales y clips con presencia fuerte.";
    case "natural_clean":
      return "Ideal si tu micrófono ya suena bien y solo quieres quitar ruido.";
  }
}

export function Ribbon({
  activeTab,
  onTabChange,
  collapsed,
  onToggleCollapse,
  onOpenBackstage,
  backstageOpen,
  theme,
  onToggleTheme,
  caps,
  presets,
  options,
  optionsDirty,
  onSelectPreset,
  onUpdateOptions,
  onResetEq,
  media,
  result,
  isProcessing,
  progress,
  exporting,
  onOpenFile,
  onProcess,
  onExport,
  batchCount,
  batchFormat,
  batchOutputDir,
  batchRunning,
  onBatchAddFiles,
  onBatchPickFolder,
  onBatchFormatChange,
  onBatchRun,
}: RibbonProps) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const tabListRef = useRef<HTMLDivElement | null>(null);

  // Roving tabindex & arrow-key fallback for focusgroup="tablist" when unsupported.
  useEffect(() => {
    const list = tabListRef.current;
    if (!list || "focusGroup" in HTMLElement.prototype) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const idx = RIBBON_TABS.findIndex((t) => t.id === activeTab);
      let next = -1;
      if (e.key === "ArrowRight") next = (idx + 1) % RIBBON_TABS.length;
      else if (e.key === "ArrowLeft") next = (idx - 1 + RIBBON_TABS.length) % RIBBON_TABS.length;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = RIBBON_TABS.length - 1;
      if (next >= 0) {
        e.preventDefault();
        onTabChange(RIBBON_TABS[next].id);
        tabRefs.current[next]?.focus();
      }
    };
    list.addEventListener("keydown", onKeyDown);
    return () => list.removeEventListener("keydown", onKeyDown);
  }, [activeTab, onTabChange]);

  const docTitle = media ? `${media.fileName} — PandaVoice Studio` : "Nuevo proyecto — PandaVoice Studio";
  const folderLabel = batchOutputDir
    ? batchOutputDir.split(/[\\/]/).pop() ?? batchOutputDir
    : "Carpeta salida";

  const canProcess = Boolean(media) && !isProcessing;
  const canExport = Boolean(media && result) && !exporting;
  const isVideo = Boolean(media?.isVideo);

  return (
    <header className="ribbon-shell" aria-label="Cinta de comandos PandaVoice Studio">
      {/* 1. Office 2010 Quick Access Toolbar & Title Bar */}
      <div className="ribbon-titlebar">
        <div className="qat" role="toolbar" aria-label="Barra de acceso rápido">
          <span className="qat-brand" aria-hidden="true">
            <AudioLines size={15} />
          </span>

          <SuperTip
            title="Abrir audio o video"
            description="Carga un archivo desde tu computadora (o arrástralo directo a la ventana)."
            tip="También puedes seleccionar varios a la vez."
          >
            <button
              type="button"
              className="qat-btn"
              onClick={onOpenFile}
              aria-label="Abrir audio o video"
            >
              <FolderOpen size={14} />
            </button>
          </SuperTip>

          <SuperTip
            title={result ? "Reprocesar Modo Estudio" : "Mejorar a Modo Estudio"}
            description="Aplica toda la cadena de limpieza IA y mastering a tu grabación actual."
            tip={!media ? "Primero abre un archivo de audio o video." : undefined}
          >
            <button
              type="button"
              className={`qat-btn ${optionsDirty ? "qat-dirty" : ""}`}
              onClick={onProcess}
              disabled={!canProcess}
              aria-label="Mejorar a Modo Estudio"
            >
              {isProcessing ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}
            </button>
          </SuperTip>

          <SuperTip
            title="Guardar WAV 24-bit"
            description="Exporta rápido el audio mejorado en calidad de estudio (48 kHz / 24-bit)."
            tip={!result ? "Mejora el audio primero para poder guardarlo." : undefined}
          >
            <button
              type="button"
              className="qat-btn"
              onClick={() => onExport("wav24")}
              disabled={!canExport}
              aria-label="Guardar WAV 24-bit"
            >
              <Save size={14} />
            </button>
          </SuperTip>

          <SuperTip
            title="Ir a Modo Lote"
            description="Abre la cola para mejorar múltiples archivos con un solo clic."
          >
            <button
              type="button"
              className="qat-btn"
              onClick={() => onTabChange("lote")}
              aria-label="Modo Lote"
            >
              <Layers size={14} />
            </button>
          </SuperTip>

          <span className="qat-divider" aria-hidden="true" />

          <SuperTip
            title={collapsed ? "Expandir la cinta" : "Contraer la cinta"}
            description={
              collapsed
                ? "Muestra nuevamente todos los botones y controles de la cinta superior."
                : "Oculta temporalmente los botones para ver la forma de onda más grande."
            }
          >
            <button
              type="button"
              className="qat-btn"
              onClick={onToggleCollapse}
              aria-label={collapsed ? "Expandir la cinta" : "Contraer la cinta"}
              aria-expanded={!collapsed}
            >
              {collapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
            </button>
          </SuperTip>
        </div>

        <div className="ribbon-window-title" title={docTitle}>
          {docTitle}
        </div>

        <div className="ribbon-title-right">
          <SuperTip
            title="Motor de audio Rust activo"
            description="Todo el procesamiento ocurre en tu equipo en 48 kHz, sin subir tus audios a internet ni límites de minutos."
          >
            <span className="mini-status">
              <span className="status-dot" />
              Rust 48 kHz
            </span>
          </SuperTip>

          <SuperTip
            title={caps.ffmpegAvailable ? "FFmpeg disponible" : "FFmpeg no detectado"}
            description={
              caps.ffmpegAvailable
                ? "Puedes soltar videos (MP4, MOV, MKV) y exportar tanto MP3 320 kbps como video con el audio mejorado."
                : "Puedes usar WAV, MP3, FLAC y OGG. Instala FFmpeg si quieres procesar videos o exportar MP3."
            }
          >
            <span className="mini-status">
              <span className={`status-dot ${caps.ffmpegAvailable ? "" : "warn"}`} />
              {caps.ffmpegAvailable ? "FFmpeg" : "Sin FFmpeg"}
            </span>
          </SuperTip>

          <SuperTip
            title={theme === "obsidian" ? "Cambiar a Silver 2010" : "Cambiar a Obsidian 2010"}
            description={
              theme === "obsidian"
                ? "Activa el tema plateado azulado clásico inspirado en Microsoft Office 2010."
                : "Vuelve al tema oscuro moderno tipo estudio de grabación."
            }
          >
            <button
              type="button"
              className="theme-toggle"
              onClick={onToggleTheme}
              aria-label={
                theme === "obsidian"
                  ? "Cambiar a tema Silver 2010"
                  : "Cambiar a tema Obsidian 2010"
              }
            >
              {theme === "obsidian" ? <Sun size={13} /> : <Moon size={13} />}
              <span>{theme === "obsidian" ? "Silver 2010" : "Obsidian"}</span>
            </button>
          </SuperTip>
        </div>
      </div>

      {/* 2. Office 2010 Tab Strip */}
      <div className="ribbon-tabbar">
        <SuperTip
          title="Menú Archivo"
          description="Abre la vista clásica de información del archivo, detalles del motor en Rust y exportación rápida."
          shortcut="Esc"
        >
          <button
            type="button"
            className={`file-tab-btn ${backstageOpen ? "open" : ""}`}
            onClick={onOpenBackstage}
            aria-expanded={backstageOpen}
          >
            Archivo
          </button>
        </SuperTip>

        <div
          ref={tabListRef}
          className="ribbon-tablist"
          role="tablist"
          {...({ focusgroup: "tablist nomemory" } as Record<string, string>)}
          aria-label="Pestañas de la cinta"
        >
          {RIBBON_TABS.map((tab, idx) => {
            const selected = activeTab === tab.id && !backstageOpen;
            return (
              <SuperTip
                key={tab.id}
                title={tab.tipTitle}
                description={tab.tipDesc}
                delayMs={420}
              >
                <button
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  type="button"
                  id={`tab-${tab.id}`}
                  role="tab"
                  className="ribbon-tab"
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  {...(selected ? ({ focusgroupstart: "" } as Record<string, string>) : {})}
                  onClick={() => onTabChange(tab.id)}
                >
                  {tab.id === "lote" && batchCount > 0 ? `${tab.label} (${batchCount})` : tab.label}
                </button>
              </SuperTip>
            );
          })}
        </div>

        <SuperTip
          title={collapsed ? "Mostrar cinta" : "Contraer cinta"}
          description={
            collapsed
              ? "Despliega la cinta de botones."
              : "Gana más espacio vertical para inspeccionar la forma de onda."
          }
        >
          <button
            type="button"
            className="ribbon-collapse-btn"
            onClick={onToggleCollapse}
            aria-label={collapsed ? "Mostrar cinta de comandos" : "Contraer cinta de comandos"}
          >
            {collapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
          </button>
        </SuperTip>
      </div>

      {/* 3. Ribbon Command Surface */}
      {!collapsed && !backstageOpen ? (
        <div className="ribbon-surface">
          {/* TAB: INICIO */}
          <div
            role="tabpanel"
            aria-labelledby="tab-inicio"
            hidden={activeTab !== "inicio"}
            className="ribbon-panel-slot"
          >
            <div className="ribbon-toolbar" role="toolbar" aria-label="Comandos de inicio">
              {/* Group: Archivo */}
              <div className="ribbon-group" role="group" aria-label="Archivo">
                <div className="ribbon-group-body">
                  <SuperTip
                    title="Abrir archivo"
                    description="Selecciona un audio (WAV, MP3, M4A, FLAC, OGG) o un video (MP4, MOV, MKV, WEBM)."
                    tip="También puedes arrastrarlo directo sobre la ventana."
                  >
                    <button type="button" className="rb-large" onClick={onOpenFile}>
                      <FolderPlus size={24} className="rb-icon-accent" />
                      <span>Abrir</span>
                    </button>
                  </SuperTip>
                  <div className="rb-stack">
                    <SuperTip
                      title="Cambiar grabación"
                      description="Reemplaza el archivo actual por otro nuevo."
                    >
                      <button type="button" className="rb-small" onClick={onOpenFile}>
                        <FileAudio size={14} />
                        <span>Cambiar</span>
                      </button>
                    </SuperTip>
                    <SuperTip
                      title="Procesar varios (Lote)"
                      description="Pasa a la cola para mejorar muchos archivos automáticamente."
                    >
                      <button
                        type="button"
                        className="rb-small"
                        onClick={() => onTabChange("lote")}
                      >
                        <Layers size={14} />
                        <span>Lote{batchCount > 0 ? ` (${batchCount})` : ""}</span>
                      </button>
                    </SuperTip>
                  </div>
                </div>
                <span className="ribbon-group-label">Archivo</span>
              </div>

              <span className="ribbon-sep" role="separator" aria-orientation="vertical" />

              {/* Group: Estilos de Estudio (Office 2010 Styles Gallery!) */}
              <div className="ribbon-group ribbon-group-grow" role="group" aria-label="Estilos de estudio">
                <div className="ribbon-group-body">
                  <div className="styles-gallery">
                    {presets.map((p) => {
                      const selected = options.preset === p.id;
                      return (
                        <SuperTip
                          key={p.id}
                          title={p.name}
                          description={p.subtitle}
                          tip={presetAdvice(p.id)}
                        >
                          <button
                            type="button"
                            className={`style-tile ${selected ? "selected" : ""}`}
                            aria-pressed={selected}
                            onClick={() => onSelectPreset(p)}
                          >
                            <span className="style-tile-icon" aria-hidden="true">
                              <PresetIcon id={p.id} />
                            </span>
                            <span className="style-tile-name">{p.name}</span>
                            <span className="style-tile-badge">{p.badge}</span>
                          </button>
                        </SuperTip>
                      );
                    })}
                  </div>
                </div>
                <span className="ribbon-group-label">Estilos de Estudio</span>
              </div>

              <span className="ribbon-sep" role="separator" aria-orientation="vertical" />

              {/* Group: Modo Estudio */}
              <div className="ribbon-group" role="group" aria-label="Modo Estudio">
                <div className="ribbon-group-body">
                  <SuperTip
                    title={result ? "Reprocesar con ajustes actuales" : "Mejorar a Modo Estudio"}
                    description="Ejecuta limpieza de ruido IA, reducción de eco, EQ, compresión y normalización de volumen."
                    tip={
                      optionsDirty
                        ? "Hay cambios sin aplicar: pulsa aquí para escucharlos."
                        : !media
                          ? "Abre o arrastra primero un archivo."
                          : "Al terminar podrás comparar A (Original) vs B (Estudio)."
                    }
                  >
                    <button
                      type="button"
                      className={`rb-large rb-primary ${optionsDirty ? "has-dirty" : ""}`}
                      onClick={onProcess}
                      disabled={!canProcess}
                    >
                      {optionsDirty && !isProcessing ? (
                        <span className="dirty-dot" aria-hidden="true" />
                      ) : null}
                      {isProcessing ? (
                        <Loader2 size={24} className="spin" />
                      ) : (
                        <Sparkles size={24} />
                      )}
                      <span>
                        {isProcessing
                          ? `${progress?.percent ?? 0}%`
                          : result
                            ? "Reprocesar"
                            : "Mejorar"}
                      </span>
                    </button>
                  </SuperTip>
                  <div className="rb-stack rb-stack-wide">
                    <SuperTip
                      title="Intensidad Modo Estudio"
                      description="Controla qué tan marcada es la transformación de EQ, compresión y limpieza de pausas."
                      tip="Entre 75% y 95% suena profesional y natural."
                    >
                      <div className="rb-mini-slider">
                        <div className="rb-mini-slider-top">
                          <label htmlFor="rb-intensity">Intensidad</label>
                          <span>{Math.round(options.intensity * 100)}%</span>
                        </div>
                        <input
                          id="rb-intensity"
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round(options.intensity * 100)}
                          onChange={(e) =>
                            onUpdateOptions({ intensity: Number(e.target.value) / 100 })
                          }
                        />
                      </div>
                    </SuperTip>
                    <div className="rb-mini-pills" role="group" aria-label="Volumen rápido">
                      {[
                        { val: -14, desc: "Más fuerte. Estándar de YouTube, TikTok y Reels." },
                        { val: -16, desc: "Equilibrado. Estándar recomendado para podcasts." },
                        { val: -18, desc: "Más dinámico y suave. Ideal para cine o narración." },
                      ].map((item) => {
                        const sel = Math.round(options.targetLufs) === item.val;
                        return (
                          <SuperTip
                            key={item.val}
                            title={`Volumen objetivo: ${item.val} LUFS`}
                            description={item.desc}
                          >
                            <button
                              type="button"
                              className={`rb-pill ${sel ? "active" : ""}`}
                              aria-pressed={sel}
                              onClick={() => onUpdateOptions({ targetLufs: item.val })}
                            >
                              {item.val} LUFS
                            </button>
                          </SuperTip>
                        );
                      })}
                    </div>
                  </div>
                </div>
                <span className="ribbon-group-label">Modo Estudio</span>
              </div>

              <span className="ribbon-sep" role="separator" aria-orientation="vertical" />

              {/* Group: Exportar rápido */}
              <div className="ribbon-group" role="group" aria-label="Exportar">
                <div className="ribbon-group-body">
                  <SuperTip
                    title="Exportar WAV 48 kHz / 24-bit"
                    description="Guarda el audio con la máxima calidad de estudio, listo para arrastrar a Premiere, DaVinci o CapCut."
                    tip={!result ? "Primero pulsa Mejorar." : undefined}
                  >
                    <button
                      type="button"
                      className="rb-large"
                      onClick={() => onExport("wav24")}
                      disabled={!canExport}
                    >
                      <Download size={24} className="rb-icon-accent" />
                      <span>{exporting === "wav24" ? "..." : "WAV 24b"}</span>
                    </button>
                  </SuperTip>

                  <SuperTip
                    title={isVideo ? "Exportar Video con Audio Mejorado" : "Exportar MP3 320 kbps"}
                    description={
                      !caps.ffmpegAvailable
                        ? "Esta función necesita tener FFmpeg instalado en tu computadora."
                        : isVideo
                          ? "Mantiene tu video intacto sin re-renderizar y reemplaza solo el audio."
                          : "Exporta en MP3 de alta calidad, ideal para compartir o subir rápido."
                    }
                  >
                    <button
                      type="button"
                      className="rb-large"
                      onClick={() => onExport(isVideo ? "video_remux" : "mp3")}
                      disabled={!canExport || !caps.ffmpegAvailable}
                    >
                      {isVideo ? <Film size={24} /> : <FileAudio size={24} />}
                      <span>{isVideo ? "Video" : "MP3 320k"}</span>
                    </button>
                  </SuperTip>
                </div>
                <span className="ribbon-group-label">Exportar</span>
              </div>
            </div>
          </div>

          {/* TAB: LIMPIEZA IA */}
          <div
            role="tabpanel"
            aria-labelledby="tab-limpieza"
            hidden={activeTab !== "limpieza"}
            className="ribbon-panel-slot"
          >
            <div className="ribbon-toolbar" role="toolbar" aria-label="Limpieza con IA">
              <div className="ribbon-group" role="group" aria-label="Ruido RNNoise">
                <div className="ribbon-group-body">
                  <div className="rb-stack rb-stack-xl">
                    <SuperTip
                      title="Anti-Ruido IA (RNNoise)"
                      description="Elimina ruido constante de ventilador, aire acondicionado, calle o estática del micrófono sin volver robótica la voz."
                      tip="96% es el punto ideal para la mayoría de grabaciones."
                    >
                      <div className="rb-mini-slider">
                        <div className="rb-mini-slider-top">
                          <label htmlFor="rb-denoise">Anti-Ruido IA (RNNoise)</label>
                          <span>{Math.round(options.denoiseStrength * 100)}%</span>
                        </div>
                        <input
                          id="rb-denoise"
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round(options.denoiseStrength * 100)}
                          onChange={(e) =>
                            onUpdateOptions({ denoiseStrength: Number(e.target.value) / 100 })
                          }
                        />
                      </div>
                    </SuperTip>
                    <div className="rb-mini-pills">
                      {[
                        { pct: 60, label: "Suave 60%", desc: "Deja un ligero ambiente natural." },
                        { pct: 96, label: "Estudio 96%", desc: "Limpieza de cabina casi total." },
                        { pct: 100, label: "Máx 100%", desc: "Eliminación máxima de ruido de fondo." },
                      ].map((item) => {
                        const sel = Math.round(options.denoiseStrength * 100) === item.pct;
                        return (
                          <SuperTip key={item.pct} title={item.label} description={item.desc}>
                            <button
                              type="button"
                              className={`rb-pill ${sel ? "active" : ""}`}
                              aria-pressed={sel}
                              onClick={() => onUpdateOptions({ denoiseStrength: item.pct / 100 })}
                            >
                              {item.label}
                            </button>
                          </SuperTip>
                        );
                      })}
                    </div>
                  </div>
                </div>
                <span className="ribbon-group-label">Reducción de Ruido</span>
              </div>

              <span className="ribbon-sep" role="separator" aria-orientation="vertical" />

              <div className="ribbon-group" role="group" aria-label="Acústica">
                <div className="ribbon-group-body">
                  <div className="rb-stack rb-stack-xl">
                    <SuperTip
                      title="Quitar Eco / Cuarto (De-Reverb)"
                      description="Reduce el rebote de sonido en habitaciones vacías, paredes duras o grabaciones lejos del micrófono."
                      tip="Si grabaste en un cuarto con mucho eco, prueba 70–85%."
                    >
                      <div className="rb-mini-slider">
                        <div className="rb-mini-slider-top">
                          <label htmlFor="rb-dereverb">Quitar Eco / Cuarto</label>
                          <span>{Math.round(options.dereverbStrength * 100)}%</span>
                        </div>
                        <input
                          id="rb-dereverb"
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round(options.dereverbStrength * 100)}
                          onChange={(e) =>
                            onUpdateOptions({ dereverbStrength: Number(e.target.value) / 100 })
                          }
                        />
                      </div>
                    </SuperTip>
                    <div className="rb-mini-pills">
                      {[
                        { pct: 0, label: "Apagado", desc: "Conserva la reverberación natural del cuarto." },
                        { pct: 55, label: "Cabina 55%", desc: "Balance natural para habitaciones normales." },
                        { pct: 85, label: "Seco 85%", desc: "Máximo control en salas con eco fuerte." },
                      ].map((item) => {
                        const sel = Math.round(options.dereverbStrength * 100) === item.pct;
                        return (
                          <SuperTip key={item.pct} title={item.label} description={item.desc}>
                            <button
                              type="button"
                              className={`rb-pill ${sel ? "active" : ""}`}
                              aria-pressed={sel}
                              onClick={() => onUpdateOptions({ dereverbStrength: item.pct / 100 })}
                            >
                              {item.label}
                            </button>
                          </SuperTip>
                        );
                      })}
                    </div>
                  </div>
                </div>
                <span className="ribbon-group-label">Acústica (De-Reverb)</span>
              </div>

              <span className="ribbon-sep" role="separator" aria-orientation="vertical" />

              <div className="ribbon-group" role="group" aria-label="Silencios y ritmo">
                <div className="ribbon-group-body">
                  <SuperTip
                    title="Recortar silencios largos"
                    description="Acorta automáticamente pausas mayores a 0.65 segundos usando fundidos suaves para que no haya cortes bruscos."
                    tip="Desactívalo si vas a sincronizar el audio con un video que ya grabaste."
                  >
                    <label className="rb-switch-card" htmlFor="rb-trim-silences">
                      <div>
                        <strong>Recortar silencios</strong>
                        <small>Acorta pausas &gt; 0.65 s con fundido</small>
                      </div>
                      <input
                        id="rb-trim-silences"
                        type="checkbox"
                        {...({ switch: "" } as Record<string, string>)}
                        checked={options.trimSilences}
                        onChange={(e) => onUpdateOptions({ trimSilences: e.target.checked })}
                      />
                    </label>
                  </SuperTip>
                </div>
                <span className="ribbon-group-label">Ritmo de Voz</span>
              </div>

              <span className="ribbon-sep" role="separator" aria-orientation="vertical" />

              <div className="ribbon-group" role="group" aria-label="Aplicar">
                <div className="ribbon-group-body">
                  <SuperTip
                    title="Aplicar limpieza IA"
                    description="Vuelve a procesar tu grabación aplicando estos ajustes de ruido, eco y silencios."
                  >
                    <button
                      type="button"
                      className={`rb-large rb-primary ${optionsDirty ? "has-dirty" : ""}`}
                      onClick={onProcess}
                      disabled={!canProcess}
                    >
                      {optionsDirty && !isProcessing ? (
                        <span className="dirty-dot" aria-hidden="true" />
                      ) : null}
                      {isProcessing ? <Loader2 size={24} className="spin" /> : <Wand2 size={24} />}
                      <span>{isProcessing ? `${progress?.percent ?? 0}%` : "Aplicar"}</span>
                    </button>
                  </SuperTip>
                </div>
                <span className="ribbon-group-label">Procesar</span>
              </div>
            </div>
          </div>

          {/* TAB: MASTERING */}
          <div
            role="tabpanel"
            aria-labelledby="tab-mastering"
            hidden={activeTab !== "mastering"}
            className="ribbon-panel-slot"
          >
            <div className="ribbon-toolbar" role="toolbar" aria-label="Mastering de estudio">
              <div className="ribbon-group" role="group" aria-label="Ecualización">
                <div className="ribbon-group-body">
                  <div className="rb-stack rb-stack-wide">
                    <SuperTip
                      title="Calidez (graves de cuerpo)"
                      description="Añade cuerpo y profundidad a la voz (alrededor de 115 Hz), o baja si suena demasiado retumbante."
                      tip="Prueba +1.5 dB para voces delgadas."
                    >
                      <div className="rb-mini-slider">
                        <div className="rb-mini-slider-top">
                          <label htmlFor="rb-warmth">Calidez (graves)</label>
                          <span>
                            {options.warmthDb > 0 ? "+" : ""}
                            {options.warmthDb.toFixed(1)} dB
                          </span>
                        </div>
                        <input
                          id="rb-warmth"
                          type="range"
                          min={-60}
                          max={60}
                          value={Math.round(options.warmthDb * 10)}
                          onChange={(e) =>
                            onUpdateOptions({ warmthDb: Number(e.target.value) / 10 })
                          }
                        />
                      </div>
                    </SuperTip>
                    <SuperTip
                      title="Claridad (brillo y aire)"
                      description="Realza la inteligibilidad y el detalle cristalino de la voz para que destaque sobre música o fondo."
                      tip="Prueba +1.5 dB si tu micrófono suena apagado."
                    >
                      <div className="rb-mini-slider">
                        <div className="rb-mini-slider-top">
                          <label htmlFor="rb-clarity">Claridad (brillo)</label>
                          <span>
                            {options.clarityDb > 0 ? "+" : ""}
                            {options.clarityDb.toFixed(1)} dB
                          </span>
                        </div>
                        <input
                          id="rb-clarity"
                          type="range"
                          min={-60}
                          max={60}
                          value={Math.round(options.clarityDb * 10)}
                          onChange={(e) =>
                            onUpdateOptions({ clarityDb: Number(e.target.value) / 10 })
                          }
                        />
                      </div>
                    </SuperTip>
                  </div>
                  <SuperTip
                    title="Restablecer EQ"
                    description="Devuelve los ajustes extra de Calidez y Claridad a 0.0 dB."
                  >
                    <button type="button" className="rb-large" onClick={onResetEq}>
                      <RotateCcw size={22} />
                      <span>0 dB</span>
                    </button>
                  </SuperTip>
                </div>
                <span className="ribbon-group-label">Ecualización</span>
              </div>

              <span className="ribbon-sep" role="separator" aria-orientation="vertical" />

              <div className="ribbon-group" role="group" aria-label="De-esser">
                <div className="ribbon-group-body">
                  <div className="rb-stack rb-stack-wide">
                    <SuperTip
                      title="De-Esser (suavizar «S»)"
                      description="Controla los sonidos agudos y molestos de las letras «S», «C» y «Z» sin quitarle brillo a tu voz."
                    >
                      <div className="rb-mini-slider">
                        <div className="rb-mini-slider-top">
                          <label htmlFor="rb-deesser">De-Esser (&ldquo;S&rdquo;)</label>
                          <span>{Math.round(options.deesserStrength * 100)}%</span>
                        </div>
                        <input
                          id="rb-deesser"
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round(options.deesserStrength * 100)}
                          onChange={(e) =>
                            onUpdateOptions({ deesserStrength: Number(e.target.value) / 100 })
                          }
                        />
                      </div>
                    </SuperTip>
                    <div className="rb-mini-pills">
                      {[
                        { pct: 30, label: "Suave", desc: "Apenas toca las sibilancias." },
                        { pct: 55, label: "Normal", desc: "Control equilibrado para uso diario." },
                        { pct: 80, label: "Fuerte", desc: "Para micrófonos muy agudos o «S» marcadas." },
                      ].map((item) => {
                        const sel = Math.round(options.deesserStrength * 100) === item.pct;
                        return (
                          <SuperTip key={item.pct} title={`De-Esser: ${item.label}`} description={item.desc}>
                            <button
                              type="button"
                              className={`rb-pill ${sel ? "active" : ""}`}
                              aria-pressed={sel}
                              onClick={() => onUpdateOptions({ deesserStrength: item.pct / 100 })}
                            >
                              {item.label}
                            </button>
                          </SuperTip>
                        );
                      })}
                    </div>
                  </div>
                </div>
                <span className="ribbon-group-label">Sibilancia</span>
              </div>

              <span className="ribbon-sep" role="separator" aria-orientation="vertical" />

              <div className="ribbon-group" role="group" aria-label="Volumen objetivo">
                <div className="ribbon-group-body">
                  {[
                    {
                      val: -14,
                      label: "-14 LUFS",
                      sub: "YouTube",
                      desc: "Nivel ideal para YouTube, TikTok, Instagram Reels y Spotify.",
                    },
                    {
                      val: -16,
                      label: "-16 LUFS",
                      sub: "Podcast",
                      desc: "Nivel clásico de Apple Podcasts y entrevistas cómodas de escuchar.",
                    },
                    {
                      val: -18,
                      label: "-18 LUFS",
                      sub: "Cine",
                      desc: "Más rango dinámico y suave, ideal para narración y video largo.",
                    },
                  ].map((item) => {
                    const sel = Math.round(options.targetLufs) === item.val;
                    return (
                      <SuperTip
                        key={item.val}
                        title={`Objetivo ${item.label} (${item.sub})`}
                        description={item.desc}
                      >
                        <button
                          type="button"
                          className={`rb-large ${sel ? "rb-toggle-active" : ""}`}
                          aria-pressed={sel}
                          onClick={() => onUpdateOptions({ targetLufs: item.val })}
                        >
                          <Gauge size={22} />
                          <span>{item.label}</span>
                          <small className="rb-sub">{item.sub}</small>
                        </button>
                      </SuperTip>
                    );
                  })}
                </div>
                <span className="ribbon-group-label">EBU R128</span>
              </div>

              <span className="ribbon-sep" role="separator" aria-orientation="vertical" />

              <div className="ribbon-group" role="group" aria-label="Masterizar">
                <div className="ribbon-group-body">
                  <SuperTip
                    title="Masterizar grabación"
                    description="Procesa de nuevo el audio con tu ecualización, De-Esser y volumen EBU R128."
                  >
                    <button
                      type="button"
                      className={`rb-large rb-primary ${optionsDirty ? "has-dirty" : ""}`}
                      onClick={onProcess}
                      disabled={!canProcess}
                    >
                      {optionsDirty && !isProcessing ? (
                        <span className="dirty-dot" aria-hidden="true" />
                      ) : null}
                      {isProcessing ? <Loader2 size={24} className="spin" /> : <Waves size={24} />}
                      <span>{isProcessing ? `${progress?.percent ?? 0}%` : "Masterizar"}</span>
                    </button>
                  </SuperTip>
                </div>
                <span className="ribbon-group-label">Procesar</span>
              </div>
            </div>
          </div>

          {/* TAB: EXPORTAR */}
          <div
            role="tabpanel"
            aria-labelledby="tab-exportar"
            hidden={activeTab !== "exportar"}
            className="ribbon-panel-slot"
          >
            <div className="ribbon-toolbar" role="toolbar" aria-label="Exportar archivos">
              <div className="ribbon-group" role="group" aria-label="Audio de estudio">
                <div className="ribbon-group-body">
                  <SuperTip
                    title="WAV Estudio (48 kHz / 24-bit)"
                    description="Sin pérdida de calidad. Es el formato estándar para importar directo en Premiere, DaVinci Resolve o CapCut."
                  >
                    <button
                      type="button"
                      className="rb-large rb-primary"
                      onClick={() => onExport("wav24")}
                      disabled={!canExport}
                    >
                      <Download size={24} />
                      <span>{exporting === "wav24" ? "Guardando" : "WAV 24-bit"}</span>
                      <small className="rb-sub">48 kHz sin pérdida</small>
                    </button>
                  </SuperTip>
                  <SuperTip
                    title="MP3 320 kbps"
                    description="La mayor calidad posible en MP3. Ocupa poco espacio y funciona en cualquier dispositivo."
                  >
                    <button
                      type="button"
                      className="rb-large"
                      onClick={() => onExport("mp3")}
                      disabled={!canExport || !caps.ffmpegAvailable}
                    >
                      <FileAudio size={24} />
                      <span>{exporting === "mp3" ? "Guardando" : "MP3 320k"}</span>
                      <small className="rb-sub">
                        {caps.ffmpegAvailable ? "Ligero universal" : "Requiere FFmpeg"}
                      </small>
                    </button>
                  </SuperTip>
                </div>
                <span className="ribbon-group-label">Formatos de Audio</span>
              </div>

              <span className="ribbon-sep" role="separator" aria-orientation="vertical" />

              <div className="ribbon-group" role="group" aria-label="Video">
                <div className="ribbon-group-body">
                  <SuperTip
                    title="Video con Audio Mejorado"
                    description="Copia la pista de video tal cual (en segundos y sin perder calidad) y le coloca la nueva voz de estudio."
                  >
                    <button
                      type="button"
                      className={`rb-large ${isVideo && canExport ? "rb-toggle-active" : ""}`}
                      onClick={() => onExport("video_remux")}
                      disabled={!canExport || !isVideo || !caps.ffmpegAvailable}
                    >
                      <Film size={24} />
                      <span>{exporting === "video_remux" ? "Guardando" : "Video + Audio"}</span>
                      <small className="rb-sub">
                        {!isVideo
                          ? "Solo para video"
                          : !caps.ffmpegAvailable
                            ? "Requiere FFmpeg"
                            : "Sin re-renderizar"}
                      </small>
                    </button>
                  </SuperTip>
                </div>
                <span className="ribbon-group-label">Remux de Video</span>
              </div>

              <span className="ribbon-sep" role="separator" aria-orientation="vertical" />

              <div className="ribbon-group" role="group" aria-label="Estado">
                <div className="ribbon-group-body">
                  <div className="rb-info-card">
                    <div className="rb-info-row">
                      {result ? (
                        <CheckCircle2 size={16} className="rb-icon-accent" />
                      ) : (
                        <SlidersHorizontal size={16} />
                      )}
                      <strong>
                        {result ? "Listo para exportar" : "Pendiente de procesar"}
                      </strong>
                    </div>
                    <small>
                      {result
                        ? `Objetivo: ${result.afterStats.integratedLufs.toFixed(1)} LUFS · ${result.afterStats.truePeakDbtp.toFixed(2)} dBTP`
                        : "Pulsa Mejorar en la pestaña Inicio"}
                    </small>
                  </div>
                </div>
                <span className="ribbon-group-label">Estado de Salida</span>
              </div>
            </div>
          </div>

          {/* TAB: LOTE */}
          <div
            role="tabpanel"
            aria-labelledby="tab-lote"
            hidden={activeTab !== "lote"}
            className="ribbon-panel-slot"
          >
            <div className="ribbon-toolbar" role="toolbar" aria-label="Procesamiento por lotes">
              <div className="ribbon-group" role="group" aria-label="Cola">
                <div className="ribbon-group-body">
                  <SuperTip
                    title="Añadir archivos al lote"
                    description="Agrega varios audios o videos a la cola para mejorarlos todos juntos."
                  >
                    <button
                      type="button"
                      className="rb-large"
                      onClick={onBatchAddFiles}
                      disabled={batchRunning}
                    >
                      <FolderPlus size={24} className="rb-icon-accent" />
                      <span>Añadir</span>
                      <small className="rb-sub">{batchCount} en cola</small>
                    </button>
                  </SuperTip>
                  <SuperTip
                    title="Carpeta de salida"
                    description="Elige la carpeta donde se guardarán las versiones mejoradas («_studio»)."
                  >
                    <button
                      type="button"
                      className="rb-large"
                      onClick={onBatchPickFolder}
                      disabled={batchRunning}
                    >
                      <FolderOpen size={24} />
                      <span>Carpeta</span>
                      <small className="rb-sub rb-truncate">{folderLabel}</small>
                    </button>
                  </SuperTip>
                </div>
                <span className="ribbon-group-label">Cola de Archivos</span>
              </div>

              <span className="ribbon-sep" role="separator" aria-orientation="vertical" />

              <div className="ribbon-group" role="group" aria-label="Formato de salida">
                <div className="ribbon-group-body">
                  {(
                    [
                      {
                        id: "wav24",
                        label: "WAV 24b",
                        sub: "Estudio",
                        disabled: false,
                        desc: "Exporta todos en WAV 48 kHz / 24-bit sin pérdida.",
                      },
                      {
                        id: "mp3",
                        label: "MP3 320k",
                        sub: caps.ffmpegAvailable ? "Compacto" : "Sin FFmpeg",
                        disabled: !caps.ffmpegAvailable,
                        desc: "Exporta todos en MP3 ligero de alta calidad.",
                      },
                      {
                        id: "video_remux",
                        label: "Video",
                        sub: caps.ffmpegAvailable ? "Remux" : "Sin FFmpeg",
                        disabled: !caps.ffmpegAvailable,
                        desc: "Para videos, conserva la imagen original y cambia el audio.",
                      },
                    ] as const
                  ).map((item) => {
                    const sel = batchFormat === item.id;
                    return (
                      <SuperTip key={item.id} title={`Salida: ${item.label}`} description={item.desc}>
                        <button
                          type="button"
                          className={`rb-large ${sel ? "rb-toggle-active" : ""}`}
                          aria-pressed={sel}
                          disabled={batchRunning || item.disabled}
                          onClick={() => onBatchFormatChange(item.id)}
                        >
                          {item.id === "video_remux" ? (
                            <Film size={22} />
                          ) : item.id === "mp3" ? (
                            <FileAudio size={22} />
                          ) : (
                            <Download size={22} />
                          )}
                          <span>{item.label}</span>
                          <small className="rb-sub">{item.sub}</small>
                        </button>
                      </SuperTip>
                    );
                  })}
                </div>
                <span className="ribbon-group-label">Formato de Salida</span>
              </div>

              <span className="ribbon-sep" role="separator" aria-orientation="vertical" />

              <div className="ribbon-group" role="group" aria-label="Ejecutar lote">
                <div className="ribbon-group-body">
                  <SuperTip
                    title="Procesar cola completa"
                    description="Mejora todos los archivos de la lista uno tras otro con tu estilo actual."
                  >
                    <button
                      type="button"
                      className="rb-large rb-primary"
                      onClick={onBatchRun}
                      disabled={batchRunning || batchCount === 0}
                    >
                      {batchRunning ? <Loader2 size={24} className="spin" /> : <Layers size={24} />}
                      <span>{batchRunning ? "Procesando" : "Procesar"}</span>
                    </button>
                  </SuperTip>
                </div>
                <span className="ribbon-group-label">Ejecutar</span>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </header>
  );
}
