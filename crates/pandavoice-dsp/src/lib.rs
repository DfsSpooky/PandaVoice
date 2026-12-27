pub mod denoise;
pub mod dsp;
pub mod io;
pub mod loudness;
pub mod presets;
pub mod resample;
pub mod silence;

use thiserror::Error;

pub use io::{
    decode_media, export_flac, export_m4a, export_mp3, ffmpeg_available, is_video_extension,
    remux_video_with_audio, write_wav_16bit, write_wav_16bit_44k, write_wav_24bit, AudioBuffer,
};
pub use loudness::{diagnose_audio, measure_stats, AudioDiagnosis, AudioStats};
pub use presets::{all_presets, PresetInfo, ProcessingOptions, StudioPreset};

pub const STUDIO_SAMPLE_RATE: u32 = 48_000;

#[derive(Debug, Error)]
pub enum DspError {
    #[error("Error de archivo: {0}")]
    Io(#[from] std::io::Error),
    #[error("{0}")]
    Decode(String),
    #[error("{0}")]
    Encode(String),
    #[error("FFmpeg no está instalado. Instálalo para procesar videos o exportar MP3.")]
    FfmpegMissing,
}

#[derive(Debug, Clone)]
pub struct ProcessedAudio {
    pub buffer: AudioBuffer,
    pub before_stats: AudioStats,
    pub after_stats: AudioStats,
    pub before_diagnosis: AudioDiagnosis,
    pub after_diagnosis: AudioDiagnosis,
    pub before_waveform: Vec<f32>,
    pub after_waveform: Vec<f32>,
    pub applied_gain_db: f32,
    pub is_preview_segment: bool,
}

/// Computes normalized peak envelope bars (`0.0 ..= 1.0`) for crisp waveform rendering.
pub fn build_waveform_peaks(channels: &[Vec<f32>], num_bars: usize) -> Vec<f32> {
    if channels.is_empty() || num_bars == 0 {
        return Vec::new();
    }
    let len = channels.first().map(|c| c.len()).unwrap_or(0);
    if len == 0 {
        return vec![0.0; num_bars];
    }

    let mut bars = Vec::with_capacity(num_bars);
    let mut global_max = 0.0f32;
    for b in 0..num_bars {
        let start = (b * len) / num_bars;
        let end = (((b + 1) * len) / num_bars).max(start + 1).min(len);
        let mut peak = 0.0f32;
        for ch in channels {
            for &s in &ch[start..end] {
                let a = if s.is_finite() { s.abs() } else { 0.0 };
                if a > peak {
                    peak = a;
                }
            }
        }
        if peak > global_max {
            global_max = peak;
        }
        bars.push(peak);
    }

    let norm = if global_max > 1e-6 { 1.0 / global_max } else { 1.0 };
    for v in &mut bars {
        *v = (*v * norm).clamp(0.02, 1.0);
    }
    bars
}

/// Runs the complete 8-stage PandaVoice Studio pipeline at 48 kHz.
pub fn process_buffer(
    input: &AudioBuffer,
    options: &ProcessingOptions,
    mut progress: impl FnMut(&str, u8),
) -> Result<ProcessedAudio, DspError> {
    if input.is_empty() || input.channels.is_empty() {
        return Err(DspError::Decode("El audio de entrada está vacío.".into()));
    }

    let opts = options.clamped();
    let profile = opts.preset.eq_profile();

    // Optional quick preview segment slicing (in seconds).
    let (working_channels, is_preview_segment) = match (opts.preview_start_secs, opts.preview_end_secs) {
        (Some(start_s), Some(end_s)) if end_s > start_s + 0.5 && input.sample_rate > 0 => {
            let total_len = input.len();
            let start_idx = ((start_s * input.sample_rate as f32).round() as usize).min(total_len.saturating_sub(1));
            let end_idx = ((end_s * input.sample_rate as f32).round() as usize).min(total_len);
            if end_idx > start_idx + (input.sample_rate as usize / 2) {
                let sliced: Vec<Vec<f32>> = input
                    .channels
                    .iter()
                    .map(|ch| ch[start_idx..end_idx.min(ch.len())].to_vec())
                    .collect();
                (sliced, true)
            } else {
                (input.channels.clone(), false)
            }
        }
        _ => (input.channels.clone(), false),
    };

    progress("Analizando audio original", 6);
    let before_stats = measure_stats(&working_channels, input.sample_rate);
    let before_diagnosis = loudness::diagnose_audio(&working_channels, input.sample_rate, &before_stats);
    let before_waveform = build_waveform_peaks(&working_channels, 280);

    // Stage 1: Resample cleanly to 48 kHz studio standard.
    progress("Preparando audio a 48 kHz", 14);
    let mut channels = if input.sample_rate != STUDIO_SAMPLE_RATE {
        resample::resample_channels(&working_channels, input.sample_rate, STUDIO_SAMPLE_RATE)
    } else {
        working_channels
    };

    // Sanitize any non-finite samples from malformed input files.
    for ch in &mut channels {
        for s in ch.iter_mut() {
            if !s.is_finite() {
                *s = 0.0;
            }
        }
    }

    // Optional smart mono unification (fixes single-channel mic on stereo interface).
    if opts.force_mono && channels.len() > 1 {
        progress("Unificando canal a Mono inteligente", 18);
        dsp::unify_mono_smart(&mut channels);
    }

    // Stage 2: DC block + High-pass filter (removes table bumps & sub-rumble).
    progress("Eliminando retumbes y golpes graves", 22);
    dsp::remove_dc_and_hpf(&mut channels, STUDIO_SAMPLE_RATE, profile.hpf_hz);

    // Stage 2b: De-plosive & gentle mouth-click repair.
    if opts.deplosive_strength > 0.01 && opts.intensity > 0.01 {
        progress("Reduciendo golpes de aire y clics (De-Plosive)", 26);
        dsp::deplosive_and_declick(
            &mut channels,
            STUDIO_SAMPLE_RATE,
            opts.deplosive_strength * opts.intensity,
        );
    }

    // Stage 3: Neural RNNoise denoising + VAD extraction.
    // Apply denoise_strength cleanly without diluting it with global intensity,
    // because mixing even 20% dry noise caps noise reduction at ~14 dB.
    progress("Limpieza IA anti-ruido (RNNoise)", 30);
    let denoise_mix = opts.denoise_strength.clamp(0.0, 1.0);
    let denoise_res = denoise::neural_denoise(&channels, denoise_mix, |p| {
        let pct = 30 + (p * 28.0).round() as u8;
        progress("Limpieza IA anti-ruido (RNNoise)", pct.min(58));
    });
    channels = denoise_res.channels;
    let vad_probs = denoise_res.vad_probs;

    // Stage 4: Spectral room de-reverb.
    if opts.dereverb_strength > 0.01 && opts.intensity > 0.01 {
        progress("Reduciendo eco y reverberación del cuarto", 64);
        let dr_mix = (opts.dereverb_strength * (0.4 + 0.6 * opts.intensity)).clamp(0.0, 1.0);
        denoise::spectral_dereverb(&mut channels, STUDIO_SAMPLE_RATE, dr_mix);
    }

    // Stage 5: Optional long-silence trimming (using VAD + RMS).
    if opts.trim_silences {
        progress("Recortando silencios largos", 72);
        silence::trim_long_silences(
            &mut channels,
            &vad_probs,
            denoise::RNNOISE_FRAME_SIZE,
            STUDIO_SAMPLE_RATE,
            650,
            220,
        );
    }

    // Stage 6: Soft VAD gate + Vocal Rider + dynamic de-esser + 4-band studio EQ + vocal compressor.
    progress("Nivelando voz y aplicando EQ/compresión", 80);
    dsp::vad_soft_gate(
        &mut channels,
        &vad_probs,
        denoise::RNNOISE_FRAME_SIZE,
        STUDIO_SAMPLE_RATE,
        profile.gate_depth_db,
        if opts.trim_silences {
            opts.intensity * 0.75
        } else {
            opts.intensity
        },
    );
    if opts.vocal_rider_strength > 0.01 && opts.intensity > 0.01 {
        dsp::vocal_rider(
            &mut channels,
            &vad_probs,
            denoise::RNNOISE_FRAME_SIZE,
            STUDIO_SAMPLE_RATE,
            opts.vocal_rider_strength * opts.intensity,
        );
    }
    dsp::deesser(
        &mut channels,
        STUDIO_SAMPLE_RATE,
        opts.deesser_strength * opts.intensity,
    );
    dsp::studio_eq(
        &mut channels,
        STUDIO_SAMPLE_RATE,
        &profile,
        opts.intensity,
        opts.warmth_db,
        opts.clarity_db,
    );
    dsp::vocal_compressor(&mut channels, STUDIO_SAMPLE_RATE, &profile, opts.intensity);

    // Stage 7: EBU R128 loudness normalization to target LUFS.
    progress("Normalizando volumen (EBU R128)", 90);
    let applied_gain_db = loudness::normalize_to_lufs(&mut channels, STUDIO_SAMPLE_RATE, opts.target_lufs);

    // Stage 8: Lookahead brickwall limiter (internal ceiling -1.15 dBFS ensures <= -1.0 dBTP).
    progress("Limitador True-Peak final (-1.0 dBTP)", 95);
    dsp::lookahead_limiter(&mut channels, STUDIO_SAMPLE_RATE, -1.15);

    // Final safety check against true-peak oversampling overshoot.
    let mut after_stats = measure_stats(&channels, STUDIO_SAMPLE_RATE);
    if after_stats.true_peak_dbtp > -1.0 {
        let trim = dsp::db_to_lin(-1.05 - after_stats.true_peak_dbtp);
        for ch in &mut channels {
            for s in ch.iter_mut() {
                *s *= trim;
            }
        }
        after_stats = measure_stats(&channels, STUDIO_SAMPLE_RATE);
    }

    let after_diagnosis = loudness::diagnose_audio(&channels, STUDIO_SAMPLE_RATE, &after_stats);
    let after_waveform = build_waveform_peaks(&channels, 280);
    progress("¡Listo en Modo Estudio!", 100);

    Ok(ProcessedAudio {
        buffer: AudioBuffer {
            channels,
            sample_rate: STUDIO_SAMPLE_RATE,
        },
        before_stats,
        after_stats,
        before_diagnosis,
        after_diagnosis,
        before_waveform,
        after_waveform,
        applied_gain_db,
        is_preview_segment,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::f32::consts::PI;

    fn sine(freq: f32, sr: u32, secs: f32, amp: f32) -> Vec<f32> {
        let n = (sr as f32 * secs) as usize;
        (0..n)
            .map(|i| amp * (2.0 * PI * freq * i as f32 / sr as f32).sin())
            .collect()
    }

    #[test]
    fn resampler_preserves_frequency_and_amplitude() {
        let sr_in = 44_100;
        let sr_out = 48_000;
        let input = sine(440.0, sr_in, 0.5, 0.5);
        let out = resample::resample_channel(&input, sr_in, sr_out);
        let expected_len = (input.len() as f64 * sr_out as f64 / sr_in as f64).round() as usize;
        assert!((out.len() as i64 - expected_len as i64).abs() <= 2);

        // Check steady-state amplitude away from edges.
        let peak = out[2000..out.len() - 2000]
            .iter()
            .fold(0.0f32, |m, &x| m.max(x.abs()));
        assert!((peak - 0.5).abs() < 0.03, "unexpected peak: {peak}");

        // Check upsampling from 16 kHz.
        let in16 = sine(440.0, 16_000, 0.4, 0.4);
        let out16 = resample::resample_channel(&in16, 16_000, 48_000);
        let peak16 = out16[2000..out16.len() - 2000]
            .iter()
            .fold(0.0f32, |m, &x| m.max(x.abs()));
        assert!((peak16 - 0.4).abs() < 0.03, "unexpected 16k->48k peak: {peak16}");
    }

    #[test]
    fn hpf_attenuates_rumble_and_passes_voice() {
        let sr = 48_000;
        let mut low = vec![sine(30.0, sr, 0.5, 0.5)];
        let mut mid = vec![sine(1000.0, sr, 0.5, 0.5)];
        dsp::remove_dc_and_hpf(&mut low, sr, 80.0);
        dsp::remove_dc_and_hpf(&mut mid, sr, 80.0);

        let low_rms = (low[0][12000..].iter().map(|s| s * s).sum::<f32>() / (low[0].len() - 12000) as f32).sqrt();
        let mid_rms = (mid[0][12000..].iter().map(|s| s * s).sum::<f32>() / (mid[0].len() - 12000) as f32).sqrt();
        assert!(low_rms < 0.07, "30 Hz rumble not attenuated enough: {low_rms}");
        assert!(mid_rms > 0.30, "1 kHz voice attenuated too much: {mid_rms}");
    }

    #[test]
    fn neural_denoise_suppresses_stationary_noise() {
        let sr = 48_000u32;
        let n = (sr as f32 * 1.5) as usize;
        let mut seed = 987654321u32;
        let noise: Vec<f32> = (0..n)
            .map(|_| {
                seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
                ((seed as f32 / u32::MAX as f32) * 2.0 - 1.0) * 0.03
            })
            .collect();

        let res = denoise::neural_denoise(&[noise.clone()], 1.0, |_| {});
        assert_eq!(res.channels[0].len(), noise.len());
        let start = 12_000;
        let in_rms = (noise[start..].iter().map(|s| s * s).sum::<f32>() / (n - start) as f32).sqrt();
        let out_rms = (res.channels[0][start..].iter().map(|s| s * s).sum::<f32>()
            / (n - start) as f32)
            .sqrt();
        let reduction_db = 20.0 * (in_rms / out_rms.max(1e-9)).log10();
        assert!(
            reduction_db >= 8.0,
            "expected >= 8 dB white-noise reduction, got {reduction_db:.1} dB"
        );

        // Low-passed room/fan noise should be suppressed even more strongly.
        let mut lp_state = 0.0f32;
        let fan_noise: Vec<f32> = noise
            .iter()
            .map(|&x| {
                lp_state = 0.92 * lp_state + 0.08 * x;
                lp_state
            })
            .collect();
        let fan_res = denoise::neural_denoise(&[fan_noise.clone()], 1.0, |_| {});
        let fan_in_rms =
            (fan_noise[start..].iter().map(|s| s * s).sum::<f32>() / (n - start) as f32).sqrt();
        let fan_out_rms =
            (fan_res.channels[0][start..].iter().map(|s| s * s).sum::<f32>() / (n - start) as f32)
                .sqrt();
        let fan_reduction_db = 20.0 * (fan_in_rms / fan_out_rms.max(1e-9)).log10();
        assert!(
            fan_reduction_db >= 15.0,
            "expected >= 15 dB room/fan noise reduction, got {fan_reduction_db:.1} dB"
        );
    }

    #[test]
    fn vad_soft_gate_attenuates_silence_and_passes_voice() {
        let sr = 48_000u32;
        let frame_size = denoise::RNNOISE_FRAME_SIZE;
        let frames_per_seg = 100usize; // 1.0 s each
        let seg_len = frames_per_seg * frame_size;

        let mut quiet: Vec<f32> = (0..seg_len)
            .map(|i| 0.003 * (2.0 * PI * 300.0 * i as f32 / sr as f32).sin())
            .collect();
        let mut speech: Vec<f32> = (0..seg_len)
            .map(|i| 0.15 * (2.0 * PI * 300.0 * i as f32 / sr as f32).sin())
            .collect();

        let quiet_in = quiet.clone();
        let speech_in = speech.clone();
        let quiet_vad = vec![0.05f32; frames_per_seg];
        let speech_vad = vec![0.95f32; frames_per_seg];

        let mut q_ch = vec![std::mem::take(&mut quiet)];
        let mut s_ch = vec![std::mem::take(&mut speech)];
        dsp::vad_soft_gate(&mut q_ch, &quiet_vad, frame_size, sr, -16.0, 1.0);
        dsp::vad_soft_gate(&mut s_ch, &speech_vad, frame_size, sr, -16.0, 1.0);

        let tail = seg_len / 2;
        let rms = |xs: &[f32]| (xs.iter().map(|s| s * s).sum::<f32>() / xs.len() as f32).sqrt();
        let quiet_atten_db = 20.0 * (rms(&quiet_in[tail..]) / rms(&q_ch[0][tail..]).max(1e-9)).log10();
        let speech_atten_db = 20.0 * (rms(&speech_in[tail..]) / rms(&s_ch[0][tail..]).max(1e-9)).log10();

        assert!(
            quiet_atten_db >= 10.0,
            "expected >= 10 dB quiet attenuation, got {quiet_atten_db:.1} dB"
        );
        assert!(
            speech_atten_db < 0.5,
            "expected < 0.5 dB speech attenuation, got {speech_atten_db:.2} dB"
        );
    }

    #[test]
    fn end_to_end_studio_pipeline_hits_lufs_and_cleans_noise() {
        let sr = 48_000u32;
        let secs = 4.0f32;
        let n = (sr as f32 * secs) as usize;
        let mut signal = vec![0.0f32; n];
        let mut seed = 123456789u32;
        let mut next_noise = || {
            seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
            ((seed as f32 / u32::MAX as f32) * 2.0 - 1.0) * 0.015
        };

        // Modulated speech-like bursts with silence, background room noise, and echo.
        let mut phase = 0.0f32;
        for i in 0..n {
            let t = i as f32 / sr as f32;
            let active = (t > 0.5 && t < 1.4) || (t > 2.4 && t < 3.4);
            let noise = next_noise();
            let mut voice = 0.0f32;
            if active {
                let f0 = 165.0 + 30.0 * (2.0 * PI * 1.4 * t).sin();
                phase += 2.0 * PI * f0 / sr as f32;
                let syll = 0.35 + 0.65 * (0.5 + 0.5 * (2.0 * PI * 4.0 * t).sin());
                voice = syll
                    * (0.14 * phase.sin()
                        + 0.09 * (2.0 * phase).sin()
                        + 0.05 * (3.0 * phase).sin()
                        + 0.04 * (6.0 * phase).sin()
                        + 0.03 * (11.0 * phase).sin());
            }
            signal[i] = voice + noise;
        }
        // Add simple room echo.
        let delay = (0.12 * sr as f32) as usize;
        for i in delay..n {
            signal[i] += 0.25 * signal[i - delay];
        }

        let buf = AudioBuffer {
            channels: vec![signal],
            sample_rate: sr,
        };
        let opts = ProcessingOptions::from_preset(StudioPreset::PodcastWarm);
        let res = process_buffer(&buf, &opts, |_, _| {}).expect("pipeline should succeed");

        assert_eq!(res.buffer.sample_rate, STUDIO_SAMPLE_RATE);
        assert!(res.buffer.channels[0].iter().all(|s| s.is_finite()));
        assert_eq!(res.before_waveform.len(), 280);
        assert_eq!(res.after_waveform.len(), 280);
        assert!(
            res.after_stats.true_peak_dbtp <= -0.8,
            "true peak too high: {}",
            res.after_stats.true_peak_dbtp
        );
        assert!(
            (res.after_stats.integrated_lufs - opts.target_lufs).abs() <= 1.2,
            "LUFS off target: got {}, expected {}",
            res.after_stats.integrated_lufs,
            opts.target_lufs
        );
    }

    #[test]
    fn trim_silences_shortens_long_dead_air() {
        let sr = 48_000u32;
        let secs = 4.0f32;
        let n = (sr as f32 * secs) as usize;
        let mut sig = vec![0.0f32; n];
        // Two short speech bursts separated by 1.8 s of silence.
        for i in 12_000..36_000 {
            let t = i as f32 / sr as f32;
            sig[i] = 0.25 * (2.0 * PI * 300.0 * t).sin();
        }
        for i in 124_000..150_000 {
            let t = i as f32 / sr as f32;
            sig[i] = 0.25 * (2.0 * PI * 300.0 * t).sin();
        }

        let buf = AudioBuffer {
            channels: vec![sig],
            sample_rate: sr,
        };
        let mut opts = ProcessingOptions::from_preset(StudioPreset::YoutubeCrisp);
        opts.trim_silences = true;
        let res = process_buffer(&buf, &opts, |_, _| {}).expect("trim pipeline should succeed");
        assert!(
            res.after_stats.duration_secs < res.before_stats.duration_secs - 0.8,
            "expected shorter duration: before={} after={}",
            res.before_stats.duration_secs,
            res.after_stats.duration_secs
        );
    }

    #[test]
    fn unify_mono_smart_recovers_single_channel_mic() {
        let sr = 48_000;
        let left = sine(440.0, sr, 0.25, 0.4);
        let right = vec![0.0f32; left.len()];
        let mut ch = vec![left.clone(), right];
        dsp::unify_mono_smart(&mut ch);
        assert_eq!(ch.len(), 1);
        let peak = ch[0].iter().fold(0.0f32, |m, &x| m.max(x.abs()));
        assert!(peak > 0.35, "expected active channel preserved without halving, got {peak}");
    }

    #[test]
    fn deplosive_and_declick_repairs_spike_and_preserves_finite_output() {
        let sr = 48_000;
        let mut sig = sine(320.0, sr, 0.4, 0.12);
        // Inject sharp mouth click impulse
        sig[5000] = 0.85;
        let mut ch = vec![sig];
        dsp::deplosive_and_declick(&mut ch, sr, 0.9);
        assert!(ch[0].iter().all(|s| s.is_finite()));
        assert!(ch[0][5000].abs() < 0.45, "click spike not attenuated: {}", ch[0][5000]);
    }

    #[test]
    fn vocal_rider_balances_quiet_and_loud_phrases() {
        let sr = 48_000;
        let frame_size = denoise::RNNOISE_FRAME_SIZE;
        let frames_per_seg = 120usize; // 1.2 s
        let seg_len = frames_per_seg * frame_size;
        let mut sig = Vec::with_capacity(seg_len * 2);
        for i in 0..seg_len {
            let t = i as f32 / sr as f32;
            sig.push(0.03 * (2.0 * PI * 300.0 * t).sin());
        }
        for i in 0..seg_len {
            let t = i as f32 / sr as f32;
            sig.push(0.25 * (2.0 * PI * 300.0 * t).sin());
        }
        let vad = vec![0.95f32; frames_per_seg * 2];
        let mut ch = vec![sig];
        let rms = |xs: &[f32]| (xs.iter().map(|s| s * s).sum::<f32>() / xs.len() as f32).sqrt();
        let ratio_before = rms(&ch[0][seg_len..]) / rms(&ch[0][..seg_len]);
        dsp::vocal_rider(&mut ch, &vad, frame_size, sr, 1.0);
        let ratio_after = rms(&ch[0][seg_len + 12_000..]) / rms(&ch[0][12_000..seg_len]);
        assert!(
            ratio_after < ratio_before * 0.75,
            "expected vocal rider to narrow ratio: before={ratio_before:.2} after={ratio_after:.2}"
        );
    }

    #[test]
    fn diagnose_audio_detects_single_channel_mic() {
        let sr = 48_000;
        let left = sine(300.0, sr, 0.5, 0.25);
        let right = vec![0.0001f32; left.len()];
        let ch = vec![left, right];
        let stats = measure_stats(&ch, sr);
        let diag = diagnose_audio(&ch, sr, &stats);
        assert!(diag.single_channel_mic);
        assert_eq!(diag.active_channel.as_deref(), Some("L"));
        assert!(diag.issues.iter().any(|x| x == "single_channel_mic"));
    }

    #[test]
    fn preview_segment_slices_requested_window() {
        let sr = 48_000;
        let sig = sine(300.0, sr, 5.0, 0.15);
        let buf = AudioBuffer {
            channels: vec![sig],
            sample_rate: sr,
        };
        let mut opts = ProcessingOptions::from_preset(StudioPreset::NaturalClean);
        opts.preview_start_secs = Some(1.0);
        opts.preview_end_secs = Some(2.5);
        let res = process_buffer(&buf, &opts, |_, _| {}).expect("segment preview succeeds");
        assert!(res.is_preview_segment);
        assert!(
            (res.after_stats.duration_secs - 1.5).abs() < 0.15,
            "expected ~1.5s preview, got {}",
            res.after_stats.duration_secs
        );
    }
}
