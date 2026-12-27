<div align="center">

<img src="src-tauri/icons/128x128@2x.png" alt="PandaVoice Studio" width="108" />

# PandaVoice Studio

**Transforma cualquier grabación de audio o video en sonido modo estudio — 100% local, privado y en segundos.**

[![CI (macOS y Windows)](https://github.com/DfsSpooky/PandaVoice/actions/workflows/ci.yml/badge.svg)](https://github.com/DfsSpooky/PandaVoice/actions/workflows/ci.yml)
[![Último Release](https://img.shields.io/github/v/release/DfsSpooky/PandaVoice?label=release&color=0ea5e9)](https://github.com/DfsSpooky/PandaVoice/releases/latest)
[![Descargas](https://img.shields.io/github/downloads/DfsSpooky/PandaVoice/total?label=descargas&color=10b981)](https://github.com/DfsSpooky/PandaVoice/releases)
![Plataformas](https://img.shields.io/badge/plataformas-macOS%20%7C%20Windows%20%7C%20Linux-1f2937)
![Rust](https://img.shields.io/badge/motor-Rust%20DSP-dea584?logo=rust&logoColor=white)
![Tauri v2](https://img.shields.io/badge/app-Tauri%20v2-24c8db?logo=tauri&logoColor=white)
![React 19](https://img.shields.io/badge/UI-React%2019-61dafb?logo=react&logoColor=111827)
[![Licencia MIT](https://img.shields.io/badge/licencia-MIT-22c55e)](LICENSE)

[Descargar](#-descarga-e-instalación) · [Características](#-características-principales) · [Motor DSP](#-motor-de-audio-dsp-8-etapas-a-48-khz) · [Presets](#-estilos-de-estudio-presets) · [CLI](#-uso-por-línea-de-comandos-cli) · [Desarrollo](#-desarrollo-local-y-tests) · [Contribuir](#-contribuir)

</div>

---

## ✨ ¿Por qué PandaVoice Studio?

- 🔒 **100% privado y offline:** todo el procesamiento se ejecuta en tu propia computadora. Tus audios nunca se suben a la nube.
- 💸 **Sin suscripciones ni límites de minutos:** procesa grabaciones cortas o podcasts de horas tantas veces como quieras.
- 🎚️ **Calidad profesional 48 kHz / 24-bit:** motor DSP escrito en **Rust** con limpieza neuronal **RNNoise**, de-reverb espectral, EQ, compresión, normalización **EBU R128** y limitador **True-Peak (`-1.0 dBTP`)**.
- ⚡ **Multiplataforma y ultraligera:** aplicación de escritorio nativa construida con **Tauri v2** para **macOS (Apple Silicon e Intel)** y **Windows 64-bit**.

---

## 📥 Descarga e instalación

Descarga la versión más reciente desde **[GitHub Releases](https://github.com/DfsSpooky/PandaVoice/releases/latest)**:

| Sistema operativo | Arquitectura | Archivo a descargar |
| :--- | :--- | :--- |
| **macOS** | Apple Silicon (M1 / M2 / M3 / M4) | `...aarch64.dmg` |
| **macOS** | Intel (x86_64) | `...x64.dmg` |
| **Windows** | 64-bit (x64) | `...-setup.exe` o `....msi` |
| **Linux** | 64-bit (x86_64) | `....AppImage` o `....deb` |

<details>
<summary><b>ℹ️ Primer inicio (macOS Gatekeeper / Windows SmartScreen) y FFmpeg integrado</b></summary>

#### Avisos de seguridad al abrir por primera vez
Al ser un proyecto open source sin certificado comercial de pago, el sistema operativo puede mostrar una advertencia la primera vez:
- **macOS:** haz clic derecho sobre la app → **Abrir** → confirma **Abrir** (o permite la ejecución en *Ajustes del Sistema → Privacidad y seguridad*).
- **Windows:** en la ventana de SmartScreen pulsa **Más información** → **Ejecutar de todas formas**.

#### FFmpeg ya viene incluido
Los instaladores oficiales de **macOS (Apple Silicon e Intel)** y **Windows 64-bit** ya incluyen **FFmpeg estático empaquetado** como *sidecar* — no necesitas instalar nada adicional ni configurar el `PATH` para abrir/remuxear videos (`MP4`, `MOV`, `MKV`, `WEBM`) o exportar `MP3 320 kbps`.

</details>

---

## 🚀 Características principales

- **Interfaz en cinta estilo Microsoft Office 2010:** navegación por pestañas (**Inicio**, **Limpieza IA**, **Mastering**, **Exportar**, **Lote**) y menú **Archivo** (Backstage).
- **Dos temas + bilingüe:** **Obsidian 2010** / **Silver 2010** e idioma **Español / Inglés (`ES / EN`)**.
- **Diagnóstico inteligente y corrección Mono:** al abrir un archivo calcula puntuación de calidad, SNR, saturación y detecta micrófonos grabados en un solo canal con botón **Corregir a Mono** en 1 clic.
- **Comparador A/B en vivo y prueba de tramo rápido:** selecciona un fragmento (`Tramo 12 s` o `Shift + arrastrar` en la onda) para probar presets en segundos y alterna **A / B** con `Tab` o `B`.
- **Grabador directo de micrófono (`Ctrl/⌘ + R`):** graba con medidor VU en vivo y pásalo directo a Modo Estudio.
- **Presets personalizados (`.json`):** guarda, usa, importa y exporta tus propios ajustes.
- **Procesamiento por lotes y Carpeta Vigilada (*Watch Folder*):** automatiza carpetas completas en segundo plano y abre la carpeta destino en 1 clic.
- **Verificador de actualizaciones y «Abrir con PandaVoice»:** detecta nuevos Releases en GitHub y registra formatos de audio/video en el sistema.
- **Atajos de estudio:** `Espacio` (Play/Pausa), `Tab`/`B` (A/B), `Ctrl/⌘+O` (Abrir), `Ctrl/⌘+Enter` (Mejorar), `Ctrl/⌘+S` (WAV 24-bit), `Ctrl/⌘+R` (Grabar).

---

## 🧠 Motor de audio DSP (8 etapas a 48 kHz)

El crate [`crates/pandavoice-dsp`](crates/pandavoice-dsp) ejecuta una cadena determinista de 8 etapas a **48 kHz**:

```mermaid
flowchart LR
  A["1. Decodificación y Remuestreo (48 kHz)"] --> B["2. DC Block + Paso Alto (70-90 Hz)"]
  B --> C["3. Anti-Ruido IA RNNoise + VAD"]
  C --> D["4. De-Reverb Espectral (realfft)"]
  D --> E["5. Recorte de Silencios (opcional)"]
  E --> F["6. Soft-Gate + De-Esser + EQ 4 bandas + Compresor"]
  F --> G["7. Normalización EBU R128 (LUFS)"]
  G --> H["8. Limitador Lookahead (-1.0 dBTP)"]
```

1. **Decodificación y remuestreo a 48 kHz:** lectura nativa con `symphonia` (y `ffmpeg` para video/códecs extra) más remuestreo limpio al estándar de cine, video y podcast.
2. **Eliminación de DC y filtro paso alto (70–90 Hz):** remueve golpes de mesa y retumbes subgraves.
3. **Limpieza neuronal anti-ruido (`nnnoiseless` / RNNoise):** suprime ventiladores, aire acondicionado, calle y estática extrayendo detección de actividad de voz (**VAD**).
4. **De-reverb espectral (`realfft`):** atenúa eco y reverberación de cuartos sin artefactos metálicos.
5. **Recorte opcional de silencios largos:** acorta pausas mayores a `650 ms` hasta `~220 ms` guiado por VAD con *crossfades* suaves.
6. **Cadena vocal de estudio:** **Soft-Gate** guiado por VAD, **De-Esser** dinámico, **EQ de 4 bandas** (calidez, limpieza de *mud*, presencia y aire) y **Compresor vocal**.
7. **Normalización EBU R128 (`ebur128`):** ajusta el volumen integrado al objetivo elegido (`-14`, `-16` o `-18 LUFS`).
8. **Limitador Lookahead True-Peak:** protege contra saturación manteniendo el pico real en `≤ -1.0 dBTP`.

---

## 🎛️ Estilos de estudio (Presets)

| Preset | ID (CLI) | Objetivo | Paso alto | Compresión | Silencios | Ideal para |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| **Podcast Cálido** | `podcast-warm` | `-16 LUFS` | `75 Hz` | `3.2:1` | No | Entrevistas, charlas y voice-overs largos |
| **YouTube / Reels** | `youtube-crisp` | `-14 LUFS` | `90 Hz` | `3.8:1` | Sí | YouTube, Reels, TikTok y tutoriales dinámicos |
| **Broadcast Radio** | `broadcast-radio` | `-14 LUFS` | `70 Hz` | `4.8:1` | No | Locuciones comerciales y presencia fuerte |
| **Voz Natural** | `natural-clean` | `-16 LUFS` | `80 Hz` | `2.2:1` | No | Micrófonos buenos que solo necesitan limpieza |

---

## 📂 Formatos soportados

| Tipo | Formatos | Requisito |
| :--- | :--- | :--- |
| **Entrada — Audio** | `WAV`, `MP3`, `M4A` / `AAC`, `FLAC`, `OGG`, `AIFF`, `OPUS` | Nativo en Rust (`symphonia`) |
| **Entrada — Video** | `MP4`, `MOV`, `MKV`, `WEBM`, `M4V`, `AVI` | FFmpeg *(incluido en instaladores)* |
| **Salida — Estudio** | `WAV` 48 kHz / 24-bit y `WAV` 44.1 kHz / 16-bit | Nativo en Rust (`hound`) |
| **Salida — Comprimida / Lossless** | `MP3` 320 kbps, `FLAC`, `M4A` / `AAC` 256 kbps | FFmpeg *(incluido en instaladores)* |
| **Salida — Video remux** | Mantiene video original intacto (`-c:v copy`) + audio mejorado | FFmpeg *(incluido en instaladores)* |

---

## 💻 Uso por línea de comandos (CLI)

Además de la app de escritorio, puedes procesar audio directamente desde la terminal con `pandavoice-cli`:

```bash
cargo run --release --bin pandavoice-cli -- entrada.wav salida_estudio.wav --preset podcast-warm
```

Opciones disponibles:
- `--preset <id>`: `podcast-warm` *(por defecto)*, `youtube-crisp`, `broadcast-radio` o `natural-clean`.
- `--trim`: activa el recorte automático de silencios largos (`> 650 ms`).

Ejemplo para YouTube recortando pausas:

```bash
cargo run --release --bin pandavoice-cli -- grabacion.m4a voz_youtube.wav --preset youtube-crisp --trim
```

---

## 🗂️ Estructura del proyecto

```text
PandaVoice/
├── crates/
│   └── pandavoice-dsp/     # Motor de audio en Rust (DSP, RNNoise, EBU R128, I/O) + CLI
├── src/                    # Interfaz React 19 + TypeScript (Cinta Office 2010, A/B, Lote)
├── src-tauri/              # Integración Tauri v2, comandos IPC, iconos y configuración
├── scripts/
│   ├── bump-version.mjs    # Sincroniza versión en package.json, Cargo.toml, tauri.conf.json y CHANGELOG
│   └── download-ffmpeg.mjs # Descarga FFmpeg estático hacia src-tauri/binaries/ para empaquetado
└── .github/
    ├── ISSUE_TEMPLATE/     # Plantillas para reportes de errores y sugerencias
    └── workflows/          # CI, Releases (macOS + Windows) y bump de versión en 1 clic
```

---

## 🛠️ Desarrollo local y tests

### Requisitos
- **Rust** (`rustup` / `cargo` stable)
- **Node.js** 20+ y `npm`
- **FFmpeg** *(opcional, recomendado para video y MP3)*

### Comandos principales

```bash
# Clonar el repositorio
git clone https://github.com/DfsSpooky/PandaVoice.git
cd PandaVoice

# Instalar dependencias de frontend
npm install

# Iniciar en modo desarrollo (Tauri + Vite; usa FFmpeg del sistema si está instalado)
npm run tauri dev

# Descargar FFmpeg estático localmente (opcional para desarrollo o empaquetado)
npm run ffmpeg:fetch

# Compilar instalador nativo para tu sistema operativo actual con FFmpeg empaquetado
npm run tauri:build:bundled

# Compilar instalador nativo sin empaquetar FFmpeg
npm run tauri build

# Ejecutar los tests del workspace en Rust
cargo test --workspace

# Verificar compilación de frontend y sincronización de versiones
npm run version:check
npm run build
```

---

## 📦 Guía de releases y versionado (Mantenedores)

<details>
<summary><b>Ver cómo funcionan las versiones y los instaladores automáticos en GitHub Actions</b></summary>

Las versiones siguen versionado semántico estricto **`MAYOR.MENOR.PARCHE`** (requerido por los instaladores `.msi` de Windows):
- **`patch`** (`0.1.0 → 0.1.1`): corrección de errores o ajustes pequeños.
- **`minor`** (`0.1.0 → 0.2.0`): nuevas funciones compatibles (presets, efectos, UI).
- **`major`** (`0.1.0 → 1.0.0`): gran lanzamiento estable o cambio mayor.

El script [`scripts/bump-version.mjs`](scripts/bump-version.mjs) mantiene sincronizada la versión en `package.json`, `package-lock.json`, `Cargo.toml`, `src-tauri/tauri.conf.json` y `CHANGELOG.md`.

### Workflows incluidos
- **[`.github/workflows/ci.yml`](.github/workflows/ci.yml):** verifica build y tests en `macos-latest` y `windows-latest` en cada push/PR a `main`.
- **[`.github/workflows/release.yml`](.github/workflows/release.yml):** compila y sube a GitHub Releases los 3 instaladores (**macOS Apple Silicon**, **macOS Intel** y **Windows 64-bit**).
- **[`.github/workflows/bump-version.yml`](.github/workflows/bump-version.yml):** incrementa versión, actualiza `CHANGELOG.md`, crea el tag `vX.Y.Z` y dispara el release automáticamente.

### Forma 1 — Desde GitHub (1 clic)
1. Ve a **Settings → Actions → General → Workflow permissions** y activa **Read and write permissions** (solo una vez).
2. Ve a la pestaña **Actions** → **Nueva Versión y Release** → **Run workflow**.
3. Elige `patch`, `minor` o `major` (o escribe una versión exacta en `custom_version`, por ejemplo `0.1.0` o `1.0.0`).
4. Cuando termine, abre **Releases**, revisa el borrador generado y pulsa **Publish release**.

### Forma 2 — Desde terminal
```bash
npm run version:check
npm run version:patch   # o minor / major

git add -A
git commit -m "chore(release): v0.1.1"
git tag -a v0.1.1 -m "PandaVoice Studio v0.1.1"
git push && git push --tags
```

</details>

---

## 🤝 Contribuir

¡Las contribuciones, ideas de nuevos presets y reportes de errores son bienvenidos!

- Consulta la guía en **[CONTRIBUTING.md](CONTRIBUTING.md)**.
- Revisa el historial de cambios en **[CHANGELOG.md](CHANGELOG.md)**.
- Reporta errores o propón mejoras en **[GitHub Issues](https://github.com/DfsSpooky/PandaVoice/issues)**.

---

## 📄 Licencia

Distribuido bajo la licencia **[MIT](LICENSE)**.
