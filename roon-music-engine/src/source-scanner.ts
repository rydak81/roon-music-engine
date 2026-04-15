import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

import { parseFile } from "music-metadata";
import type { Logger } from "pino";

import { MusicEngineDatabase } from "./db";
import type { AppConfig, SourceInventoryRecord, SourceScanRunSummary } from "./types";

const HASH_CHUNK_BYTES = 1024 * 1024;

const SOURCE_AUDIO_EXTENSIONS = new Set([
  ".flac",
  ".alac",
  ".aif",
  ".aiff",
  ".mp3",
  ".wav",
  ".aac",
  ".m4a",
]);

const SKIPPED_DIRECTORY_NAMES = new Set([
  ".localized",
  "album artwork",
  "automatically add to music.localized",
  "previous libraries.localized",
  "music library.musiclibrary",
  "com.apple.musickit",
  "not added.localized",
]);

const PLACEHOLDER_VALUES = new Set([
  "unknown artist",
  "unknown album",
  "unknown title",
  "unknown",
  "various artists",
]);

interface SourceScanResult {
  runId: number;
  scannedRoots: string[];
  filesSeen: number;
  audioFiles: number;
  duplicateGroups: Array<{
    sha256: string;
    files: string[];
  }>;
  metadataIssueCount: number;
  reportPath: string;
}

function shouldSkipDirectory(directoryPath: string): boolean {
  const name = path.basename(directoryPath).toLowerCase();
  return (
    SKIPPED_DIRECTORY_NAMES.has(name) ||
    name.endsWith(".musiclibrary") ||
    name.endsWith("_data")
  );
}

function isSourceAudioFile(filePath: string): boolean {
  const fileName = path.basename(filePath);

  if (fileName.startsWith(".") || fileName.startsWith("._")) {
    return false;
  }

  return SOURCE_AUDIO_EXTENSIONS.has(path.extname(fileName).toLowerCase());
}

function normalizedNullableText(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }

  const normalized = value.trim();
  return normalized.length > 0 ? normalized : null;
}

function hasPlaceholderValue(value: string | null): boolean {
  return value ? PLACEHOLDER_VALUES.has(value.trim().toLowerCase()) : false;
}

async function computeQuickHash(filePath: string, sizeBytes: number): Promise<string> {
  const handle = await fs.open(filePath, "r");

  try {
    const hash = crypto.createHash("sha256");

    if (sizeBytes <= HASH_CHUNK_BYTES * 2) {
      const buffer = Buffer.alloc(sizeBytes);
      await handle.read(buffer, 0, sizeBytes, 0);
      hash.update(buffer);
    } else {
      const head = Buffer.alloc(HASH_CHUNK_BYTES);
      const tail = Buffer.alloc(HASH_CHUNK_BYTES);

      await handle.read(head, 0, HASH_CHUNK_BYTES, 0);
      await handle.read(tail, 0, HASH_CHUNK_BYTES, sizeBytes - HASH_CHUNK_BYTES);

      hash.update(head);
      hash.update(tail);
    }

    hash.update(String(sizeBytes));

    return hash.digest("hex");
  } finally {
    await handle.close();
  }
}

async function computeContentSha256(filePath: string): Promise<string> {
  const handle = await fs.open(filePath, "r");

  try {
    const hash = crypto.createHash("sha256");
    const buffer = Buffer.alloc(1024 * 1024);

    while (true) {
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
      if (bytesRead === 0) {
        break;
      }

      hash.update(buffer.subarray(0, bytesRead));
    }

    return hash.digest("hex");
  } finally {
    await handle.close();
  }
}

function buildMetadataIssues(record: Partial<SourceInventoryRecord>): string[] {
  const issues: string[] = [];

  if (!record.artist) {
    issues.push("missing-artist");
  } else if (hasPlaceholderValue(record.artist)) {
    issues.push("placeholder-artist");
  }

  if (!record.album) {
    issues.push("missing-album");
  } else if (hasPlaceholderValue(record.album)) {
    issues.push("placeholder-album");
  }

  if (!record.title) {
    issues.push("missing-title");
  } else if (hasPlaceholderValue(record.title)) {
    issues.push("placeholder-title");
  }

  if (!record.trackNumber) {
    issues.push("missing-track-number");
  }

  if (!record.year) {
    issues.push("missing-year");
  }

  if (!record.hasArtwork) {
    issues.push("missing-artwork");
  }

  if (!record.albumArtist) {
    issues.push("missing-album-artist");
  }

  return issues;
}

