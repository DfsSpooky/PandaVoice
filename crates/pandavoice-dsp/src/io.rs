use std::fs::File;
use std::path::{Path, PathBuf};
use std::process::Command;

use hound::{SampleFormat, WavReader, WavSpec, WavWriter};
use symphonia::core::audio::{AudioBufferRef, Signal};
use symphonia::core::codecs::DecoderOptions;
use symphonia::core::errors::Error as SymphoniaError;
use symphonia::core::formats::FormatOptions;
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use symphonia::core::probe::Hint;

use crate::DspError;

#[derive(Debug, Clone)]
pub struct AudioBuffer {
    pub channels: Vec<Vec<f32>>,
    pub sample_rate: u32,
}

impl AudioBuffer {
    pub fn len(&self) -> usize {
        self.channels.first().map(|c| c.len()).unwrap_or(0)
    }

    pub fn is_empty(&self) -> bool {
        self.len() == 0
    }

    pub fn num_channels(&self) -> usize {
        self.channels.len()
    }

    pub fn duration_secs(&self) -> f32 {
        if self.sample_rate == 0 {
            0.0
        } else {
            self.len() as f32 / self.sample_rate as f32
        }
    }
}

pub fn is_video_extension(path: &Path) -> bool {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    matches!(ext.as_str(), "mp4" | "mov" | "mkv" | "webm" | "m4v" | "avi")
}

fn resolve_ffmpeg_in_dir(exe_dir: &Path) -> Option<PathBuf> {
    let bin_name = if cfg!(windows) {
        "ffmpeg.exe"
    } else {
        "ffmpeg"
    };
    let beside_exe = exe_dir.join(bin_name);
    if beside_exe.is_file() {
        return Some(beside_exe);
    }

    #[cfg(target_os = "macos")]
    {
        let in_resources = exe_dir.join("../Resources").join(bin_name);
        if in_resources.is_file() {
            return Some(in_resources);
        }
    }

    None
}

/// Resolves the FFmpeg executable path, prioritizing a bundled sidecar placed
/// next to the application binary (Tauri `externalBin`), then common macOS
/// package-manager locations, and finally `ffmpeg` on `PATH`.
pub fn ffmpeg_binary_path() -> PathBuf {
    if let Some(custom) = std::env::var_os("PANDAVOICE_FFMPEG") {
        let p = PathBuf::from(custom);
        if p.is_file() {
            return p;
        }
    }

    if let Ok(exe) = std::env::current_exe() {
        if let Some(exe_dir) = exe.parent() {
            if let Some(found) = resolve_ffmpeg_in_dir(exe_dir) {
                return found;
            }
        }
    }

    #[cfg(target_os = "macos")]
    {
        for candidate in [
            "/opt/homebrew/bin/ffmpeg",
            "/usr/local/bin/ffmpeg",
            "/opt/local/bin/ffmpeg",
        ] {
            let p = PathBuf::from(candidate);
            if p.is_file() {
                return p;
            }
        }
    }

    PathBuf::from("ffmpeg")
}

