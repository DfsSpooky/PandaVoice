import { useEffect, useRef } from "react";
import {
  AudioLines,
  BookmarkPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  Feather,
  FileAudio,
  FileDown,
  FileUp,
  Film,
  FolderOpen,
  FolderPlus,
  Gauge,
  Globe,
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
  Trash2,
  Tv,
  Wand2,
  Waves,
} from "lucide-react";
import { COPY, type Lang } from "../i18n";
import { SuperTip } from "./SuperTip";
import type {
  Capabilities,
  CustomPreset,
  ExportFormat,
  MediaInspection,
  PresetInfo,
  ProcessingOptions,
  ProcessResponse,
  ProgressEvent,
  StudioPreset,
  UpdateInfo,
} from "../types";

export type RibbonTabId = "inicio" | "limpieza" | "mastering" | "exportar" | "lote";
export type StudioTheme = "obsidian" | "silver";
export type BatchFormat = ExportFormat;

interface RibbonProps {
  lang: Lang;
  onToggleLang: () => void;
  updateInfo: UpdateInfo | null;
  onOpenUpdate: () => void;
  watchActive: boolean;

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
  customPresets: CustomPreset[];
  activeCustomPresetId: string | null;
  options: ProcessingOptions;
  optionsDirty: boolean;
  onSelectPreset: (preset: PresetInfo) => void;
  onSelectCustomPreset: (preset: CustomPreset) => void;
  onSaveCustomPreset: () => void;
  onDeleteCustomPreset: (id: string) => void;
  onImportCustomPreset: () => void;
  onExportCustomPreset: () => void;
  onUpdateOptions: (patch: Partial<ProcessingOptions>) => void;
  onResetEq: () => void;

  media: MediaInspection | null;
  result: ProcessResponse | null;
  isProcessing: boolean;
  progress: ProgressEvent | null;
  exporting: string | null;

  onOpenFile: () => void;
  onOpenRecorder: () => void;
  onProcess: () => void;
  onExport: (format: ExportFormat) => void;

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
  lang,
  onToggleLang,
  updateInfo,
  onOpenUpdate,
  watchActive,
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
  customPresets,
  activeCustomPresetId,
  options,
  optionsDirty,
  onSelectPreset,
  onSelectCustomPreset,
  onSaveCustomPreset,
  onDeleteCustomPreset,
  onImportCustomPreset,
  onExportCustomPreset,
  onUpdateOptions,
  onResetEq,
  media,
  result,
  isProcessing,
  progress,
  exporting,
  onOpenFile,
  onOpenRecorder,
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
  const tl = COPY[lang];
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

          <button
            type="button"
            className="theme-toggle"
            onClick={onToggleLang}
            aria-label="Cambiar idioma"
            title="ES / EN"
          >
            <Globe size={12} />
            <span>{lang.toUpperCase()}</span>
          </button>

