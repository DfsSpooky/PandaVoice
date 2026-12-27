use std::path::{Path, PathBuf};

use pandavoice_dsp::{
    all_presets, build_waveform_peaks, decode_media, export_mp3, ffmpeg_available,
    is_video_extension, measure_stats, process_buffer, remux_video_with_audio, write_wav_16bit,
    write_wav_24bit, AudioStats, PresetInfo, ProcessingOptions,
};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, State};
use uuid::Uuid;

struct AppState {
    temp_dir: PathBuf,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Capabilities {
    ffmpeg_available: bool,
    platform: String,
    app_version: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct MediaInspection {
    session_id: String,
    path: String,
    file_name: String,
    is_video: bool,
    preview_wav_path: String,
    stats: AudioStats,
    waveform: Vec<f32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ProcessResponse {
    session_id: String,
    studio_wav_path: String,
    studio_preview_path: String,
    before_stats: AudioStats,
    after_stats: AudioStats,
    before_waveform: Vec<f32>,
    after_waveform: Vec<f32>,
    applied_gain_db: f32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ProgressEvent {
    session_id: String,
    stage: String,
    percent: u8,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ExportResult {
    output_path: String,
    format: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BatchItemResult {
    input_path: String,
    file_name: String,
    output_path: Option<String>,
    ok: bool,
    error: Option<String>,
    before_lufs: Option<f32>,
    after_lufs: Option<f32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct BatchProgressEvent {
    index: usize,
    total: usize,
    file_name: String,
    stage: String,
    percent: u8,
}

fn ensure_temp_dir(dir: &Path) -> Result<(), String> {
    std::fs::create_dir_all(dir).map_err(|e| format!("No se pudo crear directorio temporal: {e}"))
}

fn cleanup_stale_files(dir: &Path) {
    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            let _ = std::fs::remove_file(entry.path());
        }
    }
}

fn validate_inside_temp(temp_dir: &Path, target: &str) -> Result<PathBuf, String> {
    let base = temp_dir
        .canonicalize()
        .map_err(|e| format!("Directorio temporal inválido: {e}"))?;
    let path = PathBuf::from(target)
        .canonicalize()
        .map_err(|e| format!("Archivo temporal no encontrado: {e}"))?;
    if !path.starts_with(&base) {
        return Err("Acceso denegado fuera del directorio temporal de PandaVoice.".into());
    }
    Ok(path)
}

#[tauri::command]
fn get_presets() -> Vec<PresetInfo> {
    all_presets()
}

#[tauri::command]
fn check_capabilities() -> Capabilities {
    Capabilities {
        ffmpeg_available: ffmpeg_available(),
        platform: std::env::consts::OS.to_string(),
        app_version: env!("CARGO_PKG_VERSION").to_string(),
    }
}

#[tauri::command]
async fn inspect_media(path: String, state: State<'_, AppState>) -> Result<MediaInspection, String> {
    let temp_dir = state.temp_dir.clone();
    let session_id = Uuid::new_v4().to_string();
    let file_path = PathBuf::from(&path);
    let file_name = file_path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| path.clone());
    let is_video = is_video_extension(&file_path);

    let preview_wav = temp_dir.join(format!("{session_id}_orig.wav"));
    let preview_str = preview_wav.to_string_lossy().to_string();
    let path_clone = path.clone();
    let session_clone = session_id.clone();

    tauri::async_runtime::spawn_blocking(move || {
        ensure_temp_dir(&temp_dir)?;
        let buffer = decode_media(Path::new(&path_clone)).map_err(|e| e.to_string())?;
        let stats = measure_stats(&buffer.channels, buffer.sample_rate);
        let waveform = build_waveform_peaks(&buffer.channels, 280);
        write_wav_16bit(&preview_wav, &buffer).map_err(|e| e.to_string())?;

        Ok(MediaInspection {
            session_id: session_clone,
            path: path_clone,
            file_name,
            is_video,
            preview_wav_path: preview_str,
            stats,
            waveform,
        })
    })
    .await
    .map_err(|e| format!("Error interno al inspeccionar archivo: {e}"))?
}

#[tauri::command]
async fn process_studio(
    session_id: String,
    path: String,
    options: ProcessingOptions,
    state: State<'_, AppState>,
    app: AppHandle,
) -> Result<ProcessResponse, String> {
    let temp_dir = state.temp_dir.clone();
    let run_id = format!("{}_{}", session_id, Uuid::new_v4().simple());
    let studio_wav_path = temp_dir.join(format!("{run_id}_studio_24bit.wav"));
    let studio_preview_path = temp_dir.join(format!("{run_id}_studio_preview.wav"));
    let studio_wav_str = studio_wav_path.to_string_lossy().to_string();
    let studio_preview_str = studio_preview_path.to_string_lossy().to_string();
    let session_clone = session_id.clone();

    tauri::async_runtime::spawn_blocking(move || {
        ensure_temp_dir(&temp_dir)?;

        let _ = app.emit(
            "studio-progress",
            ProgressEvent {
                session_id: session_clone.clone(),
                stage: "Decodificando archivo".into(),
                percent: 2,
            },
        );

        let buffer = decode_media(Path::new(&path)).map_err(|e| e.to_string())?;
        let processed = process_buffer(&buffer, &options, |stage, percent| {
            let _ = app.emit(
                "studio-progress",
                ProgressEvent {
                    session_id: session_clone.clone(),
                    stage: stage.to_string(),
                    percent,
                },
            );
        })
        .map_err(|e| e.to_string())?;

        write_wav_24bit(&studio_wav_path, &processed.buffer).map_err(|e| e.to_string())?;
        write_wav_16bit(&studio_preview_path, &processed.buffer).map_err(|e| e.to_string())?;

        Ok(ProcessResponse {
            session_id: session_clone,
            studio_wav_path: studio_wav_str,
            studio_preview_path: studio_preview_str,
            before_stats: processed.before_stats,
            after_stats: processed.after_stats,
            before_waveform: processed.before_waveform,
            after_waveform: processed.after_waveform,
            applied_gain_db: processed.applied_gain_db,
        })
    })
    .await
    .map_err(|e| format!("Error interno al procesar: {e}"))?
}

#[tauri::command]
fn get_audio_bytes(path: String, state: State<'_, AppState>) -> Result<tauri::ipc::Response, String> {
    let safe_path = validate_inside_temp(&state.temp_dir, &path)?;
    let bytes = std::fs::read(&safe_path).map_err(|e| format!("No se pudo leer el audio: {e}"))?;
    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command]
async fn export_audio(
    studio_wav_path: String,
    original_path: String,
    destination_path: String,
    format: String,
    state: State<'_, AppState>,
) -> Result<ExportResult, String> {
    let safe_wav = validate_inside_temp(&state.temp_dir, &studio_wav_path)?;
    let orig = PathBuf::from(&original_path);
    let dest = PathBuf::from(&destination_path);
    let fmt = format.clone();

    tauri::async_runtime::spawn_blocking(move || {
        match fmt.as_str() {
            "wav24" => {
                std::fs::copy(&safe_wav, &dest)
                    .map_err(|e| format!("No se pudo guardar WAV 24-bit: {e}"))?;
            }
            "mp3" => {
                export_mp3(&safe_wav, &dest).map_err(|e| e.to_string())?;
            }
            "video_remux" => {
                remux_video_with_audio(&orig, &safe_wav, &dest).map_err(|e| e.to_string())?;
            }
            other => {
                return Err(format!("Formato de exportación no soportado: {other}"));
            }
        }
        Ok(ExportResult {
            output_path: dest.to_string_lossy().to_string(),
            format: fmt,
        })
    })
    .await
    .map_err(|e| format!("Error interno al exportar: {e}"))?
}

#[tauri::command]
async fn batch_process(
    paths: Vec<String>,
    output_dir: String,
    options: ProcessingOptions,
    format: String,
    state: State<'_, AppState>,
    app: AppHandle,
) -> Result<Vec<BatchItemResult>, String> {
    let temp_dir = state.temp_dir.clone();
    let out_dir = PathBuf::from(&output_dir);

    tauri::async_runtime::spawn_blocking(move || {
        ensure_temp_dir(&temp_dir)?;
        std::fs::create_dir_all(&out_dir)
            .map_err(|e| format!("No se pudo crear carpeta de salida: {e}"))?;

        let total = paths.len();
        let mut results = Vec::with_capacity(total);

        for (index, input_str) in paths.into_iter().enumerate() {
            let input_path = PathBuf::from(&input_str);
            let file_name = input_path
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| input_str.clone());
            let stem = input_path
                .file_stem()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| "audio".into());

            let _ = app.emit(
                "batch-progress",
                BatchProgressEvent {
                    index,
                    total,
                    file_name: file_name.clone(),
                    stage: "Decodificando".into(),
                    percent: 5,
                },
            );

            let res: Result<(String, f32, f32), String> = (|| {
                let buf = decode_media(&input_path).map_err(|e| e.to_string())?;
                let processed = process_buffer(&buf, &options, |stage, pct| {
                    let _ = app.emit(
                        "batch-progress",
                        BatchProgressEvent {
                            index,
                            total,
                            file_name: file_name.clone(),
                            stage: stage.to_string(),
                            percent: pct,
                        },
                    );
                })
                .map_err(|e| e.to_string())?;

                let use_remux = format == "video_remux" && is_video_extension(&input_path);
                let out_path = if use_remux {
                    let ext = input_path
                        .extension()
                        .and_then(|e| e.to_str())
                        .unwrap_or("mp4");
                    let p = out_dir.join(format!("{stem}_studio.{ext}"));
                    let tmp_wav = temp_dir.join(format!("batch_{}.wav", Uuid::new_v4().simple()));
                    write_wav_24bit(&tmp_wav, &processed.buffer).map_err(|e| e.to_string())?;
                    let r = remux_video_with_audio(&input_path, &tmp_wav, &p);
                    let _ = std::fs::remove_file(&tmp_wav);
                    r.map_err(|e| e.to_string())?;
                    p
                } else if format == "mp3" {
                    let p = out_dir.join(format!("{stem}_studio.mp3"));
                    let tmp_wav = temp_dir.join(format!("batch_{}.wav", Uuid::new_v4().simple()));
                    write_wav_24bit(&tmp_wav, &processed.buffer).map_err(|e| e.to_string())?;
                    let r = export_mp3(&tmp_wav, &p);
                    let _ = std::fs::remove_file(&tmp_wav);
                    r.map_err(|e| e.to_string())?;
                    p
                } else {
                    let p = out_dir.join(format!("{stem}_studio.wav"));
                    write_wav_24bit(&p, &processed.buffer).map_err(|e| e.to_string())?;
                    p
                };

                Ok((
                    out_path.to_string_lossy().to_string(),
                    processed.before_stats.integrated_lufs,
                    processed.after_stats.integrated_lufs,
                ))
            })();

            match res {
                Ok((output_path, before_lufs, after_lufs)) => {
                    results.push(BatchItemResult {
                        input_path: input_str,
                        file_name,
                        output_path: Some(output_path),
                        ok: true,
                        error: None,
                        before_lufs: Some(before_lufs),
                        after_lufs: Some(after_lufs),
                    });
                }
                Err(err) => {
                    results.push(BatchItemResult {
                        input_path: input_str,
                        file_name,
                        output_path: None,
                        ok: false,
                        error: Some(err),
                        before_lufs: None,
                        after_lufs: None,
                    });
                }
            }
        }

        Ok(results)
    })
    .await
    .map_err(|e| format!("Error interno en procesamiento por lotes: {e}"))?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let temp_dir = std::env::temp_dir().join("pandavoice-studio");
    let _ = std::fs::create_dir_all(&temp_dir);
    cleanup_stale_files(&temp_dir);

    let state = AppState { temp_dir };

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            get_presets,
            check_capabilities,
            inspect_media,
            process_studio,
            get_audio_bytes,
            export_audio,
            batch_process
        ])
        .run(tauri::generate_context!())
        .expect("error al iniciar PandaVoice Studio");
}
