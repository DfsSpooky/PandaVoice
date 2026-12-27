use std::f64::consts::PI;

use crate::presets::EqProfile;

#[inline]
pub fn db_to_lin(db: f32) -> f32 {
    10.0f32.powf(db / 20.0)
}

#[inline]
pub fn lin_to_db(lin: f32) -> f32 {
    20.0 * lin.max(1e-9).log10()
}

/// Direct Form I biquad filter (f64 coefficients and state for low noise / stability).
#[derive(Debug, Clone, Copy)]
pub struct Biquad {
    b0: f64,
    b1: f64,
    b2: f64,
    a1: f64,
    a2: f64,
    x1: f64,
    x2: f64,
    y1: f64,
    y2: f64,
}

impl Biquad {
    fn from_coeffs(b0: f64, b1: f64, b2: f64, a0: f64, a1: f64, a2: f64) -> Self {
        let inv = 1.0 / a0;
        Self {
            b0: b0 * inv,
            b1: b1 * inv,
            b2: b2 * inv,
            a1: a1 * inv,
            a2: a2 * inv,
            x1: 0.0,
            x2: 0.0,
            y1: 0.0,
            y2: 0.0,
        }
    }

    pub fn highpass(sample_rate: u32, freq_hz: f64, q: f64) -> Self {
        let w0 = 2.0 * PI * freq_hz.clamp(10.0, sample_rate as f64 * 0.45) / sample_rate as f64;
        let cos_w0 = w0.cos();
        let alpha = w0.sin() / (2.0 * q);
        Self::from_coeffs(
            (1.0 + cos_w0) * 0.5,
            -(1.0 + cos_w0),
            (1.0 + cos_w0) * 0.5,
            1.0 + alpha,
            -2.0 * cos_w0,
            1.0 - alpha,
        )
    }

    pub fn bandpass(sample_rate: u32, freq_hz: f64, q: f64) -> Self {
        let w0 = 2.0 * PI * freq_hz.clamp(20.0, sample_rate as f64 * 0.45) / sample_rate as f64;
        let cos_w0 = w0.cos();
        let alpha = w0.sin() / (2.0 * q);
        Self::from_coeffs(alpha, 0.0, -alpha, 1.0 + alpha, -2.0 * cos_w0, 1.0 - alpha)
    }

    pub fn peaking(sample_rate: u32, freq_hz: f64, q: f64, gain_db: f64) -> Self {
        let a = 10.0f64.powf(gain_db / 40.0);
        let w0 = 2.0 * PI * freq_hz.clamp(20.0, sample_rate as f64 * 0.45) / sample_rate as f64;
        let cos_w0 = w0.cos();
        let alpha = w0.sin() / (2.0 * q);
        Self::from_coeffs(
            1.0 + alpha * a,
            -2.0 * cos_w0,
            1.0 - alpha * a,
            1.0 + alpha / a,
            -2.0 * cos_w0,
            1.0 - alpha / a,
        )
    }

    pub fn low_shelf(sample_rate: u32, freq_hz: f64, slope: f64, gain_db: f64) -> Self {
        let a = 10.0f64.powf(gain_db / 40.0);
        let w0 = 2.0 * PI * freq_hz.clamp(20.0, sample_rate as f64 * 0.45) / sample_rate as f64;
        let cos_w0 = w0.cos();
        let sin_w0 = w0.sin();
        let alpha = (sin_w0 / 2.0) * (((a + 1.0 / a) * (1.0 / slope - 1.0)) + 2.0).max(0.0).sqrt();
        let two_sqrt_a_alpha = 2.0 * a.sqrt() * alpha;
        Self::from_coeffs(
            a * ((a + 1.0) - (a - 1.0) * cos_w0 + two_sqrt_a_alpha),
            2.0 * a * ((a - 1.0) - (a + 1.0) * cos_w0),
            a * ((a + 1.0) - (a - 1.0) * cos_w0 - two_sqrt_a_alpha),
            (a + 1.0) + (a - 1.0) * cos_w0 + two_sqrt_a_alpha,
            -2.0 * ((a - 1.0) + (a + 1.0) * cos_w0),
            (a + 1.0) + (a - 1.0) * cos_w0 - two_sqrt_a_alpha,
        )
    }

