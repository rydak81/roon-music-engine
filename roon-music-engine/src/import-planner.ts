import fs from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import type { AppConfig } from "./types";

interface SourceFilePlanRow {
  file_path: string;
  source_root: string;
  relative_path: string;
  extension: string;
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
  sample_rate: number | null;
  bits_per_sample: number | null;
  bitrate: number | null;
  codec: string | null;
  container: string | null;
}

interface SourceReviewJson {
  duplicateReviews: Array<{
    duplicateGroupKey: string;
    canonicalFile: string;
    canonicalReason: string;
  }>;
}

interface PlannedImportItem {
  sourceFile: string;
  sourceRoot: string;
  duplicateGroupKey: string | null;
  action: "import" | "manual_review";
  reason: string;
  targetPath: string | null;
  canonicalMetadata: {
    artist: string | null;
    albumArtist: string | null;
    album: string | null;
    title: string | null;
    genre: string | null;
    year: number | null;
    trackNumber: number | null;
    diskNumber: number | null;
    hasArtwork: boolean;
  };
  technicalSummary: {
    codec: string | null;
    container: string | null;
    sampleRate: number | null;
    bitsPerSample: number | null;
    bitrate: number | null;
  };
  metadataIssues: string[];
}

interface ImportPlanReport {
  generatedAt: string;
  sourceRoots: string[];
  totalCandidates: number;
  importableCount: number;
  manualReviewCount: number;
  duplicateCanonicalCount: number;
  uniqueCanonicalCount: number;
  importItems: PlannedImportItem[];
}

function parseIssues(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((value) => typeof value === "string") : [];
  } catch {
    return [];
  }
}

function safeSegment(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\/\\:?*"<>|]/g, " - ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.$/, "");
}

function inferAlbumArtist(row: SourceFilePlanRow): string | null {
  return row.album_artist?.trim() || row.artist?.trim() || null;
}

function trackPrefix(trackNumber: number | null): string {
  if (!trackNumber || trackNumber < 1) {
    return "00";
  }

  return String(trackNumber).padStart(2, "0");
}

function buildTargetPath(config: AppConfig, row: SourceFilePlanRow): string | null {
  const albumArtist = inferAlbumArtist(row);
  const album = row.album?.trim() || null;
  const title = row.title?.trim() || null;

  if (!albumArtist || !album || !title) {
    return null;
  }

  return path.join(
    config.paths.library,
    safeSegment(albumArtist),
    safeSegment(album),
    `${trackPrefix(row.track_number)} - ${safeSegment(title)}${row.extension.toLowerCase()}`,
  );
}

function importReason(row: SourceFilePlanRow, targetPath: string): string {
  const notes: string[] = [`target=${targetPath}`];

  if (!row.album_artist && row.artist) {
    notes.push("album-artist-inferred-from-artist");
  }

  if (!row.track_number) {
    notes.push("track-number-defaulted-to-00");
  }

  if (row.has_artwork !== 1) {
    notes.push("artwork-missing");
  }

  return notes.join(", ");
}

function manualReviewReason(row: SourceFilePlanRow): string {
  const missing: string[] = [];

  if (!inferAlbumArtist(row)) {
    missing.push("artist");
  }

  if (!row.album) {
    missing.push("album");
  }

  if (!row.title) {
    missing.push("title");
  }

  return missing.length > 0 ? `missing-core-metadata=${missing.join("+")}` : "manual-review-required";
}

function createMarkdown(report: ImportPlanReport): string {
  const lines: string[] = [];

  lines.push("# Import Plan");
  lines.push("");
  lines.push(`Generated: ${report.generatedAt}`);
  lines.push("");
  lines.push("## Summary");
  lines.push("");
  lines.push(`- Candidates: ${report.totalCandidates}`);
  lines.push(`- Importable now: ${report.importableCount}`);
  lines.push(`- Manual review required: ${report.manualReviewCount}`);
  lines.push(`- Duplicate canonical files: ${report.duplicateCanonicalCount}`);
  lines.push(`- Unique canonical files: ${report.uniqueCanonicalCount}`);
  lines.push("");
  lines.push("## Importable");
  lines.push("");

  for (const item of report.importItems.filter((entry) => entry.action === "import").slice(0, 50)) {
    lines.push(`- Import: ${item.sourceFile}`);
    lines.push(`  Target: ${item.targetPath}`);
    lines.push(`  Reason: ${item.reason}`);
  }

  lines.push("");
  lines.push("## Manual Review");
  lines.push("");

  for (const item of report.importItems.filter((entry) => entry.action === "manual_review").slice(0, 20)) {
    lines.push(`- Review: ${item.sourceFile}`);
    lines.push(`  Reason: ${item.reason}`);
    lines.push(`  Issues: ${item.metadataIssues.join(", ")}`);
  }

  lines.push("");

  return lines.join("\n");
}

