use std::f64::consts::PI;

/// Pure-Rust Blackman-windowed sinc resampler with anti-aliasing cutoff scaling.
pub fn resample_channel(input: &[f32], src_rate: u32, dst_rate: u32) -> Vec<f32> {
    if input.is_empty() || src_rate == dst_rate || src_rate == 0 || dst_rate == 0 {
        return input.to_vec();
    }

    let ratio = dst_rate as f64 / src_rate as f64;
    let out_len = ((input.len() as f64) * ratio).round().max(1.0) as usize;
    let mut output = Vec::with_capacity(out_len);

    // Cutoff frequency relative to input sample rate (handles downsampling without aliasing).
    let cutoff = ratio.min(1.0) * 0.96;
    let half_taps: i64 = if ratio < 1.0 { 16 } else { 10 };
    let window_radius = (half_taps as f64) / cutoff.max(0.25);
    let max_idx = (input.len() - 1) as i64;
    let radius_i = window_radius.ceil() as i64;

    for i in 0..out_len {
        let pos = (i as f64) / ratio;
        let center = pos.floor() as i64;
        let mut sum = 0.0f64;
        let mut norm = 0.0f64;

        let start = (center - radius_i).max(0);
        let end = (center + radius_i).min(max_idx);

        for k in start..=end {
            let x = pos - k as f64;
            let u = x / window_radius;
            if u.abs() >= 1.0 {
                continue;
            }
            // Blackman window over [-window_radius, window_radius]
            let w = 0.42 + 0.5 * (PI * u).cos() + 0.08 * (2.0 * PI * u).cos();
            let sx = PI * cutoff * x;
            let sinc = if sx.abs() < 1e-8 { 1.0 } else { sx.sin() / sx };
            let coeff = sinc * w;
            sum += input[k as usize] as f64 * coeff;
            norm += coeff;
        }

        let sample = if norm.abs() > 1e-12 {
            (sum / norm) as f32
        } else {
            0.0
        };
        output.push(sample);
    }

    output
}

pub fn resample_channels(channels: &[Vec<f32>], src_rate: u32, dst_rate: u32) -> Vec<Vec<f32>> {
    if src_rate == dst_rate {
        return channels.to_vec();
    }
    channels
        .iter()
        .map(|ch| resample_channel(ch, src_rate, dst_rate))
        .collect()
}
