import { useEffect } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Cpu,
  Download,
  ExternalLink,
  FileAudio,
  Film,
  FolderOpen,
  Globe,
  Keyboard,
  Layers,
  RefreshCw,
  X,
} from "lucide-react";
import { COPY, type Lang } from "../i18n";
import { SuperTip } from "./SuperTip";
import type {
  Capabilities,
  ExportFormat,
  MediaInspection,
  ProcessResponse,
  RecentFile,
  UpdateInfo,
} from "../types";

interface BackstageViewProps {
  lang: Lang;
  onToggleLang: () => void;
  media: MediaInspection | null;
  result: ProcessResponse | null;
  caps: Capabilities;
  exporting: string | null;
  recentFiles: RecentFile[];
  onOpenRecent: (path: string) => void;
  updateInfo: UpdateInfo | null;
  checkingUpdate: boolean;
  onCheckUpdates: () => void;
  onOpenReleaseUrl: (url: string) => void;
  onClose: () => void;
  onOpenFile: () => void;
  onExport: (format: ExportFormat) => void;
  onOpenBatch: () => void;
}

function formatDuration(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function BackstageView({
  lang,
  onToggleLang,
  media,
  result,
  caps,
  exporting,
  recentFiles,
  onOpenRecent,
  updateInfo,
  checkingUpdate,
  onCheckUpdates,
  onOpenReleaseUrl,
  onClose,
  onOpenFile,
  onExport,
  onOpenBatch,
}: BackstageViewProps) {
  const t = COPY[lang];

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const canExport = Boolean(media && result) && !exporting;
  const isVideo = Boolean(media?.isVideo);

  return (
    <div className="backstage-overlay" role="dialog" aria-modal="true" aria-label="Archivo y propiedades">
      <aside className="backstage-rail">
        <SuperTip
          title="Volver al Estudio"
          description="Regresa a la vista de edición y forma de onda sin perder tus cambios."
          shortcut="Esc"
          placement="bottom"
          className="supertip-block"
        >
          <button type="button" className="backstage-nav-item back" onClick={onClose}>
            <ArrowLeft size={16} />
            <span>Volver al Estudio</span>
          </button>
        </SuperTip>

        <div className="backstage-rail-sep" />

        <button
          type="button"
          className="backstage-nav-item"
          onClick={() => {
            onClose();
            onOpenFile();
          }}
        >
          <FolderOpen size={16} />
          <span>{t.open}…</span>
        </button>

        <button
          type="button"
          className="backstage-nav-item"
          disabled={!canExport}
          onClick={() => onExport("wav24")}
        >
          <Download size={16} />
          <span>WAV 24-bit</span>
        </button>

        <button
          type="button"
          className="backstage-nav-item"
          disabled={!canExport}
          onClick={() => onExport("wav16_44k")}
        >
          <Download size={16} />
          <span>WAV 16-bit (44.1k)</span>
        </button>

        <button
          type="button"
          className="backstage-nav-item"
          disabled={!canExport || !caps.ffmpegAvailable}
          onClick={() => onExport("mp3")}
        >
          <FileAudio size={16} />
          <span>MP3 320 kbps</span>
        </button>

        <button
          type="button"
          className="backstage-nav-item"
          disabled={!canExport || !caps.ffmpegAvailable}
          onClick={() => onExport("flac")}
        >
          <FileAudio size={16} />
          <span>FLAC (sin pérdida)</span>
        </button>

        <button
          type="button"
          className="backstage-nav-item"
          disabled={!canExport || !caps.ffmpegAvailable}
          onClick={() => onExport("m4a")}
        >
          <FileAudio size={16} />
          <span>M4A / AAC 256k</span>
        </button>

        <button
          type="button"
          className="backstage-nav-item"
          disabled={!canExport || !isVideo || !caps.ffmpegAvailable}
          onClick={() => onExport("video_remux")}
        >
          <Film size={16} />
          <span>Exportar Video</span>
        </button>

        <button
          type="button"
          className="backstage-nav-item"
          onClick={() => {
            onClose();
            onOpenBatch();
          }}
        >
          <Layers size={16} />
          <span>Procesamiento por lotes</span>
        </button>

        <div style={{ flex: 1 }} />

        <button type="button" className="backstage-nav-item" onClick={onToggleLang}>
          <Globe size={16} />
          <span>{t.languageLabel}: {lang.toUpperCase()}</span>
        </button>

        <button type="button" className="backstage-nav-item" onClick={onClose}>
          <X size={16} />
          <span>Cerrar (Esc)</span>
        </button>
      </aside>

      <section className="backstage-content">
        <div className="backstage-header">
          <h2>Información del proyecto</h2>
          <p>
            Panel clásico de Archivo · PandaVoice Studio{" "}
            <strong>v{caps.appVersion ?? "0.1.0"}</strong>
          </p>
        </div>

        <div className="backstage-grid">
          <div className="backstage-card">
            <h3>Archivo cargado</h3>
            {media ? (
              <dl className="backstage-dl">
                <dt>Nombre</dt>
                <dd>{media.fileName}</dd>
                <dt>Tipo</dt>
                <dd>{media.isVideo ? "Video (con pista de voz)" : "Audio"}</dd>
                <dt>Frecuencia</dt>
                <dd>{media.stats.sampleRate} Hz</dd>
                <dt>Canales</dt>
                <dd>{media.stats.channels === 1 ? "Mono" : "Estéreo"}</dd>
                <dt>Duración</dt>
                <dd>{formatDuration(media.stats.durationSecs)}</dd>
                <dt>Volumen original</dt>
                <dd>{media.stats.integratedLufs.toFixed(1)} LUFS</dd>
                <dt>Ruta</dt>
                <dd className="mono-path">{media.path}</dd>
              </dl>
            ) : (
              <p className="backstage-muted">
                No hay ningún archivo abierto todavía. Usa &ldquo;{t.open}…&rdquo; o
                arrastra un audio o video a la ventana.
              </p>
            )}
          </div>

          <div className="backstage-card">
            <h3>
              <Cpu size={15} /> Motor DSP en Rust
            </h3>
            <ul className="backstage-list">
              <li>
                <CheckCircle2 size={14} className="rb-icon-accent" />
                Remuestreo a 48 kHz + unificación inteligente a Mono
              </li>
              <li>
                <CheckCircle2 size={14} className="rb-icon-accent" />
                Filtro paso alto (70–90 Hz) + De-Plosive / De-Click
              </li>
              <li>
                <CheckCircle2 size={14} className="rb-icon-accent" />
                Supresión neuronal de ruido RNNoise + De-Reverb espectral
              </li>
              <li>
                <CheckCircle2 size={14} className="rb-icon-accent" />
                Vocal Rider automático + Soft-Gate VAD
              </li>
              <li>
                <CheckCircle2 size={14} className="rb-icon-accent" />
                De-esser dinámico, EQ de 4 bandas y compresor vocal
              </li>
              <li>
                <CheckCircle2 size={14} className="rb-icon-accent" />
                Normalización EBU R128 y limitador True-Peak (-1.0 dBTP)
              </li>
            </ul>
            <p className="backstage-muted" style={{ marginTop: 12 }}>
              Plataforma: <strong>{caps.platform || "Desktop"}</strong> · FFmpeg:{" "}
              <strong>{caps.ffmpegAvailable ? "Disponible" : "No detectado"}</strong>
            </p>
          </div>
        </div>

        <div className="backstage-grid" style={{ marginTop: 16 }}>
          {/* Recent files */}
          <div className="backstage-card">
            <h3>
              <Clock size={15} /> {t.recentTitle}
            </h3>
            {recentFiles.length === 0 ? (
              <p className="backstage-muted">{t.recentEmpty}</p>
            ) : (
              <div className="recent-list">
                {recentFiles.map((rf) => (
                  <button
                    type="button"
                    key={rf.path}
                    className="recent-item"
                    onClick={() => {
                      onClose();
                      onOpenRecent(rf.path);
                    }}
                    title={rf.path}
                  >
                    {rf.isVideo ? <Film size={13} /> : <FileAudio size={13} />}
                    <span className="recent-name">{rf.fileName}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Updates + Shortcuts */}
          <div className="backstage-card">
            <h3>
              <RefreshCw size={15} /> {t.updatesTitle}
            </h3>
            <p className="backstage-muted" style={{ marginBottom: 10 }}>
              {updateInfo?.hasUpdate
                ? `${t.newVersionFound} v${updateInfo.latestVersion}`
                : updateInfo
                  ? `${t.upToDate} (v${updateInfo.currentVersion})`
                  : `Versión instalada: v${caps.appVersion ?? "0.1.0"}`}
            </p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
              <button
                type="button"
                className="btn"
                onClick={onCheckUpdates}
                disabled={checkingUpdate}
              >
                <RefreshCw size={13} className={checkingUpdate ? "spin" : ""} />
                {checkingUpdate ? t.checkingUpdates : t.checkUpdates}
              </button>
              {updateInfo?.hasUpdate ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => onOpenReleaseUrl(updateInfo.releaseUrl)}
                >
                  <ExternalLink size={13} />
                  {t.downloadRelease}
                </button>
              ) : null}
            </div>

            <h3 style={{ marginTop: 10 }}>
              <Keyboard size={15} /> {t.shortcutsTitle}
            </h3>
            <div className="shortcuts-grid">
              <span><span className="kbd">Espacio</span> Play / Pausa</span>
              <span><span className="kbd">Tab</span> / <span className="kbd">B</span> A/B</span>
              <span><span className="kbd">Ctrl/⌘+O</span> Abrir</span>
              <span><span className="kbd">Ctrl/⌘+Enter</span> Mejorar</span>
              <span><span className="kbd">Ctrl/⌘+S</span> WAV 24-bit</span>
              <span><span className="kbd">Ctrl/⌘+R</span> Grabar</span>
            </div>
          </div>
        </div>

        <div className="backstage-card" style={{ marginTop: 16 }}>
          <h3>Exportación rápida</h3>
          <div className="backstage-export-row">
            <button
              type="button"
              className="btn btn-primary"
              disabled={!canExport}
              onClick={() => onExport("wav24")}
            >
              <Download size={15} />
              WAV 24-bit (48 kHz)
            </button>
            <button
              type="button"
              className="btn"
              disabled={!canExport}
              onClick={() => onExport("wav16_44k")}
            >
              <Download size={15} />
              WAV 16-bit (44.1 kHz)
            </button>
            <button
              type="button"
              className="btn"
              disabled={!canExport || !caps.ffmpegAvailable}
              onClick={() => onExport("mp3")}
            >
              <FileAudio size={15} />
              MP3 320 kbps
            </button>
            <button
              type="button"
              className="btn"
              disabled={!canExport || !caps.ffmpegAvailable}
              onClick={() => onExport("flac")}
            >
              <FileAudio size={15} />
              FLAC
            </button>
            <button
              type="button"
              className="btn"
              disabled={!canExport || !caps.ffmpegAvailable}
              onClick={() => onExport("m4a")}
            >
              <FileAudio size={15} />
              M4A / AAC
            </button>
            <button
              type="button"
              className="btn"
              disabled={!canExport || !isVideo || !caps.ffmpegAvailable}
              onClick={() => onExport("video_remux")}
            >
              <Film size={15} />
              Video + Audio
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