    pub fn high_shelf(sample_rate: u32, freq_hz: f64, slope: f64, gain_db: f64) -> Self {
        let a = 10.0f64.powf(gain_db / 40.0);
        let w0 = 2.0 * PI * freq_hz.clamp(20.0, sample_rate as f64 * 0.45) / sample_rate as f64;
        let cos_w0 = w0.cos();
        let sin_w0 = w0.sin();
        let alpha = (sin_w0 / 2.0) * (((a + 1.0 / a) * (1.0 / slope - 1.0)) + 2.0).max(0.0).sqrt();
        let two_sqrt_a_alpha = 2.0 * a.sqrt() * alpha;
        Self::from_coeffs(
            a * ((a + 1.0) + (a - 1.0) * cos_w0 + two_sqrt_a_alpha),
            -2.0 * a * ((a - 1.0) + (a + 1.0) * cos_w0),
            a * ((a + 1.0) + (a - 1.0) * cos_w0 - two_sqrt_a_alpha),
            (a + 1.0) - (a - 1.0) * cos_w0 + two_sqrt_a_alpha,
            2.0 * ((a - 1.0) - (a + 1.0) * cos_w0),
            (a + 1.0) - (a - 1.0) * cos_w0 - two_sqrt_a_alpha,
        )
    }

    #[inline]
    pub fn process(&mut self, x: f32) -> f32 {
        let xf = x as f64;
        let y = self.b0 * xf + self.b1 * self.x1 + self.b2 * self.x2
            - self.a1 * self.y1
            - self.a2 * self.y2;
        self.x2 = self.x1;
        self.x1 = xf;
        self.y2 = self.y1;
        self.y1 = y;
        y as f32
    }

    pub fn process_slice(&mut self, data: &mut [f32]) {
        for s in data.iter_mut() {
            *s = self.process(*s);
        }
    }
}

/// Removes DC offset and applies a clean 2nd-order Butterworth high-pass filter.
pub fn remove_dc_and_hpf(channels: &mut [Vec<f32>], sample_rate: u32, cutoff_hz: f32) {
    let r = (-2.0 * PI * 15.0 / sample_rate as f64).exp();
    for ch in channels {
        // 1-pole DC blocker
        let mut prev_x = 0.0f64;
        let mut prev_y = 0.0f64;
        for s in ch.iter_mut() {
            let x = *s as f64;
            let y = x - prev_x + r * prev_y;
            prev_x = x;
            prev_y = y;
            *s = y as f32;
        }
        // 2nd-order Butterworth HPF
        let mut hpf = Biquad::highpass(sample_rate, cutoff_hz as f64, std::f64::consts::FRAC_1_SQRT_2);
        hpf.process_slice(ch);
    }
}

/// Smooth VAD + RMS guided soft expander/gate to tighten pauses without harsh chopping.
pub fn vad_soft_gate(
    channels: &mut [Vec<f32>],
    vad_probs: &[f32],
    frame_size: usize,
    sample_rate: u32,
    depth_db: f32,
    intensity: f32,
) {
    if channels.is_empty() || channels[0].is_empty() || intensity <= 0.01 {
        return;
    }
    let len = channels[0].len();
    let num_ch = channels.len();
    let floor_gain = db_to_lin(depth_db * intensity.clamp(0.0, 1.0));
    let attack = (-1.0 / (0.008 * sample_rate as f32)).exp();
    let release = (-1.0 / (0.140 * sample_rate as f32)).exp();
    let rms_coeff = (-1.0 / (0.015 * sample_rate as f32)).exp();

    let mut env = 0.0f32;
    let mut gain = floor_gain;

    for i in 0..len {
        let mut sq_max = 0.0f32;
        for ch in channels.iter() {
            let s = ch[i];
            let sq = s * s;
            if sq > sq_max {
                sq_max = sq;
            }
        }
        env = rms_coeff * env + (1.0 - rms_coeff) * sq_max;
        let rms_db = lin_to_db(env.sqrt());

        let vad = if !vad_probs.is_empty() && frame_size > 0 {
            vad_probs[(i / frame_size).min(vad_probs.len() - 1)]
        } else {
            1.0
        };

        // Open smoothly when speech probability or RMS indicates voice.
        let rms_open = ((rms_db + 42.0) / 14.0).clamp(0.0, 1.0);
        let vad_open = ((vad - 0.25) / 0.35).clamp(0.0, 1.0);
        let open = rms_open.max(vad_open);
        let target_gain = floor_gain + (1.0 - floor_gain) * open;

        let coeff = if target_gain > gain { attack } else { release };
        gain = coeff * gain + (1.0 - coeff) * target_gain;

        for ch in channels.iter_mut().take(num_ch) {
            ch[i] *= gain;
        }
    }
}

