use std::path::PathBuf;

use pandavoice_dsp::{decode_media, process_buffer, write_wav_24bit, ProcessingOptions, StudioPreset};

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.len() < 3 {
        eprintln!(
            "Uso: pandavoice-cli <entrada> <salida.wav> [--preset podcast-warm|youtube-crisp|broadcast-radio|natural-clean] [--trim] [--mono]"
        );
        std::process::exit(1);
    }

    let input = PathBuf::from(&args[1]);
    let output = PathBuf::from(&args[2]);

    let mut preset = StudioPreset::PodcastWarm;
    let mut trim = false;
    let mut force_mono = false;
    let mut i = 3;
    while i < args.len() {
        match args[i].as_str() {
            "--preset" if i + 1 < args.len() => {
                preset = match args[i + 1].as_str() {
                    "podcast-warm" => StudioPreset::PodcastWarm,
                    "youtube-crisp" => StudioPreset::YoutubeCrisp,
                    "broadcast-radio" => StudioPreset::BroadcastRadio,
                    "natural-clean" => StudioPreset::NaturalClean,
                    other => {
                        eprintln!("Preset desconocido: {other}");
                        std::process::exit(1);
                    }
                };
                i += 2;
            }
            "--trim" => {
                trim = true;
                i += 1;
            }
            "--mono" => {
                force_mono = true;
                i += 1;
            }
            other => {
                eprintln!("Argumento desconocido: {other}");
                std::process::exit(1);
            }
        }
    }

    let mut options = ProcessingOptions::from_preset(preset);
    if trim {
        options.trim_silences = true;
    }
    if force_mono {
        options.force_mono = true;
    }

    println!("Decodificando {}...", input.display());
    let buffer = decode_media(&input).unwrap_or_else(|e| {
        eprintln!("Error al decodificar: {e}");
        std::process::exit(1);
    });

    let processed = process_buffer(&buffer, &options, |stage, pct| {
        println!("[{:>3}%] {stage}", pct);
    })
    .unwrap_or_else(|e| {
        eprintln!("Error procesando audio: {e}");
        std::process::exit(1);
    });

    write_wav_24bit(&output, &processed.buffer).unwrap_or_else(|e| {
        eprintln!("Error escribiendo salida: {e}");
        std::process::exit(1);
    });

    println!(
        "ANTES  -> {:.1} LUFS | {:.2} dBTP | {:.2}s | {} Hz | {} ch",
        processed.before_stats.integrated_lufs,
        processed.before_stats.true_peak_dbtp,
        processed.before_stats.duration_secs,
        processed.before_stats.sample_rate,
        processed.before_stats.channels
    );
    println!(
        "DESPUÉS-> {:.1} LUFS | {:.2} dBTP | {:.2}s | {} Hz | {} ch | 24-bit WAV",
        processed.after_stats.integrated_lufs,
        processed.after_stats.true_peak_dbtp,
        processed.after_stats.duration_secs,
        processed.after_stats.sample_rate,
        processed.after_stats.channels
    );
    println!("Guardado en: {}", output.display());
}