          {updateInfo?.hasUpdate ? (
            <button
              type="button"
              className="update-badge-pill"
              onClick={onOpenUpdate}
              title={`v${updateInfo.latestVersion}`}
            >
              <Sparkles size={11} />
              <span>v{updateInfo.latestVersion}</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* 2. Office 2010 Tab Strip */}
      <div className="ribbon-tabbar">
        <SuperTip
          title="Menú Archivo"
          description="Abre la vista clásica de información del archivo, recientes, actualizaciones y exportación."
          shortcut="Esc"
        >
          <button
            type="button"
            className={`file-tab-btn ${backstageOpen ? "open" : ""}`}
            onClick={onOpenBackstage}
            aria-expanded={backstageOpen}
          >
            {tl.fileTab}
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
                  {tab.id === "lote" ? (
                    <>
                      {tl.tabs.lote}
                      {batchCount > 0 ? ` (${batchCount})` : ""}
                      {watchActive ? " ●" : ""}
                    </>
                  ) : (
                    tl.tabs[tab.id]
                  )}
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
                      title="Grabar micrófono"
                      description="Graba una prueba o locución directo desde tu micrófono."
                      shortcut="Ctrl/⌘+R"
                    >
                      <button type="button" className="rb-small" onClick={onOpenRecorder}>
                        <Mic size={14} />
                        <span>{tl.record}</span>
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
                        <span>{tl.tabs.lote}{batchCount > 0 ? ` (${batchCount})` : ""}</span>
                      </button>
                    </SuperTip>
                  </div>
                </div>
                <span className="ribbon-group-label">Archivo</span>
              </div>

              <span className="ribbon-sep" role="separator" aria-orientation="vertical" />

              {/* Group: Estilos de Estudio (Office 2010 Styles Gallery + Custom Presets) */}
              <div className="ribbon-group ribbon-group-grow" role="group" aria-label="Estilos de estudio">
                <div className="ribbon-group-body">
                  <div className="styles-gallery">
                    {presets.map((p) => {
                      const selected = !activeCustomPresetId && options.preset === p.id;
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
                    {customPresets.map((cp) => {
                      const selected = activeCustomPresetId === cp.id;
                      return (
                        <div className={`style-tile custom-style-tile ${selected ? "selected" : ""}`} key={cp.id}>
                          <button
                            type="button"
                            className="custom-style-btn"
                            aria-pressed={selected}
                            onClick={() => onSelectCustomPreset(cp)}
                            title={cp.name}
                          >
                            <span className="style-tile-icon" aria-hidden="true">
                              <BookmarkPlus size={15} />
                            </span>
                            <span className="style-tile-name">{cp.name}</span>
                            <span className="style-tile-badge">Custom</span>
                          </button>
                          <button
                            type="button"
                            className="custom-style-del"
                            onClick={() => onDeleteCustomPreset(cp.id)}
                            aria-label={`Eliminar ${cp.name}`}
                            title={`Eliminar ${cp.name}`}
                          >
                            <Trash2 size={10} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  <div className="rb-stack">
                    <SuperTip title="Guardar preset personalizado" description="Guarda todos tus ajustes actuales como un estilo reutilizable.">
                      <button type="button" className="rb-small" onClick={onSaveCustomPreset}>
                        <BookmarkPlus size={13} />
                        <span>Guardar</span>
                      </button>
                    </SuperTip>
                    <SuperTip title="Importar / exportar preset .json" description="Comparte o carga tus ajustes en formato JSON.">
                      <div style={{ display: "flex", gap: 3 }}>
                        <button type="button" className="rb-small" style={{ padding: "2px 6px" }} onClick={onImportCustomPreset} aria-label="Importar preset JSON">
                          <FileUp size={12} />
                        </button>
                        <button type="button" className="rb-small" style={{ padding: "2px 6px" }} onClick={onExportCustomPreset} aria-label="Exportar preset JSON">
                          <FileDown size={12} />
                        </button>
                      </div>
                    </SuperTip>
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

              <div className="ribbon-group" role="group" aria-label="De-Plosive y De-Click">
                <div className="ribbon-group-body">
                  <div className="rb-stack rb-stack-wide">
                    <SuperTip
                      title="De-Plosive / De-Click"
                      description="Atenúa golpes de aire («P» y «B») y pequeños chasquidos de boca."
                    >
                      <div className="rb-mini-slider">
                        <div className="rb-mini-slider-top">
                          <label htmlFor="rb-deplosive">De-Plosive / Clics</label>
                          <span>{Math.round(options.deplosiveStrength * 100)}%</span>
                        </div>
                        <input
                          id="rb-deplosive"
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round(options.deplosiveStrength * 100)}
                          onChange={(e) =>
                            onUpdateOptions({ deplosiveStrength: Number(e.target.value) / 100 })
                          }
                        />
                      </div>
                    </SuperTip>
                  </div>
                </div>
                <span className="ribbon-group-label">Pop &amp; Clics</span>
              </div>

              <span className="ribbon-sep" role="separator" aria-orientation="vertical" />

              <div className="ribbon-group" role="group" aria-label="Silencios y canal">
                <div className="ribbon-group-body" style={{ gap: 8 }}>
                  <SuperTip
                    title="Recortar silencios largos"
                    description="Acorta automáticamente pausas mayores a 0.65 segundos usando fundidos suaves para que no haya cortes bruscos."
                    tip="Desactívalo si vas a sincronizar el audio con un video que ya grabaste."
                  >
                    <label className="rb-switch-card" htmlFor="rb-trim-silences">
                      <div>
                        <strong>Recortar silencios</strong>
                        <small>Pausas &gt; 0.65 s con fundido</small>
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

                  <SuperTip
                    title="Unificar a Mono (1 canal)"
                    description="Arregla micrófonos que solo se escuchan de un lado (L o R) y reduce a la mitad el peso del archivo."
                  >
                    <label className="rb-switch-card" htmlFor="rb-force-mono">
                      <div>
                        <strong>Unificar a Mono</strong>
                        <small>Corrige mic en 1 solo canal</small>
                      </div>
                      <input
                        id="rb-force-mono"
                        type="checkbox"
                        {...({ switch: "" } as Record<string, string>)}
                        checked={options.forceMono}
                        onChange={(e) => onUpdateOptions({ forceMono: e.target.checked })}
                      />
                    </label>
                  </SuperTip>
                </div>
                <span className="ribbon-group-label">Ritmo y Canal</span>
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
                      title="Nivelador Vocal (Vocal Rider)"
                      description="Equilibra automáticamente las frases más bajas y altas cuando el hablante se mueve respecto al micrófono."
                    >
                      <div className="rb-mini-slider">
                        <div className="rb-mini-slider-top">
                          <label htmlFor="rb-rider">Vocal Rider</label>
                          <span>{Math.round(options.vocalRiderStrength * 100)}%</span>
                        </div>
                        <input
                          id="rb-rider"
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round(options.vocalRiderStrength * 100)}
                          onChange={(e) =>
                            onUpdateOptions({ vocalRiderStrength: Number(e.target.value) / 100 })
                          }
                        />
                      </div>
                    </SuperTip>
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
                    description="Sin pérdida de calidad. Estándar para Premiere, DaVinci Resolve o CapCut."
                  >
                    <button
                      type="button"
                      className="rb-large rb-primary"
                      onClick={() => onExport("wav24")}
                      disabled={!canExport}
                    >
                      <Download size={22} />
                      <span>{exporting === "wav24" ? "..." : "WAV 24b"}</span>
                      <small className="rb-sub">48 kHz</small>
                    </button>
                  </SuperTip>
                  <SuperTip
                    title="WAV 16-bit (44.1 kHz)"
                    description="Estándar clásico compatible con cualquier editor o reproductor."
                  >
                    <button
                      type="button"
                      className="rb-large"
                      onClick={() => onExport("wav16_44k")}
                      disabled={!canExport}
                    >
                      <Download size={22} />
                      <span>{exporting === "wav16_44k" ? "..." : "WAV 16b"}</span>
                      <small className="rb-sub">44.1 kHz</small>
                    </button>
                  </SuperTip>
                  <SuperTip
                    title="MP3 320 kbps"
                    description="La mayor calidad posible en MP3. Ligero y universal."
                  >
                    <button
                      type="button"
                      className="rb-large"
                      onClick={() => onExport("mp3")}
                      disabled={!canExport || !caps.ffmpegAvailable}
                    >
                      <FileAudio size={22} />
                      <span>{exporting === "mp3" ? "..." : "MP3 320k"}</span>
                      <small className="rb-sub">{caps.ffmpegAvailable ? "Universal" : "Sin FFmpeg"}</small>
                    </button>
                  </SuperTip>
                  <SuperTip
                    title="FLAC (comprimido sin pérdida)"
                    description="Calidad idéntica a WAV pero ocupando casi la mitad de espacio."
                  >
                    <button
                      type="button"
                      className="rb-large"
                      onClick={() => onExport("flac")}
                      disabled={!canExport || !caps.ffmpegAvailable}
                    >
                      <FileAudio size={22} />
                      <span>{exporting === "flac" ? "..." : "FLAC"}</span>
                      <small className="rb-sub">{caps.ffmpegAvailable ? "Lossless" : "Sin FFmpeg"}</small>
                    </button>
                  </SuperTip>
                  <SuperTip
                    title="M4A / AAC 256 kbps"
                    description="Formato nativo de Apple Podcasts, iOS y QuickTime."
                  >
                    <button
                      type="button"
                      className="rb-large"
                      onClick={() => onExport("m4a")}
                      disabled={!canExport || !caps.ffmpegAvailable}
                    >
                      <FileAudio size={22} />
                      <span>{exporting === "m4a" ? "..." : "M4A AAC"}</span>
                      <small className="rb-sub">{caps.ffmpegAvailable ? "256 kbps" : "Sin FFmpeg"}</small>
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
                    <div style={{ display: "flex", gap: 4 }}>
                      {(
                        [
                          { id: "wav24", label: "WAV 24b", disabled: false },
                          { id: "wav16_44k", label: "WAV 16b", disabled: false },
                          { id: "mp3", label: "MP3", disabled: !caps.ffmpegAvailable },
                          { id: "flac", label: "FLAC", disabled: !caps.ffmpegAvailable },
                          { id: "m4a", label: "M4A", disabled: !caps.ffmpegAvailable },
                          { id: "video_remux", label: "Video", disabled: !caps.ffmpegAvailable },
                        ] as const
                      ).map((item) => {
                        const sel = batchFormat === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            className={`rb-large ${sel ? "rb-toggle-active" : ""}`}
                            style={{ minWidth: 56, padding: "6px 7px" }}
                            aria-pressed={sel}
                            disabled={batchRunning || item.disabled}
                            onClick={() => onBatchFormatChange(item.id)}
                          >
                            {item.id === "video_remux" ? (
                              <Film size={18} />
                            ) : item.id === "mp3" || item.id === "flac" || item.id === "m4a" ? (
                              <FileAudio size={18} />
                            ) : (
                              <Download size={18} />
                            )}
                            <span>{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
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
                  {watchActive ? (
                    <span className="watch-ribbon-badge">
                      <Eye size={13} />
                      Watch
                    </span>
                  ) : null}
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
