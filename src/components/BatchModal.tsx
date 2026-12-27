import {
  CheckCircle2,
  Eye,
  FolderOpen,
  Layers,
  Loader2,
  Square,
  Trash2,
  XCircle,
} from "lucide-react";
import { COPY, type Lang } from "../i18n";
import { SuperTip } from "./SuperTip";
import type {
  BatchItemResult,
  BatchProgressEvent,
  ExportFormat,
  WatchFolderEvent,
  WatchFolderStatus,
} from "../types";

interface BatchModalProps {
  lang: Lang;
  paths: string[];
  outputDir: string;
  format: ExportFormat;
  running: boolean;
  results: BatchItemResult[] | null;
  progress: BatchProgressEvent | null;
  error: string | null;
  onAddFiles: () => void;
  onPickFolder: () => void;
  onRun: () => void;
  onRemoveFile: (path: string) => void;
  onRevealPath: (path: string) => void;
  watchStatus: WatchFolderStatus;
  watchInputDir: string;
  watchOutputDir: string;
  watchEvents: WatchFolderEvent[];
  onWatchPickInput: () => void;
  onWatchPickOutput: () => void;
  onWatchStart: () => void;
  onWatchStop: () => void;
}

export function BatchModal({
  lang,
  paths,
  outputDir,
  format,
  running,
  results,
  progress,
  error,
  onAddFiles,
  onPickFolder,
  onRun,
  onRemoveFile,
  onRevealPath,
  watchStatus,
  watchInputDir,
  watchOutputDir,
  watchEvents,
  onWatchPickInput,
  onWatchPickOutput,
  onWatchStart,
  onWatchStop,
}: BatchModalProps) {
  const tw = COPY[lang].watch;
  const fileNameOf = (p: string) => p.split(/[\\/]/).pop() ?? p;
  const formatLabel: Record<ExportFormat, string> = {
    wav24: "WAV 48 kHz / 24-bit",
    wav16_44k: "WAV 44.1 kHz / 16-bit",
    mp3: "MP3 320 kbps",
    flac: "FLAC (lossless)",
    m4a: "M4A / AAC 256k",
    video_remux: "Video (Audio mejorado)",
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div className="document-sheet" role="region" aria-label="Cola de procesamiento por lotes">
        <div className="file-header" style={{ marginBottom: 14 }}>
          <div className="file-meta">
            <div className="file-icon">
              <Layers size={18} />
            </div>
            <div>
              <h2 className="file-name">Cola de Lote ({paths.length} archivos)</h2>
              <p className="file-specs">
                Salida: {formatLabel[format]} · Carpeta:{" "}
                {outputDir ? fileNameOf(outputDir) : "Sin seleccionar"}
              </p>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {outputDir ? (
              <button
                type="button"
                className="btn"
                onClick={() => onRevealPath(outputDir)}
              >
                <FolderOpen size={14} />
                {COPY[lang].showInFolder}
              </button>
            ) : null}
            <SuperTip
              title="Carpeta de destino"
              description="Elige dónde se guardarán todos los archivos mejorados. Se añadirá «_studio» al nombre sin borrar tus originales."
            >
              <button type="button" className="btn" onClick={onPickFolder} disabled={running}>
                <FolderOpen size={15} />
                {outputDir ? "Cambiar carpeta" : "Elegir carpeta"}
              </button>
            </SuperTip>
            <SuperTip
              title="Añadir archivos a la cola"
              description="Puedes elegir uno o varios audios y videos de una vez."
            >
              <button type="button" className="btn" onClick={onAddFiles} disabled={running}>
                + Añadir archivos
              </button>
            </SuperTip>
          </div>
        </div>

        <div className="batch-list">
          {paths.length === 0 ? (
            <div className="empty-batch">
              <Layers size={32} className="rb-icon-accent" />
              <p>
                Arrastra varios archivos de audio o video a la ventana o pulsa{" "}
                <strong>Añadir</strong> en la cinta superior.
              </p>
            </div>
          ) : (
            paths.map((p) => {
              const r = results?.find((x) => x.inputPath === p);
              const isCurrent = running && progress && fileNameOf(p) === progress.fileName;
              return (
                <div className="batch-item" key={p}>
                  <span className="batch-item-name" title={p}>
                    {fileNameOf(p)}
                  </span>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    {r ? (
                      r.ok ? (
                        <>
                          <SuperTip
                            title="Archivo listo"
                            description={`Guardado en: ${r.outputPath ?? ""}`}
                            tip={`Volumen normalizado de ${r.beforeLufs?.toFixed(1) ?? "—"} a ${r.afterLufs?.toFixed(1) ?? "—"} LUFS.`}
                          >
                            <span className="batch-status ok">
                              <CheckCircle2 size={14} />
                              {r.afterLufs?.toFixed(1)} LUFS
                            </span>
                          </SuperTip>
                          {r.outputPath ? (
                            <button
                              type="button"
                              className="btn btn-ghost"
                              style={{ padding: "4px 6px" }}
                              onClick={() => onRevealPath(r.outputPath!)}
                              title={COPY[lang].showInFolder}
                            >
                              <FolderOpen size={13} />
                            </button>
                          ) : null}
                        </>
                      ) : (
                        <SuperTip
                          title="No se pudo procesar"
                          description={r.error ?? "Ocurrió un error inesperado con este archivo."}
                        >
                          <span className="batch-status err">
                            <XCircle size={14} />
                            Error
                          </span>
                        </SuperTip>
                      )
                    ) : isCurrent ? (
                      <span className="batch-status">
                        <Loader2 size={13} className="spin" />
                        {progress.percent}% · {progress.stage}
                      </span>
                    ) : (
                      <SuperTip
                        title="Quitar de la cola"
                        description="Elimina este archivo de la lista sin borrarlo de tu equipo."
                      >
                        <button
                          type="button"
                          className="btn btn-ghost"
                          style={{ padding: 4 }}
                          onClick={() => onRemoveFile(p)}
                          disabled={running}
                          aria-label={`Quitar ${fileNameOf(p)}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      </SuperTip>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {error ? (
          <div className="banner error" style={{ marginTop: 12 }}>
            {error}
          </div>
        ) : null}

        <div style={{ marginTop: 16, display: "flex", justifyContent: "flex-end" }}>
          <SuperTip
            title="Procesar toda la cola"
            description="Aplica el estilo y ajustes actuales a todos los archivos de la lista uno por uno."
            tip="Si aún no elegiste carpeta, te la pediremos al iniciar."
            placement="top"
          >
            <button
              type="button"
              className="btn btn-primary"
              onClick={onRun}
              disabled={running || paths.length === 0}
            >
              {running ? (
                <>
                  <Loader2 size={15} className="spin" />
                  Procesando lote...
                </>
              ) : (
                `Procesar ${paths.length} ${paths.length === 1 ? "archivo" : "archivos"} ahora`
              )}
            </button>
          </SuperTip>
        </div>
      </div>

      {/* Watch Folder Automation Card */}
      <div className="document-sheet watch-card" role="region" aria-label={tw.title}>
        <div className="file-header" style={{ marginBottom: 10 }}>
          <div className="file-meta">
            <div className={`file-icon ${watchStatus.active ? "watch-live" : ""}`}>
              <Eye size={18} />
            </div>
            <div>
              <h3 className="file-name" style={{ fontSize: 14.5 }}>
                {tw.title}
                <span className={`watch-pill ${watchStatus.active ? "on" : ""}`}>
                  {watchStatus.active ? tw.active : tw.inactive}
                </span>
              </h3>
              <p className="file-specs" style={{ fontFamily: "inherit" }}>
                {tw.desc}
              </p>
            </div>
          </div>

          {watchStatus.active ? (
            <button type="button" className="btn" onClick={onWatchStop}>
              <Square size={13} />
              {tw.stop}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              onClick={onWatchStart}
              disabled={!watchInputDir || !watchOutputDir}
            >
              <Eye size={14} />
              {tw.start}
            </button>
          )}
        </div>

        <div className="watch-grid">
          <div className="watch-folder-row">
            <span>{tw.inputLabel}</span>
            <button type="button" className="btn" onClick={onWatchPickInput} disabled={watchStatus.active}>
              <FolderOpen size={13} />
              {watchInputDir ? fileNameOf(watchInputDir) : tw.pick}
            </button>
          </div>
          <div className="watch-folder-row">
            <span>{tw.outputLabel}</span>
            <button type="button" className="btn" onClick={onWatchPickOutput} disabled={watchStatus.active}>
              <FolderOpen size={13} />
              {watchOutputDir ? fileNameOf(watchOutputDir) : tw.pick}
            </button>
          </div>
        </div>

        {watchEvents.length > 0 ? (
          <div className="watch-feed">
            <div className="watch-feed-title">
              {tw.processed}: <strong>{watchEvents.filter((e) => e.ok).length}</strong>
            </div>
            {watchEvents.slice(0, 5).map((ev, i) => (
              <div className="batch-item" key={`${ev.fileName}-${ev.timestamp}-${i}`}>
                <span className="batch-item-name">{ev.fileName}</span>
                {ev.ok ? (
                  <span className="batch-status ok">
                    <CheckCircle2 size={13} />
                    {ev.afterLufs?.toFixed(1)} LUFS
                  </span>
                ) : (
                  <span className="batch-status err" title={ev.error ?? ""}>
                    <XCircle size={13} />
                    Error
                  </span>
                )}
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
