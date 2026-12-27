export type StudioPreset =
  | "podcast_warm"
  | "youtube_crisp"
  | "broadcast_radio"
  | "natural_clean";

export type ExportFormat =
  | "wav24"
  | "wav16_44k"
  | "mp3"
  | "flac"
  | "m4a"
  | "video_remux";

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
  forceMono: boolean;
  vocalRiderStrength: number;
  deplosiveStrength: number;
  previewStartSecs?: number | null;
  previewEndSecs?: number | null;
}

export interface PresetInfo {
  id: StudioPreset;
  name: string;
  subtitle: string;
  targetLufs: number;
  badge: string;
  defaults: ProcessingOptions;
}

export interface CustomPreset {
  id: string;
  name: string;
  createdAt: string;
  options: ProcessingOptions;
}

export interface RecentFile {
  path: string;
  fileName: string;
  isVideo: boolean;
  openedAt: number;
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

export interface AudioDiagnosis {
  qualityScore: number;
  estimatedSnrDb: number;
  singleChannelMic: boolean;
  activeChannel: "L" | "R" | null;
  hasClipping: boolean;
  suggestedPreset: StudioPreset;
  issues: string[];
}

export interface MediaInspection {
  sessionId: string;
  path: string;
  fileName: string;
  isVideo: boolean;
  previewWavPath: string;
  stats: AudioStats;
  diagnosis: AudioDiagnosis;
  waveform: number[];
}

export interface ProcessResponse {
  sessionId: string;
  studioWavPath: string;
  studioPreviewPath: string;
  beforeStats: AudioStats;
  afterStats: AudioStats;
  beforeDiagnosis: AudioDiagnosis;
  afterDiagnosis: AudioDiagnosis;
  beforeWaveform: number[];
  afterWaveform: number[];
  appliedGainDb: number;
  isPreviewSegment: boolean;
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

export interface WatchFolderStatus {
  active: boolean;
  inputDir: string | null;
  outputDir: string | null;
  format: string;
  processedCount: number;
}

export interface WatchFolderEvent {
  fileName: string;
  outputPath: string | null;
  ok: boolean;
  error: string | null;
  afterLufs: number | null;
  timestamp: number;
}

export interface UpdateInfo {
  currentVersion: string;
  latestVersion: string;
  releaseUrl: string;
  hasUpdate: boolean;
  checkedAt: number;
}
