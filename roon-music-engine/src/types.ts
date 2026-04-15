export type JobStatus =
  | "queued"
  | "processing"
  | "completed"
  | "failed"
  | "quarantined"
  | "duplicate";

export interface MusicDrivePaths {
  root: string;
  library: string;
  inbox: string;
  quarantine: string;
  duplicates: string;
  dbDir: string;
  dbFile: string;
  logFile: string;
}

export interface AppConfig {
  logLevel: string;
  queueConcurrency: number;
  stabilityCheckMs: number;
  stabilityPassesRequired: number;
  musicBrainzUserAgent: string;
  openAiApiKey?: string;
  acoustIdApiKey?: string;
  sourceLibraryRoots: string[];
  paths: MusicDrivePaths;
}

export interface QueuedFileRecord {
  sourcePath: string;
  fileName: string;
  extension: string;
  fileSizeBytes: number;
}

export interface FileStabilityOptions {
  intervalMs: number;
  passesRequired: number;
  timeoutMs: number;
}

export interface SourceInventoryRecord {
  sourceRoot: string;
  filePath: string;
  relativePath: string;
  fileName: string;
  extension: string;
  sizeBytes: number;
  modifiedAt: string;
  quickHash: string;
  contentSha256: string | null;
  container: string | null;
  codec: string | null;
  sampleRate: number | null;
  bitsPerSample: number | null;
  bitrate: number | null;
  durationSeconds: number | null;
  artist: string | null;
  albumArtist: string | null;
  album: string | null;
  title: string | null;
  genre: string | null;
  year: number | null;
  trackNumber: number | null;
  diskNumber: number | null;
  hasArtwork: boolean;
  metadataIssues: string[];
  parseError: string | null;
  duplicateGroupKey: string | null;
}

export interface SourceScanRunSummary {
  filesSeen: number;
  audioFiles: number;
  exactDuplicateGroups: number;
  exactDuplicateFiles: number;
  metadataIssueFiles: number;
  reportPath: string;
}