async function walkAudioFiles(root: string): Promise<{ filesSeen: number; audioPaths: string[] }> {
  const stack = [root];
  const audioPaths: string[] = [];
  let filesSeen = 0;

  while (stack.length > 0) {
    const currentPath = stack.pop();
    if (!currentPath) {
      continue;
    }

    let entries;
    try {
      entries = await fs.readdir(currentPath, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      const entryPath = path.join(currentPath, entry.name);

      if (entry.isDirectory()) {
        if (!shouldSkipDirectory(entryPath)) {
          stack.push(entryPath);
        }
        continue;
      }

      if (!entry.isFile()) {
        continue;
      }

      filesSeen += 1;

      if (isSourceAudioFile(entryPath)) {
        audioPaths.push(entryPath);
      }
    }
  }

  return { filesSeen, audioPaths };
}

async function inspectAudioFile(
  filePath: string,
  sourceRoot: string,
  logger: Logger,
): Promise<SourceInventoryRecord> {
  const stat = await fs.stat(filePath);
  const relativePath = path.relative(sourceRoot, filePath);
  const fileName = path.basename(filePath);
  const extension = path.extname(fileName).toLowerCase();
  const quickHash = await computeQuickHash(filePath, stat.size);

  let parseError: string | null = null;
  let container: string | null = null;
  let codec: string | null = null;
  let sampleRate: number | null = null;
  let bitsPerSample: number | null = null;
  let bitrate: number | null = null;
  let durationSeconds: number | null = null;
  let artist: string | null = null;
  let albumArtist: string | null = null;
  let album: string | null = null;
  let title: string | null = null;
  let genre: string | null = null;
  let year: number | null = null;
  let trackNumber: number | null = null;
  let diskNumber: number | null = null;
  let hasArtwork = false;

  try {
    const metadata = await parseFile(filePath, {
      duration: true,
      skipPostHeaders: true,
    });

    container = normalizedNullableText(metadata.format.container);
    codec = normalizedNullableText(metadata.format.codec);
    sampleRate = metadata.format.sampleRate ?? null;
    bitsPerSample = metadata.format.bitsPerSample ?? null;
    bitrate = metadata.format.bitrate ? Math.round(metadata.format.bitrate) : null;
    durationSeconds = metadata.format.duration ? Number(metadata.format.duration.toFixed(3)) : null;

    artist = normalizedNullableText(metadata.common.artist);
    albumArtist = normalizedNullableText(metadata.common.albumartist);
    album = normalizedNullableText(metadata.common.album);
    title = normalizedNullableText(metadata.common.title);
    genre = metadata.common.genre?.length ? normalizedNullableText(metadata.common.genre[0]) : null;
    year = metadata.common.year ?? null;
    trackNumber = metadata.common.track.no ?? null;
    diskNumber = metadata.common.disk.no ?? null;
    hasArtwork = (metadata.common.picture?.length ?? 0) > 0;
  } catch (error) {
    parseError = error instanceof Error ? error.message : String(error);
    logger.warn({ sourcePath: filePath, parseError }, "Unable to parse embedded audio metadata.");
  }

  const metadataIssues = buildMetadataIssues({
    artist,
    albumArtist,
    album,
    title,
    year,
    trackNumber,
    hasArtwork,
  });

  if (parseError) {
    metadataIssues.push("parse-error");
  }

  return {
    sourceRoot,
    filePath,
    relativePath,
    fileName,
    extension,
    sizeBytes: stat.size,
    modifiedAt: stat.mtime.toISOString(),
    quickHash,
    contentSha256: null,
    container,
    codec,
    sampleRate,
    bitsPerSample,
    bitrate,
    durationSeconds,
    artist,
    albumArtist,
    album,
    title,
    genre,
    year,
    trackNumber,
    diskNumber,
    hasArtwork,
    metadataIssues,
    parseError,
    duplicateGroupKey: null,
  };
}

function groupByQuickHash(records: SourceInventoryRecord[]): SourceInventoryRecord[][] {
  const groups = new Map<string, SourceInventoryRecord[]>();

  for (const record of records) {
    const key = `${record.sizeBytes}:${record.quickHash}`;
    const existing = groups.get(key);
    if (existing) {
      existing.push(record);
    } else {
      groups.set(key, [record]);
    }
  }

  return Array.from(groups.values()).filter((group) => group.length > 1);
}

async function resolveExactDuplicates(
  records: SourceInventoryRecord[],
  logger: Logger,
): Promise<Array<{ sha256: string; files: string[] }>> {
  const duplicateGroups: Array<{ sha256: string; files: string[] }> = [];
  const quickGroups = groupByQuickHash(records);

  for (const group of quickGroups) {
    const exactGroups = new Map<string, SourceInventoryRecord[]>();

    for (const record of group) {
      if (!record.contentSha256) {
        record.contentSha256 = await computeContentSha256(record.filePath);
      }

      const existing = exactGroups.get(record.contentSha256);
      if (existing) {
        existing.push(record);
      } else {
        exactGroups.set(record.contentSha256, [record]);
      }
    }

    for (const [sha256, exactMatches] of exactGroups.entries()) {
      if (exactMatches.length < 2) {
        continue;
      }

      for (const record of exactMatches) {
        record.duplicateGroupKey = sha256;
      }

      duplicateGroups.push({
        sha256,
        files: exactMatches.map((record) => record.filePath),
      });

      logger.info(
        {
          sha256,
          fileCount: exactMatches.length,
        },
        "Detected exact duplicate audio files.",
      );
    }
  }

  return duplicateGroups;
}

function createSummary(
  reportPath: string,
  records: SourceInventoryRecord[],
  duplicateGroups: Array<{ sha256: string; files: string[] }>,
): SourceScanRunSummary {
  return {
    filesSeen: records.length,
    audioFiles: records.length,
    exactDuplicateGroups: duplicateGroups.length,
    exactDuplicateFiles: duplicateGroups.reduce((count, group) => count + group.files.length, 0),
    metadataIssueFiles: records.filter((record) => record.metadataIssues.length > 0).length,
    reportPath,
  };
}

export class SourceScanner {
  public constructor(
    private readonly config: AppConfig,
    private readonly database: MusicEngineDatabase,
    private readonly logger: Logger,
  ) {}

  public async run(): Promise<SourceScanResult> {
    const scannedRoots = this.config.sourceLibraryRoots;
    if (scannedRoots.length === 0) {
      throw new Error("No SOURCE_LIBRARY_ROOTS configured for source scanning.");
    }

    this.database.initializeSourceInventory();

    const runId = this.database.createSourceScanRun(scannedRoots);
    const records: SourceInventoryRecord[] = [];
    let filesSeen = 0;

    for (const sourceRoot of scannedRoots) {
      this.logger.info({ sourceRoot }, "Scanning source library root.");
      const { filesSeen: rootFilesSeen, audioPaths } = await walkAudioFiles(sourceRoot);
      filesSeen += rootFilesSeen;

      for (const audioPath of audioPaths) {
        records.push(await inspectAudioFile(audioPath, sourceRoot, this.logger));
      }
    }

    const duplicateGroups = await resolveExactDuplicates(records, this.logger);
    const reportPath = path.join(this.config.paths.dbDir, "source-scan-latest.json");
    const summary = createSummary(reportPath, records, duplicateGroups);

    await fs.writeFile(
      reportPath,
      JSON.stringify(
        {
          runId,
          scannedRoots,
          filesSeen,
          audioFiles: records.length,
          metadataIssueFiles: summary.metadataIssueFiles,
          exactDuplicateGroups: summary.exactDuplicateGroups,
          exactDuplicateFiles: summary.exactDuplicateFiles,
          duplicateGroups,
          sampleRecords: records.slice(0, 20),
        },
        null,
        2,
      ),
    );

    this.database.replaceSourceFilesForRoots(scannedRoots, runId, records);
    this.database.completeSourceScanRun(runId, summary);

    return {
      runId,
      scannedRoots,
      filesSeen,
      audioFiles: records.length,
      duplicateGroups,
      metadataIssueCount: summary.metadataIssueFiles,
      reportPath,
    };
  }
}
