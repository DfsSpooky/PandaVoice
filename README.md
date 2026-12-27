# PandaVoice Studio

Aplicación de escritorio multiplataforma (**macOS + Windows**) construida con **Rust + Tauri v2 + React** con una interfaz moderna en cinta estilo **Microsoft Office 2010** para transformar cualquier grabación de audio o video en sonido **modo estudio** listo para editar.

## ¿Qué hace el motor de audio en Rust (`crates/pandavoice-dsp`)?

1. **Decodificación universal + remuestreo a 48 kHz** (estándar de video/cine/podcast).
   - Audio nativo en Rust (`symphonia`): WAV, MP3, FLAC, OGG, M4A/AAC, ALAC.
   - Video y códecs extra (vía `ffmpeg` si está instalado): MP4, MOV, MKV, WEBM, M4V, AVI.
2. **Filtro paso alto (70–90 Hz) y eliminación de DC**: limpia golpes de mesa y retumbes graves.
3. **Limpieza neuronal anti-ruido (`nnnoiseless` / RNNoise)** con detección de voz (VAD).
4. **De-reverb espectral (`realfft`)**: reduce el eco/reverberación de cuarto sin artefactos metálicos.
5. **Recorte opcional de silencios largos** con crossfades suaves (sin clics).
6. **Soft-Gate guiado por VAD**, **De-Esser dinámico**, **EQ de estudio de 4 bandas** y **Compresor vocal estéreo**.
7. **Normalización EBU R128 (`ebur128`)** a `-14` / `-16` / `-18 LUFS` y **Limitador Lookahead True-Peak** a `-1.0 dBTP`.
8. **Exportación directa**: WAV 48 kHz / 24-bit, MP3 320 kbps o video original con audio reemplazado (`-c:v copy`).

## Requisitos

- **Rust** (`rustup` / `cargo` stable)
- **Node.js** 20+ y `npm`
- **FFmpeg** (opcional, recomendado para videos MP4/MOV y exportación MP3)
  - macOS: `brew install ffmpeg`
  - Windows: `winget install Gyan.FFmpeg`

## Uso en desarrollo

```bash
npm install
npm run tauri dev
```

## Compilar instalador local

```bash
# macOS (.dmg / .app) o Windows (.msi / .exe) según tu sistema actual
npm run tauri build
```

---

## Subir a GitHub, manejar versiones y compilar para Mac y Windows

### 1. Subir el proyecto a GitHub por primera vez

Crea un repositorio nuevo vacío en GitHub (por ejemplo `PandaVOice`) y ejecuta en esta carpeta:

```bash
git init
git add .
git commit -m "feat: primera versión de PandaVoice Studio v0.1.0"
git branch -M main
git remote add origin https://github.com/TU-USUARIO/PandaVOice.git
git push -u origin main
```

A partir de ese momento, cada vez que hagas `git push` a `main`, el pipeline **[CI (macOS y Windows)](.github/workflows/ci.yml)** compilará y correrá los tests automáticamente en Mac y Windows para asegurarse de que nada se rompió.

### 2. ¿Cómo funcionan las versiones? (Guía rápida)

Las versiones usan 3 números: **`MAYOR.MENOR.PARCHE`** (por ejemplo `0.1.0`):
- **`patch`** (`0.1.0 → 0.1.1`): arreglaste un error o hiciste un ajuste pequeño.
- **`minor`** (`0.1.0 → 0.2.0`): agregaste una función nueva (un preset nuevo, un botón, un efecto).
- **`major`** (`0.1.0 → 1.0.0`): gran lanzamiento estable o cambio enorme.

El script [`scripts/bump-version.mjs`](scripts/bump-version.mjs) mantiene sincronizada **la misma versión** en `package.json`, `package-lock.json`, `Cargo.toml`, `src-tauri/tauri.conf.json` y `CHANGELOG.md` (los instaladores `.msi` de Windows exigen formato `X.Y.Z`).

### 3. Compilar instaladores de Mac y Windows automáticamente

#### Forma 1 — La más fácil (1 clic desde GitHub)
1. Ve a tu repositorio en GitHub → pestaña **Actions**.
2. A la izquierda elige **Nueva Versión y Release**.
3. Pulsa **Run workflow**.
4. Elige `patch`, `minor` o `major` (o escribe una versión exacta como `1.0.0`) y pulsa **Run workflow**.
5. GitHub actualizará los archivos de versión, creará el tag `vX.Y.Z`, y compilará automáticamente los 3 instaladores:
   - **macOS Apple Silicon (M1–M4)** → archivo `...aarch64.dmg`
   - **macOS Intel** → archivo `...x64.dmg`
   - **Windows 64-bit** → archivo `....msi` o `...-setup.exe`
6. Cuando termine, ve a **Releases** en GitHub, revisa el borrador y pulsa **Publish release** para compartirlos.

> **Importante:** En GitHub → **Settings → Actions → General → Workflow permissions**, asegúrate de tener marcada la opción **"Read and write permissions"** para que el workflow pueda guardar el commit de versión, el tag y subir los instaladores al Release.

#### Forma 2 — Desde tu terminal
```bash
# Verifica que todos los archivos tengan la misma versión
npm run version:check

# Sube la versión automáticamente (patch, minor o major)
npm run version:patch

# Guarda el commit, crea el tag y súbelo (esto dispara el build de Mac + Windows)
git add -A
git commit -m "chore(release): v0.1.1"
git tag -a v0.1.1 -m "PandaVoice Studio v0.1.1"
git push && git push --tags
```

## CLI de prueba rápida

```bash
cargo run --release --bin pandavoice-cli -- entrada.wav salida_estudio.wav --preset podcast-warm
```
