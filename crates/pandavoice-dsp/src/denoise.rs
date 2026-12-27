use std::f32::consts::PI;
use std::sync::Arc;

use nnnoiseless::DenoiseState;
use realfft::{ComplexToReal, RealFftPlanner, RealToComplex};

pub const RNNOISE_FRAME_SIZE: usize = DenoiseState::FRAME_SIZE; // 480 samples (10 ms @ 48 kHz)
const RNNOISE_SCALE: f32 = 32767.0;

pub struct DenoiseResult {
    pub channels: Vec<Vec<f32>>,
    /// Per-frame (480 samples) voice activity probability averaged across channels.
    pub vad_probs: Vec<f32>,
}

/// Runs RNNoise (`nnnoiseless`) per channel at 48 kHz with proper 32767.0 scaling
/// and frame-aligned dry/wet blending.
pub fn neural_denoise(
    channels: &[Vec<f32>],
    strength: f32,
    mut on_progress: impl FnMut(f32),
) -> DenoiseResult {
    let strength = strength.clamp(0.0, 1.0);
    if channels.is_empty() || channels[0].is_empty() {
        return DenoiseResult {
            channels: channels.to_vec(),
            vad_probs: Vec::new(),
        };
    }

    let len = channels[0].len();
    let num_frames = (len + RNNOISE_FRAME_SIZE - 1) / RNNOISE_FRAME_SIZE;
    let total_steps = ((num_frames + 1) * channels.len()).max(1);
    let mut done_steps = 0usize;

    let mut vad_accum = vec![0.0f32; num_frames];
    let mut denoised_channels = Vec::with_capacity(channels.len());

    // RNNoise has a 1-frame (480-sample) overlap-add delay and fade-in on frame 0.
    // Process `num_frames + 1` frames (zero-padded flush frame at the end), discard
    // frame 0's output, and align frame `f + 1`'s output with dry frame `f`.
    for ch in channels {
        let mut state = DenoiseState::new();
        let mut in_frame = [0.0f32; RNNOISE_FRAME_SIZE];
        let mut out_frame = [0.0f32; RNNOISE_FRAME_SIZE];
        let mut wet = Vec::with_capacity(len);

        for f in 0..=num_frames {
            let start = f * RNNOISE_FRAME_SIZE;
            for i in 0..RNNOISE_FRAME_SIZE {
                let s = if start + i < ch.len() {
                    ch[start + i]
                } else {
                    0.0
                };
                in_frame[i] = (s.clamp(-1.0, 1.0)) * RNNOISE_SCALE;
            }

            let vad = state.process_frame(&mut out_frame, &in_frame);
            if f < num_frames {
                vad_accum[f] += vad;
            }

            if f > 0 {
                let dry_frame = f - 1;
                let dry_start = dry_frame * RNNOISE_FRAME_SIZE;
                let valid = (ch.len().saturating_sub(dry_start)).min(RNNOISE_FRAME_SIZE);
                for i in 0..valid {
                    let denoised = (out_frame[i] / RNNOISE_SCALE).clamp(-1.0, 1.0);
                    let dry = ch[dry_start + i];
                    let blended = if strength >= 0.99 {
                        denoised
                    } else if strength <= 0.01 {
                        dry
                    } else {
                        dry * (1.0 - strength) + denoised * strength
                    };
                    wet.push(blended);
                }
            }

            done_steps += 1;
            if done_steps % 64 == 0 || done_steps == total_steps {
                on_progress(done_steps as f32 / total_steps as f32);
            }
        }

        denoised_channels.push(wet);
    }

    let inv_ch = 1.0 / (channels.len() as f32);
    for v in &mut vad_accum {
        *v = (*v * inv_ch).clamp(0.0, 1.0);
    }

    DenoiseResult {
        channels: denoised_channels,
        vad_probs: vad_accum,
    }
}

