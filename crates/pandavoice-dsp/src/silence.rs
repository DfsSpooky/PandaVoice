use std::f32::consts::PI;

/// Shortens long dead-air pauses (> `max_silence_ms`) down to `keep_pause_ms`
/// using raised-cosine crossfades so there are zero clicks or pops.
pub fn trim_long_silences(
    channels: &mut [Vec<f32>],
    vad_probs: &[f32],
    frame_size: usize,
    sample_rate: u32,
    max_silence_ms: u32,
    keep_pause_ms: u32,
) {
    if channels.is_empty() || channels[0].is_empty() || frame_size == 0 {
        return;
    }

    let len = channels[0].len();
    let num_frames = (len + frame_size - 1) / frame_size;
    let max_silence_frames =
        ((max_silence_ms as f32 / 1000.0) * sample_rate as f32 / frame_size as f32).round() as usize;
    let keep_frames =
        ((keep_pause_ms as f32 / 1000.0) * sample_rate as f32 / frame_size as f32).round() as usize;

    if max_silence_frames <= keep_frames || num_frames < max_silence_frames + 2 {
        return;
    }

    // Decide per-frame speech activity combining VAD and RMS energy.
    let mut is_speech = vec![false; num_frames];
    let energy_thresh = 0.0045f32; // ~ -47 dBFS
    for f in 0..num_frames {
        let start = f * frame_size;
        let end = (start + frame_size).min(len);
        let mut sum_sq = 0.0f32;
        let mut count = 0usize;
        for ch in channels.iter() {
            for &s in &ch[start..end] {
                sum_sq += s * s;
                count += 1;
            }
        }
        let rms = if count > 0 {
            (sum_sq / count as f32).sqrt()
        } else {
            0.0
        };
        let vad = if f < vad_probs.len() {
            vad_probs[f]
        } else {
            0.0
        };
        is_speech[f] = vad >= 0.35 || rms >= energy_thresh;
    }

    // Build keep ranges (in samples) preserving natural padding around speech.
    let mut keep_ranges: Vec<(usize, usize)> = Vec::new();
    let half_keep = keep_frames / 2;
    let mut f = 0usize;
    while f < num_frames {
        if is_speech[f] {
            let start_f = f;
            while f < num_frames && is_speech[f] {
                f += 1;
            }
            let s = start_f.saturating_sub(0) * frame_size;
            let e = (f * frame_size).min(len);
            if let Some(last) = keep_ranges.last_mut() {
                last.1 = e;
            } else {
                keep_ranges.push((s, e));
            }
        } else {
            let start_f = f;
            while f < num_frames && !is_speech[f] {
                f += 1;
            }
            let run = f - start_f;
            if run <= max_silence_frames {
                let s = start_f * frame_size;
                let e = (f * frame_size).min(len);
                if let Some(last) = keep_ranges.last_mut() {
                    last.1 = e;
                } else {
                    keep_ranges.push((s, e));
                }
            } else {
                // Keep a short tail on the previous segment and a short lead-in on the next.
                let tail_end = ((start_f + half_keep) * frame_size).min(len);
                if let Some(last) = keep_ranges.last_mut() {
                    last.1 = tail_end;
                } else if start_f == 0 {
                    // Leading silence: keep only a tiny lead-in.
                    let lead = (keep_frames.min(12) * frame_size).min(len);
                    let lead_start = (f * frame_size).saturating_sub(lead);
                    keep_ranges.push((lead_start, (f * frame_size).min(len)));
                    continue;
                }
                if f < num_frames {
                    let lead_start = (f.saturating_sub(keep_frames - half_keep)) * frame_size;
                    keep_ranges.push((lead_start.min(len), (f * frame_size).min(len)));
                }
            }
        }
    }

    if keep_ranges.is_empty() || (keep_ranges.len() == 1 && keep_ranges[0] == (0, len)) {
        return;
    }

    let fade = ((0.015 * sample_rate as f32).round() as usize).max(32);
    for ch in channels.iter_mut() {
        let mut out: Vec<f32> = Vec::with_capacity(len);
        for (idx, &(s, e)) in keep_ranges.iter().enumerate() {
            if e <= s || s >= ch.len() {
                continue;
            }
            let end = e.min(ch.len());
            let seg = &ch[s..end];
            if idx == 0 || out.len() < fade || seg.len() < fade {
                out.extend_from_slice(seg);
            } else {
                // Raised-cosine crossfade across the splice boundary.
                let base = out.len() - fade;
                for k in 0..fade {
                    let t = k as f32 / fade as f32;
                    let w_out = 0.5 * (1.0 + (PI * t).cos());
                    let w_in = 1.0 - w_out;
                    out[base + k] = out[base + k] * w_out + seg[k] * w_in;
                }
                out.extend_from_slice(&seg[fade..]);
            }
        }
        if !out.is_empty() {
            *ch = out;
        }
    }
}
