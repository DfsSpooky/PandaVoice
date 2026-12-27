import { useEffect } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Cpu,
  Download,
  FileAudio,
  Film,
  FolderOpen,
  Layers,
  X,
} from "lucide-react";
import { SuperTip } from "./SuperTip";
import type { Capabilities, MediaInspection, ProcessResponse } from "../types";

interface BackstageViewProps {
  media: MediaInspection | null;
  result: ProcessResponse | null;
  caps: Capabilities;
  exporting: string | null;
  onClose: () => void;
  onOpenFile: () => void;
  onExport: (format: "wav24" | "mp3" | "video_remux") => void;
  onOpenBatch: () => void;
}

function formatDuration(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function BackstageView({
  media,
  result,
  caps,
  exporting,
  onClose,
  onOpenFile,
  onExport,
  onOpenBatch,
}: BackstageViewProps) {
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

        <SuperTip
          title="Abrir archivo"
          description="Carga un nuevo audio o video desde tu equipo para mejorarlo a Modo Estudio."
          className="supertip-block"
        >
          <button
            type="button"
            className="backstage-nav-item"
            onClick={() => {
              onClose();
              onOpenFile();
            }}
          >
            <FolderOpen size={16} />
            <span>Abrir archivo…</span>
          </button>
        </SuperTip>

        <SuperTip
          title="Guardar WAV 24-bit"
          description="Máxima calidad sin pérdida (48 kHz / 24-bit), estándar para Premiere, DaVinci y CapCut."
          className="supertip-block"
        >
          <button
            type="button"
            className="backstage-nav-item"
            disabled={!canExport}
            onClick={() => onExport("wav24")}
          >
            <Download size={16} />
            <span>Guardar WAV 24-bit</span>
          </button>
        </SuperTip>

        <SuperTip
          title="Guardar MP3 320 kbps"
          description="Archivo ligero y compatible con cualquier celular, correo o plataforma web."
          className="supertip-block"
        >
          <button
            type="button"
            className="backstage-nav-item"
            disabled={!canExport || !caps.ffmpegAvailable}
            onClick={() => onExport("mp3")}
          >
            <FileAudio size={16} />
            <span>Guardar MP3 320k</span>
          </button>
        </SuperTip>

        <SuperTip
          title="Exportar Video"
          description="Conserva tu video intacto sin re-renderizar y reemplaza solo el audio por la versión de estudio."
          className="supertip-block"
        >
          <button
            type="button"
            className="backstage-nav-item"
            disabled={!canExport || !isVideo || !caps.ffmpegAvailable}
            onClick={() => onExport("video_remux")}
          >
            <Film size={16} />
            <span>Exportar Video</span>
          </button>
        </SuperTip>

        <SuperTip
          title="Procesamiento por lotes"
          description="Mejora varios audios o videos de una sola vez aplicando el mismo estilo."
          className="supertip-block"
        >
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
        </SuperTip>

        <div style={{ flex: 1 }} />

        <SuperTip
          title="Cerrar panel de Archivo"
          description="Vuelve a la pestaña en la que estabas trabajando."
          shortcut="Esc"
          placement="top"
          className="supertip-block"
        >
          <button type="button" className="backstage-nav-item" onClick={onClose}>
            <X size={16} />
            <span>Cerrar (Esc)</span>
          </button>
        </SuperTip>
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
                No hay ningún archivo abierto todavía. Usa &ldquo;Abrir archivo…&rdquo; o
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
                Remuestreo Blackman-sinc a 48 kHz sin pérdida
              </li>
              <li>
                <CheckCircle2 size={14} className="rb-icon-accent" />
                Filtro paso alto (70–90 Hz) y eliminación de DC
              </li>
              <li>
                <CheckCircle2 size={14} className="rb-icon-accent" />
                Supresión neuronal de ruido RNNoise + VAD
              </li>
              <li>
                <CheckCircle2 size={14} className="rb-icon-accent" />
                De-reverb espectral STFT (1024-pt Hann)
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

        <div className="backstage-card" style={{ marginTop: 16 }}>
          <h3>Exportación rápida</h3>
          <div className="backstage-export-row">
            <SuperTip
              title="WAV Estudio (48 kHz / 24-bit)"
              description="La mejor opción para editar después en Premiere, DaVinci Resolve, CapCut o Final Cut."
              tip="No pierde nada de calidad."
            >
              <button
                type="button"
                className="btn btn-primary"
                disabled={!canExport}
                onClick={() => onExport("wav24")}
              >
                <Download size={15} />
                WAV Estudio (48 kHz / 24-bit)
              </button>
            </SuperTip>
            <SuperTip
              title="MP3 320 kbps"
              description="Ideal para compartir rápido por WhatsApp, correo o subir directo a plataformas de podcast."
            >
              <button
                type="button"
                className="btn"
                disabled={!canExport || !caps.ffmpegAvailable}
                onClick={() => onExport("mp3")}
              >
                <FileAudio size={15} />
                MP3 320 kbps
              </button>
            </SuperTip>
            <SuperTip
              title="Video con Audio Mejorado"
              description="Copia tu imagen original sin perder calidad y cambia solo la pista de audio en segundos."
            >
              <button
                type="button"
                className="btn"
                disabled={!canExport || !isVideo || !caps.ffmpegAvailable}
                onClick={() => onExport("video_remux")}
              >
                <Film size={15} />
                Video con Audio Mejorado
              </button>
            </SuperTip>
          </div>
        </div>
      </section>
    </div>
  );
}
