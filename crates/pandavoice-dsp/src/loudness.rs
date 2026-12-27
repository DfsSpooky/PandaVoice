use ebur128::{EbuR128, Mode};
use serde::{Deserialize, Serialize};

use crate::dsp::{db_to_lin, lin_to_db};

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
