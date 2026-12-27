use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use pandavoice_dsp::{
    all_presets, build_waveform_peaks, decode_media, diagnose_audio, export_flac, export_m4a,
    export_mp3, ffmpeg_available, is_video_extension, measure_stats, process_buffer,
    remux_video_with_audio, write_wav_16bit, write_wav_16bit_44k, write_wav_24bit, AudioBuffer,
    AudioDiagnosis, AudioStats, PresetInfo, ProcessingOptions,
};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};
use uuid::Uuid;

const ACCEPTED_EXTS: &[&str] = &[
    "wav", "mp3", "m4a", "flac", "ogg", "aac", "aiff", "opus", "mp4", "mov", "mkv", "webm", "m4v",
    "avi",
];

fn is_accepted_media(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|s| {
            let low = s.to_ascii_lowercase();
            ACCEPTED_EXTS.contains(&low.as_str())
        })
        .unwrap_or(false)
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
struct WatchFolderStatus {
    active: bool,
    input_dir: Option<String>,
    output_dir: Option<String>,
    format: String,
    processed_count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct WatchFolderEvent {
    file_name: String,
    output_path: Option<String>,
    ok: bool,
    error: Option<String>,
    after_lufs: Option<f32>,
    timestamp: u64,
}

struct AppState {
    temp_dir: PathBuf,
    pending_open_files: Mutex<Vec<String>>,
    watch_stop: Mutex<Option<Arc<AtomicBool>>>,
    watch_status: Arc<Mutex<WatchFolderStatus>>,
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
    diagnosis: AudioDiagnosis,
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
    before_diagnosis: AudioDiagnosis,
    after_diagnosis: AudioDiagnosis,
    before_waveform: Vec<f32>,
    after_waveform: Vec<f32>,
    applied_gain_db: f32,
    is_preview_segment: bool,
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

fn silent_command(program: &str) -> Command {
    #[allow(unused_mut)]
    let mut cmd = Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

fn export_processed_to_dir(
    input_path: &Path,
    out_dir: &Path,
    temp_dir: &Path,
    buffer: &AudioBuffer,
    format: &str,
) -> Result<PathBuf, String> {
    let stem = input_path
        .file_stem()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "audio".into());

    let use_remux = format == "video_remux" && is_video_extension(input_path);
    if use_remux {
        let ext = input_path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("mp4");
        let p = out_dir.join(format!("{stem}_studio.{ext}"));
        let tmp_wav = temp_dir.join(format!("batch_{}.wav", Uuid::new_v4().simple()));
        write_wav_24bit(&tmp_wav, buffer).map_err(|e| e.to_string())?;
        let r = remux_video_with_audio(input_path, &tmp_wav, &p);
        let _ = std::fs::remove_file(&tmp_wav);
        r.map_err(|e| e.to_string())?;
        Ok(p)
    } else if format == "mp3" {
        let p = out_dir.join(format!("{stem}_studio.mp3"));
        let tmp_wav = temp_dir.join(format!("batch_{}.wav", Uuid::new_v4().simple()));
        write_wav_24bit(&tmp_wav, buffer).map_err(|e| e.to_string())?;
        let r = export_mp3(&tmp_wav, &p);
        let _ = std::fs::remove_file(&tmp_wav);
        r.map_err(|e| e.to_string())?;
        Ok(p)
    } else if format == "flac" {
        let p = out_dir.join(format!("{stem}_studio.flac"));
        let tmp_wav = temp_dir.join(format!("batch_{}.wav", Uuid::new_v4().simple()));
        write_wav_24bit(&tmp_wav, buffer).map_err(|e| e.to_string())?;
        let r = export_flac(&tmp_wav, &p);
        let _ = std::fs::remove_file(&tmp_wav);
        r.map_err(|e| e.to_string())?;
        Ok(p)
    } else if format == "m4a" {
        let p = out_dir.join(format!("{stem}_studio.m4a"));
        let tmp_wav = temp_dir.join(format!("batch_{}.wav", Uuid::new_v4().simple()));
        write_wav_24bit(&tmp_wav, buffer).map_err(|e| e.to_string())?;
        let r = export_m4a(&tmp_wav, &p);
        let _ = std::fs::remove_file(&tmp_wav);
        r.map_err(|e| e.to_string())?;
        Ok(p)
    } else if format == "wav16_44k" {
        let p = out_dir.join(format!("{stem}_studio_44k.wav"));
        write_wav_16bit_44k(&p, buffer).map_err(|e| e.to_string())?;
        Ok(p)
    } else {
        let p = out_dir.join(format!("{stem}_studio.wav"));
        write_wav_24bit(&p, buffer).map_err(|e| e.to_string())?;
        Ok(p)
    }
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
        let diagnosis = diagnose_audio(&buffer.channels, buffer.sample_rate, &stats);
        let waveform = build_waveform_peaks(&buffer.channels, 280);
        write_wav_16bit(&preview_wav, &buffer).map_err(|e| e.to_string())?;

        Ok(MediaInspection {
            session_id: session_clone,
            path: path_clone,
            file_name,
            is_video,
            preview_wav_path: preview_str,
            stats,
            diagnosis,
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
            before_diagnosis: processed.before_diagnosis,
            after_diagnosis: processed.after_diagnosis,
            before_waveform: processed.before_waveform,
            after_waveform: processed.after_waveform,
            applied_gain_db: processed.applied_gain_db,
            is_preview_segment: processed.is_preview_segment,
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
            "wav16_44k" => {
                let buf = decode_media(&safe_wav).map_err(|e| e.to_string())?;
                write_wav_16bit_44k(&dest, &buf).map_err(|e| e.to_string())?;
            }
            "mp3" => {
                export_mp3(&safe_wav, &dest).map_err(|e| e.to_string())?;
            }
            "flac" => {
                export_flac(&safe_wav, &dest).map_err(|e| e.to_string())?;
            }
            "m4a" => {
                export_m4a(&safe_wav, &dest).map_err(|e| e.to_string())?;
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
fn reveal_in_folder(path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if !p.exists() {
        return Err("La ruta no existe.".into());
    }

    #[cfg(target_os = "macos")]
    {
        if p.is_dir() {
            silent_command("open").arg(&p).spawn()
        } else {
            silent_command("open").arg("-R").arg(&p).spawn()
        }
        .map_err(|e| format!("No se pudo abrir Finder: {e}"))?;
    }

    #[cfg(windows)]
    {
        if p.is_dir() {
            silent_command("explorer").arg(&p).spawn()
        } else {
            silent_command("explorer")
                .arg(format!("/select,{}", p.display()))
                .spawn()
        }
        .map_err(|e| format!("No se pudo abrir el Explorador: {e}"))?;
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let target = if p.is_dir() {
            p.as_path()
        } else {
            p.parent().unwrap_or(p.as_path())
        };
        silent_command("xdg-open")
            .arg(target)
            .spawn()
            .map_err(|e| format!("No se pudo abrir la carpeta: {e}"))?;
    }

    Ok(())
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    if !url.starts_with("https://github.com/DfsSpooky/PandaVoice") {
        return Err("URL externa no permitida.".into());
    }

    #[cfg(target_os = "macos")]
    {
        silent_command("open")
            .arg(&url)
            .spawn()
            .map_err(|e| format!("No se pudo abrir el navegador: {e}"))?;
    }

    #[cfg(windows)]
    {
        silent_command("cmd")
            .args(["/C", "start", "", &url])
            .spawn()
            .map_err(|e| format!("No se pudo abrir el navegador: {e}"))?;
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        silent_command("xdg-open")
            .arg(&url)
            .spawn()
            .map_err(|e| format!("No se pudo abrir el navegador: {e}"))?;
    }

    Ok(())
}

#[tauri::command]
fn save_recorded_wav(wav_bytes: Vec<u8>, state: State<'_, AppState>) -> Result<String, String> {
    if wav_bytes.len() < 44 || &wav_bytes[0..4] != b"RIFF" || &wav_bytes[8..12] != b"WAVE" {
        return Err("Los datos grabados no contienen un archivo WAV válido.".into());
    }
    ensure_temp_dir(&state.temp_dir)?;
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let path = state.temp_dir.join(format!("grabacion_{ts}.wav"));
    std::fs::write(&path, wav_bytes).map_err(|e| format!("No se pudo guardar la grabación: {e}"))?;
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
fn read_preset_json(path: String) -> Result<String, String> {
    let p = PathBuf::from(&path);
    if p.extension().and_then(|e| e.to_str()).map(|s| s.to_ascii_lowercase()).as_deref()
        != Some("json")
    {
        return Err("Solo se permiten archivos de preset .json.".into());
    }
    std::fs::read_to_string(&p).map_err(|e| format!("No se pudo leer el preset: {e}"))
}

#[tauri::command]
fn write_preset_json(path: String, content: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if p.extension().and_then(|e| e.to_str()).map(|s| s.to_ascii_lowercase()).as_deref()
        != Some("json")
    {
        return Err("Solo se permiten archivos de preset .json.".into());
    }
    std::fs::write(&p, content).map_err(|e| format!("No se pudo guardar el preset: {e}"))
}

#[tauri::command]
fn take_pending_open_files(state: State<'_, AppState>) -> Vec<String> {
    let mut guard = state.pending_open_files.lock().unwrap_or_else(|e| e.into_inner());
    std::mem::take(&mut *guard)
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

        let mut clean_opts = options;
        clean_opts.preview_start_secs = None;
        clean_opts.preview_end_secs = None;

        let total = paths.len();
        let mut results = Vec::with_capacity(total);

        for (index, input_str) in paths.into_iter().enumerate() {
            let input_path = PathBuf::from(&input_str);
            let file_name = input_path
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| input_str.clone());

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
                let processed = process_buffer(&buf, &clean_opts, |stage, pct| {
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

                let out_path = export_processed_to_dir(
                    &input_path,
                    &out_dir,
                    &temp_dir,
                    &processed.buffer,
                    &format,
                )?;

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

#[tauri::command]
fn start_watch_folder(
    input_dir: String,
    output_dir: String,
    options: ProcessingOptions,
    format: String,
    state: State<'_, AppState>,
    app: AppHandle,
) -> Result<WatchFolderStatus, String> {
    let in_path = PathBuf::from(&input_dir);
    let out_path = PathBuf::from(&output_dir);
    if !in_path.is_dir() {
        return Err("La carpeta vigilada de entrada no existe.".into());
    }
    std::fs::create_dir_all(&out_path)
        .map_err(|e| format!("No se pudo crear la carpeta de salida: {e}"))?;

    // Stop any previous watcher cleanly.
    if let Some(prev_stop) = state.watch_stop.lock().unwrap_or_else(|e| e.into_inner()).take() {
        prev_stop.store(true, Ordering::SeqCst);
    }

    let stop_flag = Arc::new(AtomicBool::new(false));
    *state.watch_stop.lock().unwrap_or_else(|e| e.into_inner()) = Some(stop_flag.clone());

    let new_status = WatchFolderStatus {
        active: true,
        input_dir: Some(input_dir.clone()),
        output_dir: Some(output_dir.clone()),
        format: format.clone(),
        processed_count: 0,
    };
    *state.watch_status.lock().unwrap_or_else(|e| e.into_inner()) = new_status.clone();

    let status_arc = state.watch_status.clone();
    let temp_dir = state.temp_dir.clone();
    let mut clean_opts = options;
    clean_opts.preview_start_secs = None;
    clean_opts.preview_end_secs = None;

    std::thread::spawn(move || {
        // Seed existing files so only newly added files are processed.
        let mut seen: HashMap<PathBuf, u64> = HashMap::new();
        let mut stable_counts: HashMap<PathBuf, (u64, u8)> = HashMap::new();
        if let Ok(entries) = std::fs::read_dir(&in_path) {
            for entry in entries.flatten() {
                let p = entry.path();
                if p.is_file() && is_accepted_media(&p) {
                    if let Ok(meta) = p.metadata() {
                        seen.insert(p, meta.len());
                    }
                }
            }
        }

        while !stop_flag.load(Ordering::SeqCst) {
            std::thread::sleep(Duration::from_secs(2));
            if stop_flag.load(Ordering::SeqCst) {
                break;
            }

            let Ok(entries) = std::fs::read_dir(&in_path) else {
                continue;
            };

            for entry in entries.flatten() {
                let p = entry.path();
                if !p.is_file() || !is_accepted_media(&p) {
                    continue;
                }
                // Avoid re-ingesting our own "_studio" outputs if input_dir == output_dir.
                if let Some(stem) = p.file_stem().and_then(|s| s.to_str()) {
                    if stem.ends_with("_studio") || stem.ends_with("_studio_44k") {
                        continue;
                    }
                }
                if seen.contains_key(&p) {
                    continue;
                }

                let Ok(meta) = p.metadata() else { continue };
                let size = meta.len();
                if size == 0 {
                    continue;
                }

                let entry_state = stable_counts.entry(p.clone()).or_insert((size, 0));
                if entry_state.0 == size {
                    entry_state.1 += 1;
                } else {
                    *entry_state = (size, 0);
                }
                if entry_state.1 < 1 {
                    continue;
                }

                seen.insert(p.clone(), size);
                stable_counts.remove(&p);

                let file_name = p
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_default();
                let ts = SystemTime::now()
                    .duration_since(UNIX_EPOCH)
                    .map(|d| d.as_secs())
                    .unwrap_or(0);

                let res = (|| -> Result<(String, f32), String> {
                    ensure_temp_dir(&temp_dir)?;
                    let buf = decode_media(&p).map_err(|e| e.to_string())?;
                    let processed = process_buffer(&buf, &clean_opts, |_, _| {})
                        .map_err(|e| e.to_string())?;
                    let out = export_processed_to_dir(
                        &p,
                        &out_path,
                        &temp_dir,
                        &processed.buffer,
                        &format,
                    )?;
                    Ok((
                        out.to_string_lossy().to_string(),
                        processed.after_stats.integrated_lufs,
                    ))
                })();

                let event = match res {
                    Ok((out_file, after_lufs)) => {
                        {
                            let mut st = status_arc.lock().unwrap_or_else(|e| e.into_inner());
                            st.processed_count += 1;
                        }
                        WatchFolderEvent {
                            file_name,
                            output_path: Some(out_file),
                            ok: true,
                            error: None,
                            after_lufs: Some(after_lufs),
                            timestamp: ts,
                        }
                    }
                    Err(err) => WatchFolderEvent {
                        file_name,
                        output_path: None,
                        ok: false,
                        error: Some(err),
                        after_lufs: None,
                        timestamp: ts,
                    },
                };

                let _ = app.emit("watch-folder-event", event);
            }
        }

        let mut st = status_arc.lock().unwrap_or_else(|e| e.into_inner());
        st.active = false;
    });

    Ok(new_status)
}

#[tauri::command]
fn stop_watch_folder(state: State<'_, AppState>) -> WatchFolderStatus {
    if let Some(flag) = state.watch_stop.lock().unwrap_or_else(|e| e.into_inner()).take() {
        flag.store(true, Ordering::SeqCst);
    }
    let mut st = state.watch_status.lock().unwrap_or_else(|e| e.into_inner());
    st.active = false;
    st.clone()
}

#[tauri::command]
fn get_watch_folder_status(state: State<'_, AppState>) -> WatchFolderStatus {
    state.watch_status.lock().unwrap_or_else(|e| e.into_inner()).clone()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let temp_dir = std::env::temp_dir().join("pandavoice-studio");
    let _ = std::fs::create_dir_all(&temp_dir);
    cleanup_stale_files(&temp_dir);

    let initial_files: Vec<String> = std::env::args()
        .skip(1)
        .filter_map(|arg| {
            let p = PathBuf::from(&arg);
            if p.is_file() && is_accepted_media(&p) {
                Some(arg)
            } else {
                None
            }
        })
        .collect();

    let state = AppState {
        temp_dir,
        pending_open_files: Mutex::new(initial_files),
        watch_stop: Mutex::new(None),
        watch_status: Arc::new(Mutex::new(WatchFolderStatus::default())),
    };

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            get_presets,
            check_capabilities,
            inspect_media,
            process_studio,
            get_audio_bytes,
            export_audio,
            reveal_in_folder,
            open_external_url,
            save_recorded_wav,
            read_preset_json,
            write_preset_json,
            take_pending_open_files,
            batch_process,
            start_watch_folder,
            stop_watch_folder,
            get_watch_folder_status
        ])
        .build(tauri::generate_context!())
        .expect("error al iniciar PandaVoice Studio");

    app.run(|_app_handle, _event| {
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Opened { urls } = _event {
            let paths: Vec<String> = urls
                .into_iter()
                .filter_map(|u| u.to_file_path().ok())
                .filter(|p| p.is_file() && is_accepted_media(p))
                .map(|p| p.to_string_lossy().to_string())
                .collect();
            if !paths.is_empty() {
                if let Some(st) = _app_handle.try_state::<AppState>() {
                    let mut guard = st
                        .pending_open_files
                        .lock()
                        .unwrap_or_else(|e| e.into_inner());
                    guard.extend(paths.clone());
                }
                let _ = _app_handle.emit("open-external-files", paths);
            }
        }
    });
}
