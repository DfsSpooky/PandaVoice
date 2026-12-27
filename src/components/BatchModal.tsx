import { CheckCircle2, FolderOpen, Layers, Loader2, Trash2, XCircle } from "lucide-react";
import { SuperTip } from "./SuperTip";
import type { BatchItemResult, BatchProgressEvent } from "../types";
import type { BatchFormat } from "./Ribbon";

interface BatchModalProps {
  paths: string[];
  outputDir: string;
  format: BatchFormat;
  running: boolean;
  results: BatchItemResult[] | null;
  progress: BatchProgressEvent | null;
  error: string | null;
  onAddFiles: () => void;
  onPickFolder: () => void;
  onRun: () => void;
  onRemoveFile: (path: string) => void;
}

export function BatchModal({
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
}: BatchModalProps) {
  const fileNameOf = (p: string) => p.split(/[\\/]/).pop() ?? p;
  const formatLabel =
    format === "wav24"
      ? "WAV 48 kHz / 24-bit"
      : format === "mp3"
        ? "MP3 320 kbps"
        : "Video (Audio mejorado)";

  return (
    <div className="document-sheet" role="region" aria-label="Cola de procesamiento por lotes">
      <div className="file-header" style={{ marginBottom: 14 }}>
        <div className="file-meta">
          <div className="file-icon">
            <Layers size={18} />
          </div>
          <div>
            <h2 className="file-name">Cola de Lote ({paths.length} archivos)</h2>
            <p className="file-specs">
              Salida: {formatLabel} · Carpeta: {outputDir ? fileNameOf(outputDir) : "Sin seleccionar"}
            </p>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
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
  );
}
