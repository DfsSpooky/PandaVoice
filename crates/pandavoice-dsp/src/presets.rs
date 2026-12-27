use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum StudioPreset {
    PodcastWarm,
    YoutubeCrisp,
    BroadcastRadio,
    NaturalClean,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PresetInfo {
    pub id: StudioPreset,
    pub name: String,
    pub subtitle: String,
    pub target_lufs: f32,
    pub badge: String,
    pub defaults: ProcessingOptions,
}

fn default_vocal_rider() -> f32 {
    0.45
}

fn default_deplosive() -> f32 {
    0.50
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessingOptions {
    pub preset: StudioPreset,
    /// Global dry/wet mix (0.0 ..= 1.0)
    pub intensity: f32,
    /// Neural RNNoise denoise mix (0.0 ..= 1.0)
    pub denoise_strength: f32,
    /// Spectral room de-reverb strength (0.0 ..= 1.0)
    pub dereverb_strength: f32,
    /// Target integrated loudness in LUFS (e.g. -14.0, -16.0, -18.0)
    pub target_lufs: f32,
    /// Trim long silences (> 650 ms down to ~220 ms)
    pub trim_silences: bool,
    /// Dynamic sibilance suppression (0.0 ..= 1.0)
    pub deesser_strength: f32,
    /// Extra user trim for low-end warmth in dB (-6.0 ..= +6.0)
    pub warmth_db: f32,
    /// Extra user trim for vocal presence/clarity in dB (-6.0 ..= +6.0)
    pub clarity_db: f32,
    /// Unify stereo input to mono smartly (fixes single-channel mic recordings)
    #[serde(default)]
    pub force_mono: bool,
    /// Automatic phrase-level vocal leveler (0.0 ..= 1.0)
    #[serde(default = "default_vocal_rider")]
    pub vocal_rider_strength: f32,
    /// Dynamic plosive/pop and click reduction (0.0 ..= 1.0)
    #[serde(default = "default_deplosive")]
    pub deplosive_strength: f32,
    /// Optional start time (seconds) for quick segment preview
    #[serde(default)]
    pub preview_start_secs: Option<f32>,
    /// Optional end time (seconds) for quick segment preview
    #[serde(default)]
    pub preview_end_secs: Option<f32>,
}

#[derive(Debug, Clone, Copy)]
pub struct EqProfile {
    pub hpf_hz: f32,
    pub warmth_db: f32,
    pub mud_cut_db: f32,
    pub presence_db: f32,
    pub air_db: f32,
    pub comp_threshold_db: f32,
    pub comp_ratio: f32,
    pub comp_attack_ms: f32,
    pub comp_release_ms: f32,
    pub comp_makeup_db: f32,
    pub gate_depth_db: f32,
}

impl StudioPreset {
    pub fn eq_profile(self) -> EqProfile {
        match self {
            StudioPreset::PodcastWarm => EqProfile {
                hpf_hz: 75.0,
                warmth_db: 2.6,
                mud_cut_db: -2.2,
                presence_db: 1.8,
                air_db: 1.6,
                comp_threshold_db: -20.0,
                comp_ratio: 3.2,
                comp_attack_ms: 8.0,
                comp_release_ms: 140.0,
                comp_makeup_db: 4.0,
                gate_depth_db: -16.0,
            },
            StudioPreset::YoutubeCrisp => EqProfile {
                hpf_hz: 90.0,
                warmth_db: 0.8,
                mud_cut_db: -3.0,
                presence_db: 3.2,
                air_db: 3.0,
                comp_threshold_db: -21.0,
                comp_ratio: 3.8,
                comp_attack_ms: 5.0,
                comp_release_ms: 110.0,
                comp_makeup_db: 5.0,
                gate_depth_db: -19.0,
            },
            StudioPreset::BroadcastRadio => EqProfile {
                hpf_hz: 70.0,
                warmth_db: 3.8,
                mud_cut_db: -2.8,
                presence_db: 2.8,
                air_db: 2.4,
                comp_threshold_db: -24.0,
                comp_ratio: 4.8,
                comp_attack_ms: 3.5,
                comp_release_ms: 95.0,
                comp_makeup_db: 6.5,
                gate_depth_db: -22.0,
            },
            StudioPreset::NaturalClean => EqProfile {
                hpf_hz: 80.0,
                warmth_db: 0.5,
                mud_cut_db: -1.4,
                presence_db: 1.0,
                air_db: 1.2,
                comp_threshold_db: -18.0,
                comp_ratio: 2.2,
                comp_attack_ms: 12.0,
                comp_release_ms: 180.0,
                comp_makeup_db: 2.5,
                gate_depth_db: -12.0,
            },
        }
    }
}

impl ProcessingOptions {
    pub fn from_preset(preset: StudioPreset) -> Self {
        match preset {
            StudioPreset::PodcastWarm => Self {
                preset,
                intensity: 0.85,
                denoise_strength: 0.96,
                dereverb_strength: 0.55,
                target_lufs: -16.0,
                trim_silences: false,
                deesser_strength: 0.55,
                warmth_db: 0.0,
                clarity_db: 0.0,
                force_mono: false,
                vocal_rider_strength: 0.50,
                deplosive_strength: 0.55,
                preview_start_secs: None,
                preview_end_secs: None,
            },
            StudioPreset::YoutubeCrisp => Self {
                preset,
                intensity: 0.9,
                denoise_strength: 1.0,
                dereverb_strength: 0.65,
                target_lufs: -14.0,
                trim_silences: true,
                deesser_strength: 0.65,
                warmth_db: 0.0,
                clarity_db: 0.0,
                force_mono: false,
                vocal_rider_strength: 0.55,
                deplosive_strength: 0.55,
                preview_start_secs: None,
                preview_end_secs: None,
            },
            StudioPreset::BroadcastRadio => Self {
                preset,
                intensity: 0.95,
                denoise_strength: 1.0,
                dereverb_strength: 0.7,
                target_lufs: -14.0,
                trim_silences: false,
                deesser_strength: 0.7,
                warmth_db: 0.5,
                clarity_db: 0.5,
                force_mono: false,
                vocal_rider_strength: 0.65,
                deplosive_strength: 0.60,
                preview_start_secs: None,
                preview_end_secs: None,
            },
            StudioPreset::NaturalClean => Self {
                preset,
                intensity: 0.65,
                denoise_strength: 0.9,
                dereverb_strength: 0.35,
                target_lufs: -16.0,
                trim_silences: false,
                deesser_strength: 0.4,
                warmth_db: 0.0,
                clarity_db: 0.0,
                force_mono: false,
                vocal_rider_strength: 0.25,
                deplosive_strength: 0.35,
                preview_start_secs: None,
                preview_end_secs: None,
            },
        }
    }

    pub fn clamped(&self) -> Self {
        Self {
            preset: self.preset,
            intensity: self.intensity.clamp(0.0, 1.0),
            denoise_strength: self.denoise_strength.clamp(0.0, 1.0),
            dereverb_strength: self.dereverb_strength.clamp(0.0, 1.0),
            target_lufs: self.target_lufs.clamp(-24.0, -9.0),
            trim_silences: self.trim_silences,
            deesser_strength: self.deesser_strength.clamp(0.0, 1.0),
            warmth_db: self.warmth_db.clamp(-6.0, 6.0),
            clarity_db: self.clarity_db.clamp(-6.0, 6.0),
            force_mono: self.force_mono,
            vocal_rider_strength: self.vocal_rider_strength.clamp(0.0, 1.0),
            deplosive_strength: self.deplosive_strength.clamp(0.0, 1.0),
            preview_start_secs: self.preview_start_secs.filter(|v| v.is_finite() && *v >= 0.0),
            preview_end_secs: self.preview_end_secs.filter(|v| v.is_finite() && *v > 0.0),
        }
    }
}

impl Default for ProcessingOptions {
    fn default() -> Self {
        Self::from_preset(StudioPreset::PodcastWarm)
    }
}

pub fn all_presets() -> Vec<PresetInfo> {
    vec![
        PresetInfo {
            id: StudioPreset::PodcastWarm,
            name: "Podcast Cálido".into(),
            subtitle: "Cuerpo lleno y suave, ideal para voz hablada y entrevistas.".into(),
            target_lufs: -16.0,
            badge: "-16 LUFS".into(),
            defaults: ProcessingOptions::from_preset(StudioPreset::PodcastWarm),
        },
        PresetInfo {
            id: StudioPreset::YoutubeCrisp,
            name: "YouTube / Reels".into(),
            subtitle: "Brillo frontal, pausas ágiles y pegada lista para redes.".into(),
            target_lufs: -14.0,
            badge: "-14 LUFS".into(),
            defaults: ProcessingOptions::from_preset(StudioPreset::YoutubeCrisp),
        },
        PresetInfo {
            id: StudioPreset::BroadcastRadio,
            name: "Broadcast Radio".into(),
            subtitle: "Locución potente estilo cabina de radio profesional.".into(),
            target_lufs: -14.0,
            badge: "-14 LUFS".into(),
            defaults: ProcessingOptions::from_preset(StudioPreset::BroadcastRadio),
        },
        PresetInfo {
            id: StudioPreset::NaturalClean,
            name: "Voz Natural".into(),
            subtitle: "Limpia ruido y eco manteniendo el timbre original intacto.".into(),
            target_lufs: -16.0,
            badge: "-16 LUFS".into(),
            defaults: ProcessingOptions::from_preset(StudioPreset::NaturalClean),
        },
    ]
}
