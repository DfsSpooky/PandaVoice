use ebur128::{EbuR128, Mode};
use serde::{Deserialize, Serialize};

use crate::dsp::{db_to_lin, lin_to_db};
use crate::presets::StudioPreset;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioDiagnosis {
    pub quality_score: u8,
    pub estimated_snr_db: f32,
    pub single_channel_mic: bool,
    pub active_channel: Option<String>,
    pub has_clipping: bool,
    pub suggested_preset: StudioPreset,
    pub issues: Vec<String>,
}

/// Analyzes audio characteristics (noise floor, SNR, clipping, single-channel mic, dynamics)
/// and returns a 0..=100 quality score plus machine-readable issue codes and preset suggestion.
pub fn diagnose_audio(channels: &[Vec<f32>], sample_rate: u32, stats: &AudioStats) -> AudioDiagnosis {
    let num_ch = channels.len();
    let len = channels.first().map(|c| c.len()).unwrap_or(0);
    if num_ch == 0 || len == 0 || sample_rate == 0 {
        return AudioDiagnosis {
            quality_score: 50,
            estimated_snr_db: 0.0,
            single_channel_mic: false,
            active_channel: None,
            has_clipping: false,
            suggested_preset: StudioPreset::PodcastWarm,
            issues: Vec::new(),
        };
    }

    // Detect single-channel mic recorded into a stereo track.
    let mut single_channel_mic = false;
    let mut active_channel = None;
    if num_ch >= 2 {
        let ch_len = channels[0].len().min(channels[1].len()).max(1);
        let rms_of = |c: &[f32]| -> f32 {
            let sum: f64 = c.iter().take(ch_len).map(|&s| (s as f64) * (s as f64)).sum();
            (sum / ch_len as f64).sqrt() as f32
        };
        let l_db = lin_to_db(rms_of(&channels[0]));
        let r_db = lin_to_db(rms_of(&channels[1]));
        if l_db - r_db > 18.0 && l_db > -55.0 {
            single_channel_mic = true;
            active_channel = Some("L".to_string());
        } else if r_db - l_db > 18.0 && r_db > -55.0 {
            single_channel_mic = true;
            active_channel = Some("R".to_string());
        }
    }

    // Estimate noise floor (p15) and speech level (p85) using 20 ms blocks.
    let block = ((0.020 * sample_rate as f32).round() as usize).max(64);
    let mut block_dbs: Vec<f32> = Vec::with_capacity(len / block + 1);
    let mut pos = 0usize;
    while pos < len {
        let end = (pos + block).min(len);
        let mut sq_sum = 0.0f64;
        let count = ((end - pos) * num_ch).max(1) as f64;
        for ch in channels {
            for &s in &ch[pos..end] {
                let v = if s.is_finite() { s } else { 0.0 };
                sq_sum += (v as f64) * (v as f64);
            }
        }
        let db = lin_to_db((sq_sum / count).sqrt() as f32);
        block_dbs.push(db);
        pos = end;
    }

    let estimated_snr_db = if block_dbs.len() >= 4 {
        block_dbs.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
        let p15 = block_dbs[(block_dbs.len() * 15) / 100];
        let p85 = block_dbs[((block_dbs.len() * 85) / 100).min(block_dbs.len() - 1)];
        (p85 - p15).clamp(0.0, 90.0)
    } else {
        35.0
    };

    let has_clipping = stats.true_peak_dbtp > -0.3;
    let mut issues: Vec<String> = Vec::new();
    let mut score: i32 = 95;

    if single_channel_mic {
        issues.push("single_channel_mic".into());
        score -= 22;
    }
    if estimated_snr_db < 26.0 {
        issues.push("high_noise".into());
        let penalty = if estimated_snr_db < 14.0 { 28 } else { 16 };
        score -= penalty;
    }
    if stats.integrated_lufs > -60.0 && stats.integrated_lufs < -21.0 {
        issues.push("low_volume".into());
        score -= 14;
    }
    if has_clipping {
        issues.push("clipping".into());
        score -= 18;
    }
    if stats.loudness_range_lu > 12.0 {
        issues.push("wide_dynamics".into());
        score -= 10;
    }

    let suggested_preset = if estimated_snr_db < 20.0 {
        StudioPreset::YoutubeCrisp
    } else if stats.loudness_range_lu > 12.0 || (stats.integrated_lufs > -60.0 && stats.integrated_lufs < -22.0) {
        StudioPreset::PodcastWarm
    } else if estimated_snr_db >= 42.0 && !has_clipping {
        StudioPreset::NaturalClean
    } else {
        StudioPreset::PodcastWarm
    };

    AudioDiagnosis {
        quality_score: score.clamp(15, 99) as u8,
        estimated_snr_db,
        single_channel_mic,
        active_channel,
        has_clipping,
        suggested_preset,
        issues,
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioStats {
    pub integrated_lufs: f32,
    pub true_peak_dbtp: f32,
    pub loudness_range_lu: f32,
    pub rms_dbfs: f32,
    pub peak_dbfs: f32,
    pub duration_secs: f32,
    pub sample_rate: u32,
    pub channels: usize,
}

pub fn measure_stats(channels: &[Vec<f32>], sample_rate: u32) -> AudioStats {
    let num_ch = channels.len();
    let len = channels.first().map(|c| c.len()).unwrap_or(0);
    if num_ch == 0 || len == 0 || sample_rate == 0 {
        return AudioStats {
            integrated_lufs: -70.0,
            true_peak_dbtp: -70.0,
            loudness_range_lu: 0.0,
            rms_dbfs: -70.0,
            peak_dbfs: -70.0,
            duration_secs: 0.0,
            sample_rate,
            channels: num_ch,
        };
    }

    let mut sum_sq = 0.0f64;
    let mut peak = 0.0f32;
    for ch in channels {
        for &s in ch {
            let v = if s.is_finite() { s } else { 0.0 };
            sum_sq += (v as f64) * (v as f64);
            let a = v.abs();
            if a > peak {
                peak = a;
            }
        }
    }
    let rms = (sum_sq / (len * num_ch) as f64).sqrt() as f32;

    let mut integrated = -70.0f32;
    let mut true_peak_db = lin_to_db(peak);
    let mut lra = 0.0f32;

    let mode = Mode::I | Mode::TRUE_PEAK | Mode::LRA;
    if let Ok(mut meter) = EbuR128::new(num_ch as u32, sample_rate, mode) {
        let frames: Vec<&[f32]> = channels.iter().map(|c| c.as_slice()).collect();
        // Process in chunks of 4800 frames to keep memory bounded.
        let chunk = 4800usize;
        let mut pos = 0usize;
        while pos < len {
            let end = (pos + chunk).min(len);
            let slices: Vec<&[f32]> = frames.iter().map(|c| &c[pos..end]).collect();
            let _ = meter.add_frames_planar_f32(&slices);
            pos = end;
        }
        if let Ok(v) = meter.loudness_global() {
            if v.is_finite() && v > -70.0 {
                integrated = v as f32;
            }
        }
        if let Ok(v) = meter.loudness_range() {
            if v.is_finite() {
                lra = v as f32;
            }
        }
        let mut tp_max = 0.0f64;
        for c in 0..num_ch as u32 {
            if let Ok(tp) = meter.true_peak(c) {
                if tp.is_finite() && tp > tp_max {
                    tp_max = tp;
                }
            }
        }
        if tp_max > 0.0 {
            true_peak_db = lin_to_db(tp_max as f32);
        }
    }

    AudioStats {
        integrated_lufs: integrated,
        true_peak_dbtp: true_peak_db,
        loudness_range_lu: lra,
        rms_dbfs: lin_to_db(rms),
        peak_dbfs: lin_to_db(peak),
        duration_secs: len as f32 / sample_rate as f32,
        sample_rate,
        channels: num_ch,
    }
}

/// Applies gain so integrated loudness hits `target_lufs` (clamped safely for silent clips).
/// Should be followed immediately by `lookahead_limiter`.
pub fn normalize_to_lufs(channels: &mut [Vec<f32>], sample_rate: u32, target_lufs: f32) -> f32 {
    let stats = measure_stats(channels, sample_rate);
    if stats.integrated_lufs <= -60.0 || stats.rms_dbfs <= -65.0 {
        return 0.0;
    }
    let gain_db = (target_lufs - stats.integrated_lufs).clamp(-18.0, 24.0);
    let gain = db_to_lin(gain_db);
    for ch in channels.iter_mut() {
        for s in ch.iter_mut() {
            *s *= gain;
        }
    }
    gain_db
}
