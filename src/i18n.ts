export type Lang = "es" | "en";

const LANG_KEY = "pandavoice-lang";

export function readInitialLang(): Lang {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    return saved === "en" ? "en" : "es";
  } catch {
    return "es";
  }
}

export function saveLang(lang: Lang): void {
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    /* ignore */
  }
}

export const COPY = {
  es: {
    tabs: {
      inicio: "Inicio",
      limpieza: "Limpieza IA",
      mastering: "Mastering",
      exportar: "Exportar",
      lote: "Lote",
    },
    fileTab: "Archivo",
    open: "Abrir",
    record: "Grabar",
    enhance: "Mejorar",
    reprocess: "Reprocesar",
    showInFolder: "Mostrar en carpeta",
    updateAvailable: "Nueva versión",
    diagnosisTitle: "Diagnóstico inteligente",
    scoreLabel: "Calidad",
    snrLabel: "SNR",
    fixMonoBtn: "Corregir a Mono",
    applySuggested: "Aplicar sugerido",
    previewSegmentBadge: "Vista previa de tramo",
    processFullFile: "Procesar archivo completo",
    selectSegment12: "Tramo 12 s",
    clearSegment: "Todo el archivo",
    testSegment: "Probar tramo",
    issues: {
      single_channel_mic: "Audio detectado solo en un canal (micrófono mono en pista estéreo).",
      high_noise: "Nivel de ruido de fondo elevado.",
      low_volume: "Volumen promedio bajo.",
      clipping: "Picos cercanos a saturación (clipping).",
      wide_dynamics: "Diferencia amplia entre frases suaves y fuertes.",
    } as Record<string, string>,
    recorder: {
      title: "Grabar voz desde micrófono",
      subtitle: "Graba una prueba o locución directa y procésala en Modo Estudio al instante.",
      start: "Iniciar grabación",
      stop: "Detener y cargar",
      cancel: "Cancelar",
      recording: "Grabando…",
      ready: "Listo para grabar",
      permissionError: "No se pudo acceder al micrófono. Revisa los permisos del sistema.",
      saving: "Guardando grabación…",
    },
    watch: {
      title: "Carpeta vigilada (Watch Folder)",
      desc: "Todo audio o video nuevo que caiga en la carpeta de entrada se limpiará y exportará automáticamente.",
      inputLabel: "Carpeta de entrada",
      outputLabel: "Carpeta de salida",
      pick: "Elegir",
      start: "Activar vigilancia",
      stop: "Detener vigilancia",
      active: "Vigilando en segundo plano",
      inactive: "Inactiva",
      processed: "Procesados automáticamente",
    },
    recentTitle: "Archivos recientes",
    recentEmpty: "Tus archivos abiertos aparecerán aquí para volver a ellos en 1 clic.",
    updatesTitle: "Actualizaciones",
    checkUpdates: "Buscar actualizaciones",
    checkingUpdates: "Buscando…",
    upToDate: "Tienes la última versión disponible.",
    newVersionFound: "Hay una nueva versión lista para descargar en GitHub:",
    downloadRelease: "Abrir Release en GitHub",
    shortcutsTitle: "Atajos de teclado",
    languageLabel: "Idioma",
  },
  en: {
    tabs: {
      inicio: "Home",
      limpieza: "AI Cleanup",
      mastering: "Mastering",
      exportar: "Export",
      lote: "Batch",
    },
    fileTab: "File",
    open: "Open",
    record: "Record",
    enhance: "Enhance",
    reprocess: "Reprocess",
    showInFolder: "Show in folder",
    updateAvailable: "Update",
    diagnosisTitle: "Smart diagnosis",
    scoreLabel: "Quality",
    snrLabel: "SNR",
    fixMonoBtn: "Fix to Mono",
    applySuggested: "Apply suggested",
    previewSegmentBadge: "Segment preview",
    processFullFile: "Process full file",
    selectSegment12: "12s clip",
    clearSegment: "Full file",
    testSegment: "Test clip",
    issues: {
      single_channel_mic: "Audio detected on one channel only (mono mic on stereo track).",
      high_noise: "High background noise floor detected.",
      low_volume: "Low average loudness detected.",
      clipping: "Peaks near clipping/distortion.",
      wide_dynamics: "Wide loudness difference between quiet and loud phrases.",
    } as Record<string, string>,
    recorder: {
      title: "Record voice from microphone",
      subtitle: "Capture a quick test or voice-over and send it straight to Studio Mode.",
      start: "Start recording",
      stop: "Stop & load",
      cancel: "Cancel",
      recording: "Recording…",
      ready: "Ready to record",
      permissionError: "Could not access microphone. Check system permissions.",
      saving: "Saving recording…",
    },
    watch: {
      title: "Watch Folder",
      desc: "Any new audio or video dropped into the input folder is cleaned and exported automatically.",
      inputLabel: "Input folder",
      outputLabel: "Output folder",
      pick: "Choose",
      start: "Start watching",
      stop: "Stop watching",
      active: "Watching in background",
      inactive: "Inactive",
      processed: "Auto-processed",
    },
    recentTitle: "Recent files",
    recentEmpty: "Opened files will appear here for one-click access.",
    updatesTitle: "Updates",
    checkUpdates: "Check for updates",
    checkingUpdates: "Checking…",
    upToDate: "You are running the latest version.",
    newVersionFound: "A newer version is ready to download on GitHub:",
    downloadRelease: "Open GitHub Release",
    shortcutsTitle: "Keyboard shortcuts",
    languageLabel: "Language",
  },
} as const;
