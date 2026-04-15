import fs from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import type { AppConfig } from "./types";

interface SourceFileRow {
  source_root: string;
  file_path: string;
  relative_path: string;
  file_name: string;
  extension: string;
  size_bytes: number;
  modified_at: string;
  container: string | null;
  codec: string | null;
  sample_rate: number | null;
  bits_per_sample: number | null;
  bitrate: number | null;
  duration_seconds: number | null;
  artist: string | null;
  album_artist: string | null;
  album: string | null;
  title: string | null;
  genre: string | null;
  year: number | null;
  track_number: number | null;
  disk_number: number | null;
  has_artwork: number;
  metadata_issues_json: string;
  duplicate_group_key: string | null;
}

interface ReviewedFile {
  sourceRoot: string;
  filePath: string;
  relativePath: string;
  fileName: string;
  extension: string;
  sizeBytes: number;
  modifiedAt: string;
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
  duplicateGroupKey: string | null;
}

interface DuplicateGroupReview {
  duplicateGroupKey: string;
  canonicalFile: string;
  canonicalReason: string;
  members: Array<{
    filePath: string;
    sourceRoot: string;
    score: number;
    metadataIssues: string[];
    hasArtwork: boolean;
    container: string | null;
    codec: string | null;
    sampleRate: number | null;
    bitsPerSample: number | null;
    bitrate: number | null;
  }>;
}

interface SourceReviewReport {
  generatedAt: string;
  sourceRoots: string[];
  filesReviewed: number;
  duplicateGroups: number;
  exactDuplicateFiles: number;
  metadataIssueFiles: number;
  issueCounts: Record<string, number>;
  canonicalByRoot: Record<string, number>;
  duplicateReviews: DuplicateGroupReview[];
  metadataHotspots: ReviewedFile[];
}

function parseIssues(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((value) => typeof value === "string") : [];
  } catch {
    return [];
  }
}

function mapRow(row: SourceFileRow): ReviewedFile {
  return {
    sourceRoot: row.source_root,
    filePath: row.file_path,
    relativePath: row.relative_path,
    fileName: row.file_name,
    extension: row.extension,
    sizeBytes: row.size_bytes,
    modifiedAt: row.modified_at,
    container: row.container,
    codec: row.codec,
    sampleRate: row.sample_rate,
    bitsPerSample: row.bits_per_sample,
    bitrate: row.bitrate,
    durationSeconds: row.duration_seconds,
    artist: row.artist,
    albumArtist: row.album_artist,
    album: row.album,
    title: row.title,
    genre: row.genre,
    year: row.year,
    trackNumber: row.track_number,
    diskNumber: row.disk_number,
    hasArtwork: row.has_artwork === 1,
    metadataIssues: parseIssues(row.metadata_issues_json),
    duplicateGroupKey: row.duplicate_group_key,
  };
}

function sourceRootPriority(sourceRoot: string): number {
  const normalized = sourceRoot.toLowerCase();

  if (normalized.includes("/volumes/x10 pro/music/hdtracks")) {
    return 100;
  }

  if (normalized.includes("/volumes/x10 pro/music/hi-res tracks")) {
    return 95;
  }

  if (normalized.includes("/volumes/x10 pro/music/music from imac")) {
    return 85;
  }

  if (normalized.includes("/volumes/seagat barracudassd/music/hdtracks")) {
    return 70;
  }

  if (normalized.includes("/volumes/seagat barracudassd/music/music")) {
    return 65;
  }

  if (normalized.includes("/volumes/seagat barracudassd/music/music from imac")) {
    return 55;
  }

  return 10;
}

function metadataCompletenessScore(file: ReviewedFile): number {
  let score = 0;

  score += file.artist ? 8 : 0;
  score += file.albumArtist ? 5 : 0;
  score += file.album ? 8 : 0;
  score += file.title ? 8 : 0;
  score += file.year ? 4 : 0;
  score += file.trackNumber ? 4 : 0;
  score += file.genre ? 2 : 0;
  score += file.hasArtwork ? 6 : 0;
  score -= file.metadataIssues.length * 2;

  return score;
}