/// Dynamic split-band de-esser: detects sibilance in 5.5–9.5 kHz and attenuates sharp peaks.
pub fn deesser(channels: &mut [Vec<f32>], sample_rate: u32, strength: f32) {
    let strength = strength.clamp(0.0, 1.0);
    if channels.is_empty() || channels[0].is_empty() || strength <= 0.01 {
        return;
    }

    let len = channels[0].len();
    let num_ch = channels.len();
    let mut sidechain_filters: Vec<Biquad> = (0..num_ch)
        .map(|_| Biquad::bandpass(sample_rate, 7200.0, 1.4))
        .collect();
    let mut cut_filters: Vec<Biquad> = (0..num_ch)
        .map(|_| Biquad::peaking(sample_rate, 7200.0, 1.5, -10.0 * strength as f64))
        .collect();

    let env_att = (-1.0 / (0.002 * sample_rate as f32)).exp();
    let env_rel = (-1.0 / (0.045 * sample_rate as f32)).exp();
    let thresh_db = -26.0 + (1.0 - strength) * 10.0;
    let max_reduction = 0.85 * strength;

    let mut env = 0.0f32;
    let mut mix = 0.0f32;

    for i in 0..len {
        let mut sibilance = 0.0f32;
        for c in 0..num_ch {
            let bp = sidechain_filters[c].process(channels[c][i]).abs();
            if bp > sibilance {
                sibilance = bp;
            }
        }

        let ec = if sibilance > env { env_att } else { env_rel };
        env = ec * env + (1.0 - ec) * sibilance;
        let env_db = lin_to_db(env);

        let target_mix = if env_db > thresh_db {
            ((env_db - thresh_db) / 10.0).clamp(0.0, 1.0) * max_reduction
        } else {
            0.0
        };
        let mc = if target_mix > mix { env_att } else { env_rel };
        mix = mc * mix + (1.0 - mc) * target_mix;

        for c in 0..num_ch {
            let dry = channels[c][i];
            let cut = cut_filters[c].process(dry);
            channels[c][i] = dry * (1.0 - mix) + cut * mix;
        }
    }
}

/// 4-band studio voice EQ scaled by global intensity plus user warmth/clarity trims.
pub fn studio_eq(
    channels: &mut [Vec<f32>],
    sample_rate: u32,
    profile: &EqProfile,
    intensity: f32,
    warmth_trim_db: f32,
    clarity_trim_db: f32,
) {
    let scale = intensity.clamp(0.0, 1.0) as f64;
    let warmth = (profile.warmth_db + warmth_trim_db) as f64 * scale;
    let mud = profile.mud_cut_db as f64 * scale;
    let presence = (profile.presence_db + clarity_trim_db * 0.7) as f64 * scale;
    let air = (profile.air_db + clarity_trim_db * 0.5) as f64 * scale;

    for ch in channels {
        let mut f_warm = Biquad::low_shelf(sample_rate, 115.0, 0.75, warmth);
        let mut f_mud = Biquad::peaking(sample_rate, 280.0, 1.15, mud);
        let mut f_pres = Biquad::peaking(sample_rate, 3200.0, 0.9, presence);
        let mut f_air = Biquad::high_shelf(sample_rate, 10500.0, 0.7, air);

        f_warm.process_slice(ch);
        f_mud.process_slice(ch);
        f_pres.process_slice(ch);
        f_air.process_slice(ch);
    }
}