async function readSourceReview(reviewPath: string): Promise<SourceReviewJson> {
  const contents = await fs.readFile(reviewPath, "utf8");
  return JSON.parse(contents) as SourceReviewJson;
}

export async function generateImportPlan(config: AppConfig): Promise<{
  jsonPath: string;
  markdownPath: string;
  report: ImportPlanReport;
}> {
  const reviewPath = path.join(config.paths.dbDir, "source-review-latest.json");
  const review = await readSourceReview(reviewPath);
  const canonicalByDuplicateGroup = new Map(
    review.duplicateReviews.map((entry) => [entry.duplicateGroupKey, entry.canonicalFile]),
  );

  const db = new DatabaseSync(config.paths.dbFile);

  try {
    const rows = db
      .prepare(
        `SELECT
           file_path,
           source_root,
           relative_path,
           extension,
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
           duplicate_group_key,
           sample_rate,
           bits_per_sample,
           bitrate,
           codec,
           container
         FROM source_files
         ORDER BY file_path`,
      )
      .all() as unknown as SourceFilePlanRow[];

    const canonicalRows = rows.filter((row) => {
      if (!row.duplicate_group_key) {
        return true;
      }

      return canonicalByDuplicateGroup.get(row.duplicate_group_key) === row.file_path;
    });

    const importItems: PlannedImportItem[] = canonicalRows.map((row) => {
      const targetPath = buildTargetPath(config, row);
      const metadataIssues = parseIssues(row.metadata_issues_json);

      if (!targetPath) {
        return {
          sourceFile: row.file_path,
          sourceRoot: row.source_root,
          duplicateGroupKey: row.duplicate_group_key,
          action: "manual_review",
          reason: manualReviewReason(row),
          targetPath: null,
          canonicalMetadata: {
            artist: row.artist,
            albumArtist: inferAlbumArtist(row),
            album: row.album,
            title: row.title,
            genre: row.genre,
            year: row.year,
            trackNumber: row.track_number,
            diskNumber: row.disk_number,
            hasArtwork: row.has_artwork === 1,
          },
          technicalSummary: {
            codec: row.codec,
            container: row.container,
            sampleRate: row.sample_rate,
            bitsPerSample: row.bits_per_sample,
            bitrate: row.bitrate,
          },
          metadataIssues,
        };
      }

      return {
        sourceFile: row.file_path,
        sourceRoot: row.source_root,
        duplicateGroupKey: row.duplicate_group_key,
        action: "import",
        reason: importReason(row, targetPath),
        targetPath,
        canonicalMetadata: {
          artist: row.artist,
          albumArtist: inferAlbumArtist(row),
          album: row.album,
          title: row.title,
          genre: row.genre,
          year: row.year,
          trackNumber: row.track_number,
          diskNumber: row.disk_number,
          hasArtwork: row.has_artwork === 1,
        },
        technicalSummary: {
          codec: row.codec,
          container: row.container,
          sampleRate: row.sample_rate,
          bitsPerSample: row.bits_per_sample,
          bitrate: row.bitrate,
        },
        metadataIssues,
      };
    });

    const report: ImportPlanReport = {
      generatedAt: new Date().toISOString(),
      sourceRoots: [...new Set(canonicalRows.map((row) => row.source_root))],
      totalCandidates: importItems.length,
      importableCount: importItems.filter((item) => item.action === "import").length,
      manualReviewCount: importItems.filter((item) => item.action === "manual_review").length,
      duplicateCanonicalCount: importItems.filter((item) => item.duplicateGroupKey !== null).length,
      uniqueCanonicalCount: importItems.filter((item) => item.duplicateGroupKey === null).length,
      importItems,
    };

    const jsonPath = path.join(config.paths.dbDir, "import-plan-latest.json");
    const markdownPath = path.join(config.paths.dbDir, "import-plan-latest.md");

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