fn ffmpeg_command() -> Command {
    #[allow(unused_mut)]
    let mut cmd = Command::new(ffmpeg_binary_path());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

pub fn ffmpeg_available() -> bool {
    ffmpeg_command()
        .arg("-version")
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

/// Decodes any supported audio or video file into planar f32 channels.
/// Uses pure-Rust `symphonia` first, falling back to `ffmpeg` for video containers
/// or exotic codecs.
pub fn decode_media(path: &Path) -> Result<AudioBuffer, DspError> {
    if !path.exists() {
        return Err(DspError::Io(std::io::Error::new(
            std::io::ErrorKind::NotFound,
            format!("No existe el archivo: {}", path.display()),
        )));
    }

    if is_video_extension(path) {
        return decode_via_ffmpeg(path);
    }

    match decode_via_symphonia(path) {
        Ok(buf) if !buf.is_empty() => Ok(buf),
        Ok(_) => Err(DspError::Decode("El archivo no contiene muestras de audio.".into())),
        Err(sym_err) => {
            if ffmpeg_available() {
                decode_via_ffmpeg(path)
            } else {
                Err(sym_err)
            }
        }
    }
}

fn decode_via_symphonia(path: &Path) -> Result<AudioBuffer, DspError> {
    let file = File::open(path)?;
    let mss = MediaSourceStream::new(Box::new(file), Default::default());

    let mut hint = Hint::new();
    if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
        hint.with_extension(ext);
    }

    let probed = symphonia::default::get_probe()
        .format(&hint, mss, &FormatOptions::default(), &MetadataOptions::default())
        .map_err(|e| DspError::Decode(format!("No se pudo leer el formato de audio: {e}")))?;

    let mut format = probed.format;
    let track = format
        .default_track()
        .or_else(|| {
            format
                .tracks()
                .iter()
                .find(|t| t.codec_params.codec != symphonia::core::codecs::CODEC_TYPE_NULL)
        })
        .ok_or_else(|| DspError::Decode("No se encontró ninguna pista de audio.".into()))?;

    let track_id = track.id;
    let sample_rate = track
        .codec_params
        .sample_rate
        .ok_or_else(|| DspError::Decode("Frecuencia de muestreo desconocida.".into()))?;

    let mut decoder = symphonia::default::get_codecs()
        .make(&track.codec_params, &DecoderOptions::default())
        .map_err(|e| DspError::Decode(format!("Códec no soportado: {e}")))?;

    let mut channels: Vec<Vec<f32>> = Vec::new();
    let mut detected_sr = sample_rate;

    loop {
        let packet = match format.next_packet() {
            Ok(p) => p,
            Err(SymphoniaError::IoError(err)) if err.kind() == std::io::ErrorKind::UnexpectedEof => {
                break;
            }
            Err(SymphoniaError::ResetRequired) => break,
            Err(e) => {
                return Err(DspError::Decode(format!("Error leyendo paquete: {e}")));
            }
        };

        if packet.track_id() != track_id {
            continue;
        }

        let decoded = match decoder.decode(&packet) {
            Ok(d) => d,
            Err(SymphoniaError::DecodeError(_)) => continue,
            Err(SymphoniaError::IoError(_)) => break,
            Err(e) => {
                return Err(DspError::Decode(format!("Error decodificando audio: {e}")));
            }
        };

        append_audio_buffer_ref(&mut channels, &mut detected_sr, decoded);
    }

    // Downmix >2 channels to stereo cleanly for studio voice processing.
    if channels.len() > 2 {
        channels.truncate(2);
    }

    Ok(AudioBuffer {
        channels,
        sample_rate: detected_sr,
    })
}

fn append_audio_buffer_ref(
    channels: &mut Vec<Vec<f32>>,
    detected_sr: &mut u32,
    decoded: AudioBufferRef<'_>,
) {
    let spec = *decoded.spec();
    *detected_sr = spec.rate;
    let n_ch = spec.channels.count().max(1);
    if channels.is_empty() {
        channels.resize_with(n_ch, Vec::new);
    }

    macro_rules! push_samples {
        ($buf:expr, $conv:expr) => {{
            let frames = $buf.frames();
            for c in 0..channels.len().min($buf.spec().channels.count()) {
                let src = $buf.chan(c);
                let dst = &mut channels[c];
                dst.reserve(frames);
                for &s in src {
                    dst.push(($conv)(s));
                }
            }
        }};
    }

    match decoded {
        AudioBufferRef::F32(b) => push_samples!(b, |s: f32| s),
        AudioBufferRef::F64(b) => push_samples!(b, |s: f64| s as f32),
        AudioBufferRef::S32(b) => push_samples!(b, |s: i32| s as f32 / 2_147_483_648.0),
        AudioBufferRef::S24(b) => push_samples!(b, |s: symphonia::core::sample::i24| {
            s.inner() as f32 / 8_388_608.0
        }),
        AudioBufferRef::S16(b) => push_samples!(b, |s: i16| s as f32 / 32_768.0),
        AudioBufferRef::S8(b) => push_samples!(b, |s: i8| s as f32 / 128.0),
        AudioBufferRef::U32(b) => {
            push_samples!(b, |s: u32| (s as f64 / 2_147_483_648.0 - 1.0) as f32)
        }
        AudioBufferRef::U24(b) => push_samples!(b, |s: symphonia::core::sample::u24| {
            s.inner() as f32 / 8_388_608.0 - 1.0
        }),
        AudioBufferRef::U16(b) => push_samples!(b, |s: u16| s as f32 / 32_768.0 - 1.0),
        AudioBufferRef::U8(b) => push_samples!(b, |s: u8| s as f32 / 128.0 - 1.0),
    }
}

fn decode_via_ffmpeg(path: &Path) -> Result<AudioBuffer, DspError> {
    if !ffmpeg_available() {
        return Err(DspError::FfmpegMissing);
    }

    let tmp_path = unique_temp_wav("decode");
    let status = ffmpeg_command()
        .args(["-y", "-loglevel", "error", "-i"])
        .arg(path)
        .args(["-vn", "-acodec", "pcm_f32le", "-ar", "48000", "-f", "wav"])
        .arg(&tmp_path)
        .output()?;

    if !status.status.success() {
        let _ = std::fs::remove_file(&tmp_path);
        let stderr = String::from_utf8_lossy(&status.stderr);
        return Err(DspError::Decode(format!("FFmpeg falló al extraer el audio: {stderr}")));
    }

    let result = read_wav_file(&tmp_path);
    let _ = std::fs::remove_file(&tmp_path);
    result
}

fn read_wav_file(path: &Path) -> Result<AudioBuffer, DspError> {
    let mut reader =
        WavReader::open(path).map_err(|e| DspError::Decode(format!("Error leyendo WAV: {e}")))?;
    let spec = reader.spec();
    let n_ch = spec.channels.max(1) as usize;
    let mut channels = vec![Vec::new(); n_ch];

    match spec.sample_format {
        SampleFormat::Float => {
            for (i, sample) in reader.samples::<f32>().enumerate() {
                let s = sample.map_err(|e| DspError::Decode(e.to_string()))?;
                channels[i % n_ch].push(s);
            }
        }
        SampleFormat::Int => {
            let scale = (1u64 << (spec.bits_per_sample.saturating_sub(1))) as f32;
            for (i, sample) in reader.samples::<i32>().enumerate() {
                let s = sample.map_err(|e| DspError::Decode(e.to_string()))?;
                channels[i % n_ch].push(s as f32 / scale);
            }
        }
    }

    if channels.len() > 2 {
        channels.truncate(2);
    }

    Ok(AudioBuffer {
        channels,
        sample_rate: spec.sample_rate,
    })
}

pub fn write_wav_24bit(path: &Path, buffer: &AudioBuffer) -> Result<(), DspError> {
    if buffer.channels.is_empty() {
        return Err(DspError::Decode("Buffer vacío al guardar WAV.".into()));
    }
    let spec = WavSpec {
        channels: buffer.channels.len() as u16,
        sample_rate: buffer.sample_rate,
        bits_per_sample: 24,
        sample_format: SampleFormat::Int,
    };
    let mut writer =
        WavWriter::create(path, spec).map_err(|e| DspError::Encode(format!("WAV 24-bit: {e}")))?;
    let max_val = 8_388_607.0f32;
    let len = buffer.len();
    for i in 0..len {
        for ch in &buffer.channels {
            let s = ch.get(i).copied().unwrap_or(0.0).clamp(-1.0, 1.0);
            let q = (s * max_val).round() as i32;
            writer
                .write_sample(q)
                .map_err(|e| DspError::Encode(e.to_string()))?;
        }
    }
    writer.finalize().map_err(|e| DspError::Encode(e.to_string()))?;
    Ok(())
}

pub fn write_wav_16bit(path: &Path, buffer: &AudioBuffer) -> Result<(), DspError> {
    if buffer.channels.is_empty() {
        return Err(DspError::Decode("Buffer vacío al guardar WAV.".into()));
    }
    let spec = WavSpec {
        channels: buffer.channels.len() as u16,
        sample_rate: buffer.sample_rate,
        bits_per_sample: 16,
        sample_format: SampleFormat::Int,
    };
    let mut writer =
        WavWriter::create(path, spec).map_err(|e| DspError::Encode(format!("WAV 16-bit: {e}")))?;
    let max_val = 32_767.0f32;
    let len = buffer.len();
    for i in 0..len {
        for ch in &buffer.channels {
            let s = ch.get(i).copied().unwrap_or(0.0).clamp(-1.0, 1.0);
            let q = (s * max_val).round() as i16;
            writer
                .write_sample(q)
                .map_err(|e| DspError::Encode(e.to_string()))?;
        }
    }
    writer.finalize().map_err(|e| DspError::Encode(e.to_string()))?;
    Ok(())
}

pub fn write_wav_16bit_44k(path: &Path, buffer: &AudioBuffer) -> Result<(), DspError> {
    let target_sr = 44_100u32;
    if buffer.sample_rate == target_sr {
        return write_wav_16bit(path, buffer);
    }
    let resampled = crate::resample::resample_channels(&buffer.channels, buffer.sample_rate, target_sr);
    let buf44 = AudioBuffer {
        channels: resampled,
        sample_rate: target_sr,
    };
    write_wav_16bit(path, &buf44)
}

pub fn export_mp3(wav_path: &Path, out_path: &Path) -> Result<(), DspError> {
    if !ffmpeg_available() {
        return Err(DspError::FfmpegMissing);
    }
    let output = ffmpeg_command()
        .args(["-y", "-loglevel", "error", "-i"])
        .arg(wav_path)
        .args(["-codec:a", "libmp3lame", "-b:a", "320k"])
        .arg(out_path)
        .output()?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(DspError::Encode(format!("Error exportando MP3: {stderr}")));
    }
    Ok(())
}