/// Stereo-linked soft-knee vocal compressor.
pub fn vocal_compressor(
    channels: &mut [Vec<f32>],
    sample_rate: u32,
    profile: &EqProfile,
    intensity: f32,
) {
    let intensity = intensity.clamp(0.0, 1.0);
    if channels.is_empty() || channels[0].is_empty() || intensity <= 0.01 {
        return;
    }

    let len = channels[0].len();
    let num_ch = channels.len();
    let threshold = profile.comp_threshold_db;
    let ratio = 1.0 + (profile.comp_ratio - 1.0) * intensity;
    let knee = 6.0f32;
    let makeup = db_to_lin(profile.comp_makeup_db * intensity);
    let att = (-1.0 / ((profile.comp_attack_ms / 1000.0) * sample_rate as f32)).exp();
    let rel = (-1.0 / ((profile.comp_release_ms / 1000.0) * sample_rate as f32)).exp();

    let mut env = 0.0f32;
    for i in 0..len {
        let mut peak = 0.0f32;
        for ch in channels.iter() {
            let a = ch[i].abs();
            if a > peak {
                peak = a;
            }
        }
        let coeff = if peak > env { att } else { rel };
        env = coeff * env + (1.0 - coeff) * peak;

        let level_db = lin_to_db(env);
        let over = level_db - threshold;
        let gr_db = if over <= -knee * 0.5 {
            0.0
        } else if over >= knee * 0.5 {
            over * (1.0 - 1.0 / ratio)
        } else {
            let t = over + knee * 0.5;
            (1.0 - 1.0 / ratio) * (t * t) / (2.0 * knee)
        };

        let gain = db_to_lin(-gr_db) * makeup;
        for ch in channels.iter_mut().take(num_ch) {
            ch[i] *= gain;
        }
    }
}

/// 5 ms lookahead stereo-linked brickwall limiter keeping peaks safely under `ceiling_db`.
pub fn lookahead_limiter(channels: &mut [Vec<f32>], sample_rate: u32, ceiling_db: f32) {
    if channels.is_empty() || channels[0].is_empty() {
        return;
    }

    let len = channels[0].len();
    let num_ch = channels.len();
    let ceiling = db_to_lin(ceiling_db);
    let lookahead = ((0.005 * sample_rate as f32).round() as usize).max(16);
    let release_coeff = (-1.0 / (0.085 * sample_rate as f32)).exp();

    // Compute per-sample stereo peak and required gain ceiling.
    let mut target_gains = vec![1.0f32; len];
    for i in 0..len {
        let mut peak = 0.0f32;
        for ch in channels.iter() {
            let a = ch[i].abs();
            if a > peak {
                peak = a;
            }
        }
        if peak > ceiling {
            target_gains[i] = ceiling / peak;
        }
    }

    // Apply lookahead minimum window using a monotonic deque (O(N)).
    let mut smoothed = vec![1.0f32; len];
    let mut dq: std::collections::VecDeque<usize> = std::collections::VecDeque::new();
    for i in 0..len {
        // Push future sample at i + lookahead (or i if near end).
        let end = (i + lookahead).min(len - 1);
        if i == 0 {
            for j in 0..=end {
                while let Some(&back) = dq.back() {
                    if target_gains[back] >= target_gains[j] {
                        dq.pop_back();
                    } else {
                        break;
                    }
                }
                dq.push_back(j);
            }
        } else if i + lookahead < len {
            let j = i + lookahead;
            while let Some(&back) = dq.back() {
                if target_gains[back] >= target_gains[j] {
                    dq.pop_back();
                } else {
                    break;
                }
            }
            dq.push_back(j);
        }
        while let Some(&front) = dq.front() {
            if front < i {
                dq.pop_front();
            } else {
                break;
            }
        }
        let min_future = dq.front().map(|&idx| target_gains[idx]).unwrap_or(1.0);
        smoothed[i] = min_future;
    }

    // Smooth release and hard-clamp ceiling as safety net.
    let mut gain = 1.0f32;
    for i in 0..len {
        let g = smoothed[i];
        if g < gain {
            gain = g;
        } else {
            gain = release_coeff * gain + (1.0 - release_coeff) * g;
            if gain > g {
                gain = g;
            }
        }
        for ch in channels.iter_mut().take(num_ch) {
            let y = ch[i] * gain;
            ch[i] = y.clamp(-ceiling, ceiling);
        }
    }
}