/// Conservative STFT spectral de-reverb (1024-pt Hann window, 75% overlap).
/// Estimates decaying late room reverb power per bin and applies smoothed Wiener suppression
/// with a safe gain floor to eliminate echo without watery/musical artifacts.
pub fn spectral_dereverb_channel(input: &[f32], sample_rate: u32, strength: f32) -> Vec<f32> {
    let strength = strength.clamp(0.0, 1.0);
    let n_fft = 1024usize;
    let hop = 256usize;
    if strength <= 0.01 || input.len() < n_fft {
        return input.to_vec();
    }

    let mut planner = RealFftPlanner::<f32>::new();
    let r2c: Arc<dyn RealToComplex<f32>> = planner.plan_fft_forward(n_fft);
    let c2r: Arc<dyn ComplexToReal<f32>> = planner.plan_fft_inverse(n_fft);

    // Periodic Hann window (satisfies COLA at 75% overlap).
    let window: Vec<f32> = (0..n_fft)
        .map(|i| 0.5 - 0.5 * (2.0 * PI * i as f32 / n_fft as f32).cos())
        .collect();

    let pad = n_fft;
    let mut padded = vec![0.0f32; input.len() + pad * 2];
    padded[pad..pad + input.len()].copy_from_slice(input);

    let mut output = vec![0.0f32; padded.len()];
    let mut norm = vec![0.0f32; padded.len()];

    let n_bins = n_fft / 2 + 1;
    let mut time_buf = r2c.make_input_vec();
    let mut spec = r2c.make_output_vec();
    let mut inv_buf = c2r.make_output_vec();

    // Reverb decay model (~300 ms RT60 tail) adapted to hop duration.
    let hop_secs = hop as f32 / sample_rate as f32;
    let decay = (-hop_secs / 0.14).exp();
    let attack = 0.28 + 0.12 * strength; // faster reverb build-up at higher strength
    let min_gain = 1.0 - 0.80 * strength; // floor >= 0.20 at strength = 1.0
    let alpha = 1.25 * strength;
    let mut prev_reverb = vec![0.0f32; n_bins];
    let mut prev_gain = vec![1.0f32; n_bins];
    let mut cur_gain = vec![1.0f32; n_bins];
    let mut smoothed_gain = vec![1.0f32; n_bins];

    let fft_scale = 1.0 / n_fft as f32;
    let mut pos = 0usize;
    while pos + n_fft <= padded.len() {
        for i in 0..n_fft {
            time_buf[i] = padded[pos + i] * window[i];
        }

        if r2c.process(&mut time_buf, &mut spec).is_err() {
            break;
        }

        for b in 0..n_bins {
            let re = spec[b].re;
            let im = spec[b].im;
            let power = re * re + im * im;

            // Track exponentially decaying tail + slow energy follower.
            let decayed = prev_reverb[b] * decay;
            let reverb_est = if power > decayed {
                decayed + attack * (power - decayed)
            } else {
                decayed
            };
            prev_reverb[b] = reverb_est;

            // Only suppress late tail where power is close to or below recent reverb envelope.
            // Direct speech transients (power >> decayed) stay untouched.
            let late_ratio = ((decayed * alpha) / (power + 1e-12)).clamp(0.0, 1.0);
            let target_gain = (1.0 - late_ratio).sqrt().max(min_gain);

            // Asymmetric temporal smoothing: fast open on speech onset, smooth close on tail.
            let g = if target_gain > prev_gain[b] {
                0.55 * target_gain + 0.45 * prev_gain[b]
            } else {
                0.22 * target_gain + 0.78 * prev_gain[b]
            };
            cur_gain[b] = g;
            prev_gain[b] = g;
        }

        // Light 3-bin frequency smoothing prevents musical-noise speckles.
        for b in 0..n_bins {
            let left = cur_gain[b.saturating_sub(1)];
            let mid = cur_gain[b];
            let right = cur_gain[(b + 1).min(n_bins - 1)];
            smoothed_gain[b] = 0.2 * left + 0.6 * mid + 0.2 * right;
        }

        // Preserve lowest bins (fundamental warmth) gently.
        for b in 0..3.min(n_bins) {
            smoothed_gain[b] = smoothed_gain[b].max(0.75);
        }

        for b in 0..n_bins {
            spec[b].re *= smoothed_gain[b];
            spec[b].im *= smoothed_gain[b];
        }

        if c2r.process(&mut spec, &mut inv_buf).is_err() {
            break;
        }

        for i in 0..n_fft {
            let w = window[i];
            output[pos + i] += inv_buf[i] * fft_scale * w;
            norm[pos + i] += w * w;
        }

        pos += hop;
    }

    let mut result = Vec::with_capacity(input.len());
    for i in 0..input.len() {
        let idx = pad + i;
        let wet = if norm[idx] > 1e-6 {
            output[idx] / norm[idx]
        } else {
            padded[idx]
        };
        result.push(wet);
    }

    result
}

pub fn spectral_dereverb(channels: &mut [Vec<f32>], sample_rate: u32, strength: f32) {
    if strength <= 0.01 {
        return;
    }
    for ch in channels {
        let cleaned = spectral_dereverb_channel(ch, sample_rate, strength);
        *ch = cleaned;
    }
}
