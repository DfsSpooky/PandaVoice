# Contribuir a PandaVoice Studio

¡Gracias por tu interés en mejorar **PandaVoice Studio**! Cualquier aporte —reportar un error, proponer un preset, mejorar la documentación o enviar código— es bienvenido.

## 🐛 Reportar un error

Abre un issue usando la plantilla **Reporte de error** e incluye:
- Sistema operativo y arquitectura (ej. macOS Apple Silicon, macOS Intel o Windows 11 x64).
- Versión de PandaVoice Studio.
- Si tienes `ffmpeg` instalado y el formato del archivo de entrada/salida.
- Pasos claros para reproducir el problema y lo que esperabas que ocurriera.

## 💡 Proponer una función o preset

Abre un issue usando la plantilla **Sugerencia o nueva función** explicando el caso de uso y cómo ayudaría a quienes editan voz o video.

## 🔧 Enviar un Pull Request

1. Haz un fork del repositorio y crea una rama descriptiva:
   ```bash
   git checkout -b feat/mi-mejora
   # o fix/mi-correccion
   ```
2. Mantén los cambios enfocados y claros.
3. Si tocas el motor de audio (`crates/pandavoice-dsp`), agrega o actualiza tests unitarios cuando aplique.
4. **No cambies la versión manualmente** en `package.json`, `Cargo.toml` o `tauri.conf.json` salvo que sea un PR de release (se sincroniza con `scripts/bump-version.mjs`).
5. Antes de abrir el PR, ejecuta las mismas verificaciones que corre el CI:
   ```bash
   npm run version:check
   npm run build
   cargo test --workspace
   ```
6. Abre tu Pull Request hacia `main` explicando qué cambiaste y cómo lo probaste.

¡Gracias por ayudar a que PandaVoice Studio suene cada vez mejor!