function technicalQualityScore(file: ReviewedFile): number {
  let score = 0;

  score += Math.min(file.sampleRate ?? 0, 192000) / 1000;
  score += (file.bitsPerSample ?? 0) * 2;
  score += Math.min(file.bitrate ?? 0, 5000000) / 100000;

  if (file.codec?.toLowerCase().includes("alac")) {
    score += 8;
  }

  if (file.codec?.toLowerCase().includes("pcm")) {
    score += 10;
  }

  return score;
}

function candidateScore(file: ReviewedFile): number {
  return sourceRootPriority(file.sourceRoot) + metadataCompletenessScore(file) + technicalQualityScore(file);
}

function canonicalReason(file: ReviewedFile): string {
  const reasons: string[] = [];

  reasons.push(`preferred-root=${path.basename(file.sourceRoot)}`);

  if (file.bitsPerSample && file.sampleRate) {
    reasons.push(`quality=${file.bitsPerSample}-bit/${file.sampleRate}Hz`);
  } else if (file.bitrate) {
    reasons.push(`bitrate=${file.bitrate}`);
  }

  if (file.metadataIssues.length === 0) {
    reasons.push("metadata=complete");
  } else {
    reasons.push(`metadata-issues=${file.metadataIssues.length}`);
  }

  return reasons.join(", ");
}

function groupDuplicates(files: ReviewedFile[]): DuplicateGroupReview[] {
  const groups = new Map<string, ReviewedFile[]>();

  for (const file of files) {
    if (!file.duplicateGroupKey) {
      continue;
    }

    const existing = groups.get(file.duplicateGroupKey);
    if (existing) {
      existing.push(file);
    } else {
      groups.set(file.duplicateGroupKey, [file]);
    }
  }

  return Array.from(groups.entries())
    .map(([duplicateGroupKey, members]) => {
      const ranked = [...members]
        .map((file) => ({
          file,
          score: candidateScore(file),
        }))
        .sort((left, right) => right.score - left.score || left.file.filePath.localeCompare(right.file.filePath));

      const canonical = ranked[0];

      return {
        duplicateGroupKey,
        canonicalFile: canonical.file.filePath,
        canonicalReason: canonicalReason(canonical.file),
        members: ranked.map(({ file, score }) => ({
          filePath: file.filePath,
          sourceRoot: file.sourceRoot,
          score,
          metadataIssues: file.metadataIssues,
          hasArtwork: file.hasArtwork,
          container: file.container,
          codec: file.codec,
          sampleRate: file.sampleRate,
          bitsPerSample: file.bitsPerSample,
          bitrate: file.bitrate,
        })),
      };
    })
    .sort((left, right) => left.canonicalFile.localeCompare(right.canonicalFile));
}

function issueCounts(files: ReviewedFile[]): Record<string, number> {
  const counts = new Map<string, number>();

  for (const file of files) {
    for (const issue of file.metadataIssues) {
      counts.set(issue, (counts.get(issue) ?? 0) + 1);
    }
  }

  return Object.fromEntries(
    Array.from(counts.entries()).sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0])),
  );
}

function canonicalByRoot(reviews: DuplicateGroupReview[]): Record<string, number> {
  const counts = new Map<string, number>();

  for (const review of reviews) {
    const canonicalRoot = review.members[0]?.sourceRoot;
    if (!canonicalRoot) {
      continue;
    }

    counts.set(canonicalRoot, (counts.get(canonicalRoot) ?? 0) + 1);
  }

  return Object.fromEntries(Array.from(counts.entries()).sort((left, right) => right[1] - left[1]));
}

