"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SourceScanner = void 0;
const node_crypto_1 = __importDefault(require("node:crypto"));
const promises_1 = __importDefault(require("node:fs/promises"));
const node_path_1 = __importDefault(require("node:path"));
const music_metadata_1 = require("music-metadata");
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
function shouldSkipDirectory(directoryPath) {
    const name = node_path_1.default.basename(directoryPath).toLowerCase();
    return (SKIPPED_DIRECTORY_NAMES.has(name) ||
        name.endsWith(".musiclibrary") ||
        name.endsWith("_data"));
}
function isSourceAudioFile(filePath) {
    const fileName = node_path_1.default.basename(filePath);
    if (fileName.startsWith(".") || fileName.startsWith("._")) {
        return false;
    }
    return SOURCE_AUDIO_EXTENSIONS.has(node_path_1.default.extname(fileName).toLowerCase());
}
function normalizedNullableText(value) {
    if (!value) {
        return null;
    }
    const normalized = value.trim();
    return normalized.length > 0 ? normalized : null;
}
function hasPlaceholderValue(value) {
    return value ? PLACEHOLDER_VALUES.has(value.trim().toLowerCase()) : false;
}
async function computeQuickHash(filePath, sizeBytes) {
    const handle = await promises_1.default.open(filePath, "r");
    try {
        const hash = node_crypto_1.default.createHash("sha256");
        if (sizeBytes <= HASH_CHUNK_BYTES * 2) {
            const buffer = Buffer.alloc(sizeBytes);
            await handle.read(buffer, 0, sizeBytes, 0);
            hash.update(buffer);
        }
        else {
            const head = Buffer.alloc(HASH_CHUNK_BYTES);
            const tail = Buffer.alloc(HASH_CHUNK_BYTES);
            await handle.read(head, 0, HASH_CHUNK_BYTES, 0);
            await handle.read(tail, 0, HASH_CHUNK_BYTES, sizeBytes - HASH_CHUNK_BYTES);
            hash.update(head);
            hash.update(tail);
        }
        hash.update(String(sizeBytes));
        return hash.digest("hex");
    }
    finally {
        await handle.close();
    }
}
async function computeContentSha256(filePath) {
    const handle = await promises_1.default.open(filePath, "r");
    try {
        const hash = node_crypto_1.default.createHash("sha256");
        const buffer = Buffer.alloc(1024 * 1024);
        while (true) {
            const { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
            if (bytesRead === 0) {
                break;
            }
            hash.update(buffer.subarray(0, bytesRead));
        }
        return hash.digest("hex");
    }
    finally {
        await handle.close();
    }
}
function buildMetadataIssues(record) {
    const issues = [];
    if (!record.artist) {
        issues.push("missing-artist");
    }
    else if (hasPlaceholderValue(record.artist)) {
        issues.push("placeholder-artist");
    }
    if (!record.album) {
        issues.push("missing-album");
    }
    else if (hasPlaceholderValue(record.album)) {
        issues.push("placeholder-album");
    }
    if (!record.title) {
        issues.push("missing-title");
    }
    else if (hasPlaceholderValue(record.title)) {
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
async function walkAudioFiles(root) {
    const stack = [root];
    const audioPaths = [];
    let filesSeen = 0;
    while (stack.length > 0) {
        const currentPath = stack.pop();
        if (!currentPath) {
            continue;
        }
        let entries;
        try {
            entries = await promises_1.default.readdir(currentPath, { withFileTypes: true });
        }
        catch {
            continue;
        }
        for (const entry of entries) {
            const entryPath = node_path_1.default.join(currentPath, entry.name);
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
async function inspectAudioFile(filePath, sourceRoot, logger) {
    const stat = await promises_1.default.stat(filePath);
    const relativePath = node_path_1.default.relative(sourceRoot, filePath);
    const fileName = node_path_1.default.basename(filePath);
    const extension = node_path_1.default.extname(fileName).toLowerCase();
    const quickHash = await computeQuickHash(filePath, stat.size);
    let parseError = null;
    let container = null;
    let codec = null;
    let sampleRate = null;
    let bitsPerSample = null;
    let bitrate = null;
    let durationSeconds = null;
    let artist = null;
    let albumArtist = null;
    let album = null;
    let title = null;
    let genre = null;
    let year = null;
    let trackNumber = null;
    let diskNumber = null;
    let hasArtwork = false;
    try {
        const metadata = await (0, music_metadata_1.parseFile)(filePath, {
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
    }
    catch (error) {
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
function groupByQuickHash(records) {
    const groups = new Map();
    for (const record of records) {
        const key = `${record.sizeBytes}:${record.quickHash}`;
        const existing = groups.get(key);
        if (existing) {
            existing.push(record);
        }
        else {
            groups.set(key, [record]);
        }
    }
    return Array.from(groups.values()).filter((group) => group.length > 1);
}
async function resolveExactDuplicates(records, logger) {
    const duplicateGroups = [];
    const quickGroups = groupByQuickHash(records);
    for (const group of quickGroups) {
        const exactGroups = new Map();
        for (const record of group) {
            if (!record.contentSha256) {
                record.contentSha256 = await computeContentSha256(record.filePath);
            }
            const existing = exactGroups.get(record.contentSha256);
            if (existing) {
                existing.push(record);
            }
            else {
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
            logger.info({
                sha256,
                fileCount: exactMatches.length,
            }, "Detected exact duplicate audio files.");
        }
    }
    return duplicateGroups;
}
function createSummary(reportPath, records, duplicateGroups) {
    return {
        filesSeen: records.length,
        audioFiles: records.length,
        exactDuplicateGroups: duplicateGroups.length,
        exactDuplicateFiles: duplicateGroups.reduce((count, group) => count + group.files.length, 0),
        metadataIssueFiles: records.filter((record) => record.metadataIssues.length > 0).length,
        reportPath,
    };
}
class SourceScanner {
    config;
    database;
    logger;
    constructor(config, database, logger) {
        this.config = config;
        this.database = database;
        this.logger = logger;
    }
    async run() {
        const scannedRoots = this.config.sourceLibraryRoots;
        if (scannedRoots.length === 0) {
            throw new Error("No SOURCE_LIBRARY_ROOTS configured for source scanning.");
        }
        this.database.initializeSourceInventory();
        const runId = this.database.createSourceScanRun(scannedRoots);
        const records = [];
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
        const reportPath = node_path_1.default.join(this.config.paths.dbDir, "source-scan-latest.json");
        const summary = createSummary(reportPath, records, duplicateGroups);
        await promises_1.default.writeFile(reportPath, JSON.stringify({
            runId,
            scannedRoots,
            filesSeen,
            audioFiles: records.length,
            metadataIssueFiles: summary.metadataIssueFiles,
            exactDuplicateGroups: summary.exactDuplicateGroups,
            exactDuplicateFiles: summary.exactDuplicateFiles,
            duplicateGroups,
            sampleRecords: records.slice(0, 20),
        }, null, 2));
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
exports.SourceScanner = SourceScanner;
