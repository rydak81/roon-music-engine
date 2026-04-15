"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateImportPlan = generateImportPlan;
const promises_1 = __importDefault(require("node:fs/promises"));
const node_path_1 = __importDefault(require("node:path"));
const node_sqlite_1 = require("node:sqlite");
function parseIssues(raw) {
    try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.filter((value) => typeof value === "string") : [];
    }
    catch {
        return [];
    }
}
function safeSegment(value) {
    return value
        .normalize("NFKD")
        .replace(/[\/\\:?*"<>|]/g, " - ")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/\.$/, "");
}
function inferAlbumArtist(row) {
    return row.album_artist?.trim() || row.artist?.trim() || null;
}
function trackPrefix(trackNumber) {
    if (!trackNumber || trackNumber < 1) {
        return "00";
    }
    return String(trackNumber).padStart(2, "0");
}
function buildTargetPath(config, row) {
    const albumArtist = inferAlbumArtist(row);
    const album = row.album?.trim() || null;
    const title = row.title?.trim() || null;
    if (!albumArtist || !album || !title) {
        return null;
    }
    return node_path_1.default.join(config.paths.library, safeSegment(albumArtist), safeSegment(album), `${trackPrefix(row.track_number)} - ${safeSegment(title)}${row.extension.toLowerCase()}`);
}
function importReason(row, targetPath) {
    const notes = [`target=${targetPath}`];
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
function manualReviewReason(row) {
    const missing = [];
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
function createMarkdown(report) {
    const lines = [];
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
async function readSourceReview(reviewPath) {
    const contents = await promises_1.default.readFile(reviewPath, "utf8");
    return JSON.parse(contents);
}
async function generateImportPlan(config) {
    const reviewPath = node_path_1.default.join(config.paths.dbDir, "source-review-latest.json");
    const review = await readSourceReview(reviewPath);
    const canonicalByDuplicateGroup = new Map(review.duplicateReviews.map((entry) => [entry.duplicateGroupKey, entry.canonicalFile]));
    const db = new node_sqlite_1.DatabaseSync(config.paths.dbFile);
    try {
        const rows = db
            .prepare(`SELECT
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
         ORDER BY file_path`)
            .all();
        const canonicalRows = rows.filter((row) => {
            if (!row.duplicate_group_key) {
                return true;
            }
            return canonicalByDuplicateGroup.get(row.duplicate_group_key) === row.file_path;
        });
        const importItems = canonicalRows.map((row) => {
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
        const report = {
            generatedAt: new Date().toISOString(),
            sourceRoots: [...new Set(canonicalRows.map((row) => row.source_root))],
            totalCandidates: importItems.length,
            importableCount: importItems.filter((item) => item.action === "import").length,
            manualReviewCount: importItems.filter((item) => item.action === "manual_review").length,
            duplicateCanonicalCount: importItems.filter((item) => item.duplicateGroupKey !== null).length,
            uniqueCanonicalCount: importItems.filter((item) => item.duplicateGroupKey === null).length,
            importItems,
        };
        const jsonPath = node_path_1.default.join(config.paths.dbDir, "import-plan-latest.json");
        const markdownPath = node_path_1.default.join(config.paths.dbDir, "import-plan-latest.md");
        await promises_1.default.writeFile(jsonPath, JSON.stringify(report, null, 2));
        await promises_1.default.writeFile(markdownPath, createMarkdown(report));
        return {
            jsonPath,
            markdownPath,
            report,
        };
    }
    finally {
        db.close();
    }
}
