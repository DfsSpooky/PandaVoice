# Historial de cambios (Changelog)

Todas las versiones de **PandaVoice Studio** siguen versionado semántico (`MAYOR.MENOR.PARCHE`):
- **PARCHE** (`0.1.0 → 0.1.1`): correcciones de errores y pequeños ajustes.
- **MENOR** (`0.1.0 → 0.2.0`): nuevas funciones compatibles con lo anterior.
- **MAYOR** (`0.1.0 → 1.0.0`): primer lanzamiento estable o cambios grandes.

## [v0.1.1] - 2026-12-27

### Cambios
- Actualización de versión a v0.1.1.

## [v0.1.0] - 2026-12-26

### Agregado
- Motor de audio nativo en **Rust (`pandavoice-dsp`)** a **48 kHz / 24-bit** con limpieza neuronal **RNNoise**, de-reverb espectral (`realfft`), soft-gate VAD, de-esser dinámico, EQ de 4 bandas, compresor vocal, normalización **EBU R128 (`ebur128`)** y limitador True-Peak (`-1.0 dBTP`).
- App de escritorio multiplataforma **macOS y Windows** con **Tauri v2**.
- Soporte para audio (`WAV`, `MP3`, `M4A`, `FLAC`, `OGG`) y video (`MP4`, `MOV`, `MKV`, `WEBM`) con remux sin re-renderizar.
- Interfaz moderna en cinta estilo **Microsoft Office 2010** con menú Backstage (`Archivo`), galería de Estilos de Estudio, temas **Obsidian 2010** / **Silver 2010**, barra de estado y comparador **A/B** en vivo.
- **SuperTips** enriquecidos en español, guía de 3 pasos y modo de procesamiento por **lotes**.
- **FFmpeg estático empaquetado** automáticamente en los instaladores de **macOS (Apple Silicon / Intel)** y **Windows 64-bit** (sin instalación manual), con ejecución silenciosa en Windows (`CREATE_NO_WINDOW`).
- Pipelines automáticos de **GitHub Actions** (CI, Releases para macOS Apple Silicon/Intel y Windows, y bump de versión en 1 clic).