function createMarkdown(report: SourceReviewReport): string {
  const lines: string[] = [];

  lines.push("# Source Review");
  lines.push("");
  lines.push(`Generated: ${report.generatedAt}`);
  lines.push("");
  lines.push("## Summary");
  lines.push("");
  lines.push(`- Source roots reviewed: ${report.sourceRoots.length}`);
  lines.push(`- Files reviewed: ${report.filesReviewed}`);
  lines.push(`- Exact duplicate groups: ${report.duplicateGroups}`);
  lines.push(`- Exact duplicate files: ${report.exactDuplicateFiles}`);
  lines.push(`- Files with metadata issues: ${report.metadataIssueFiles}`);
  lines.push("");
  lines.push("## Canonical Root Preferences");
  lines.push("");

  for (const [root, count] of Object.entries(report.canonicalByRoot)) {
    lines.push(`- ${root}: ${count}`);
  }

  lines.push("");
  lines.push("## Top Metadata Issues");
  lines.push("");

  for (const [issue, count] of Object.entries(report.issueCounts).slice(0, 10)) {
    lines.push(`- ${issue}: ${count}`);
  }

  lines.push("");
  lines.push("## Duplicate Recommendations");
  lines.push("");

  for (const review of report.duplicateReviews.slice(0, 20)) {
    lines.push(`- Keep: ${review.canonicalFile}`);
    lines.push(`  Reason: ${review.canonicalReason}`);
    for (const member of review.members.slice(1)) {
      lines.push(`  Duplicate: ${member.filePath}`);
    }
  }

  lines.push("");
  lines.push("## Metadata Hotspots");
  lines.push("");

  for (const hotspot of report.metadataHotspots) {
    lines.push(`- ${hotspot.filePath}: ${hotspot.metadataIssues.join(", ")}`);
  }

  lines.push("");

  return lines.join("\n");
}

export async function generateSourceReview(config: AppConfig): Promise<{
  jsonPath: string;
  markdownPath: string;
  report: SourceReviewReport;
}> {
  const databaseFile = config.paths.dbFile;
  const db = new DatabaseSync(databaseFile);

  try {
    const rows = db
      .prepare(
        `SELECT
           source_root,
           file_path,
           relative_path,
           file_name,
           extension,
           size_bytes,
           modified_at,
           container,
           codec,
           sample_rate,
           bits_per_sample,
           bitrate,
           duration_seconds,
           artist,
           album_artist,
           album,
           title,
           genre,
           year,
           track_number,
           disk_number,
           has_artwork,
           metadata_issues_json,
           duplicate_group_key
         FROM source_files
         ORDER BY file_path`,
      )
      .all() as unknown as SourceFileRow[];

    const files = rows.map(mapRow);
    const duplicateReviews = groupDuplicates(files);
    const report: SourceReviewReport = {
      generatedAt: new Date().toISOString(),
      sourceRoots: [...new Set(files.map((file) => file.sourceRoot))],
      filesReviewed: files.length,
      duplicateGroups: duplicateReviews.length,
      exactDuplicateFiles: duplicateReviews.reduce((count, review) => count + review.members.length, 0),
      metadataIssueFiles: files.filter((file) => file.metadataIssues.length > 0).length,
      issueCounts: issueCounts(files),
      canonicalByRoot: canonicalByRoot(duplicateReviews),
      duplicateReviews,
      metadataHotspots: [...files]
        .filter((file) => file.metadataIssues.length > 0)
        .sort((left, right) => right.metadataIssues.length - left.metadataIssues.length || left.filePath.localeCompare(right.filePath))
        .slice(0, 20),
    };

    const jsonPath = path.join(config.paths.dbDir, "source-review-latest.json");
    const markdownPath = path.join(config.paths.dbDir, "source-review-latest.md");

    await fs.writeFile(jsonPath, JSON.stringify(report, null, 2));
    await fs.writeFile(markdownPath, createMarkdown(report));

    return {
      jsonPath,
      markdownPath,
      report,
    };
  } finally {
    db.close();
  }
}