pub fn export_flac(wav_path: &Path, out_path: &Path) -> Result<(), DspError> {
    if !ffmpeg_available() {
        return Err(DspError::FfmpegMissing);
    }
    let output = ffmpeg_command()
        .args(["-y", "-loglevel", "error", "-i"])
        .arg(wav_path)
        .args(["-c:a", "flac", "-compression_level", "5"])
        .arg(out_path)
        .output()?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(DspError::Encode(format!("Error exportando FLAC: {stderr}")));
    }
    Ok(())
}

pub fn export_m4a(wav_path: &Path, out_path: &Path) -> Result<(), DspError> {
    if !ffmpeg_available() {
        return Err(DspError::FfmpegMissing);
    }
    let output = ffmpeg_command()
        .args(["-y", "-loglevel", "error", "-i"])
        .arg(wav_path)
        .args(["-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart"])
        .arg(out_path)
        .output()?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(DspError::Encode(format!("Error exportando M4A/AAC: {stderr}")));
    }
    Ok(())
}

pub fn remux_video_with_audio(
    original_video: &Path,
    enhanced_wav: &Path,
    out_path: &Path,
) -> Result<(), DspError> {
    if !ffmpeg_available() {
        return Err(DspError::FfmpegMissing);
    }
    let output = ffmpeg_command()
        .args(["-y", "-loglevel", "error", "-i"])
        .arg(original_video)
        .args(["-i"])
        .arg(enhanced_wav)
        .args([
            "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k",
            "-shortest", "-movflags", "+faststart",
        ])
        .arg(out_path)
        .output()?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(DspError::Encode(format!(
            "Error exportando video con audio mejorado: {stderr}"
        )));
    }
    Ok(())
}

fn unique_temp_wav(prefix: &str) -> PathBuf {
    let ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    std::env::temp_dir().join(format!("pandavoice_{prefix}_{}_{ts}.wav", std::process::id()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_temp_dir(label: &str) -> PathBuf {
        let ts = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let dir = std::env::temp_dir().join(format!(
            "pandavoice_io_test_{label}_{}_{ts}",
            std::process::id()
        ));
        std::fs::create_dir_all(&dir).expect("create temp test dir");
        dir
    }

    #[test]
    fn resolve_ffmpeg_in_dir_finds_bundled_binary() {
        let dir = make_temp_dir("found");
        let bin_name = if cfg!(windows) {
            "ffmpeg.exe"
        } else {
            "ffmpeg"
        };
        let fake_bin = dir.join(bin_name);
        std::fs::write(&fake_bin, b"fake").expect("write fake ffmpeg");

        assert_eq!(resolve_ffmpeg_in_dir(&dir), Some(fake_bin));

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn resolve_ffmpeg_in_dir_returns_none_when_missing() {
        let dir = make_temp_dir("missing");
        assert_eq!(resolve_ffmpeg_in_dir(&dir), None);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
