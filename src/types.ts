export type StudioPreset =
  | "podcast_warm"
  | "youtube_crisp"
  | "broadcast_radio"
  | "natural_clean";

export interface ProcessingOptions {
  preset: StudioPreset;
  intensity: number;
  denoiseStrength: number;
  dereverbStrength: number;
  targetLufs: number;
  trimSilences: boolean;
  deesserStrength: number;
  warmthDb: number;
  clarityDb: number;
}

export interface PresetInfo {
  id: StudioPreset;
  name: string;
  subtitle: string;
  targetLufs: number;
  badge: string;
  defaults: ProcessingOptions;
}

export interface Capabilities {
  ffmpegAvailable: boolean;
  platform: string;
  appVersion?: string;
}

export interface AudioStats {
  integratedLufs: number;
  truePeakDbtp: number;
  loudnessRangeLu: number;
  rmsDbfs: number;
  peakDbfs: number;
  durationSecs: number;
  sampleRate: number;
  channels: number;
}

export interface MediaInspection {
  sessionId: string;
  path: string;
  fileName: string;
  isVideo: boolean;
  previewWavPath: string;
  stats: AudioStats;
  waveform: number[];
}

export interface ProcessResponse {
  sessionId: string;
  studioWavPath: string;
  studioPreviewPath: string;
  beforeStats: AudioStats;
  afterStats: AudioStats;
  beforeWaveform: number[];
  afterWaveform: number[];
  appliedGainDb: number;
}

export interface ProgressEvent {
  sessionId: string;
  stage: string;
  percent: number;
}

export interface ExportResult {
  outputPath: string;
  format: string;
}

export interface BatchItemResult {
  inputPath: string;
  fileName: string;
  outputPath: string | null;
  ok: boolean;
  error: string | null;
  beforeLufs: number | null;
  afterLufs: number | null;
}

export interface BatchProgressEvent {
  index: number;
  total: number;
  fileName: string;
  stage: string;
  percent: number;
}
