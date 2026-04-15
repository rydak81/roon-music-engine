"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const promises_1 = __importDefault(require("node:fs/promises"));
const node_path_1 = __importDefault(require("node:path"));
const MUSIC_EXTENSIONS = new Set([
    ".flac",
    ".wav",
    ".aiff",
    ".aif",
    ".m4a",
    ".mp3",
    ".aac",
    ".alac",
]);
const VIDEO_EXTENSIONS = new Set([
    ".mkv",
    ".mp4",
    ".m4v",
    ".mov",
    ".avi",
    ".ts",
    ".m2ts",
    ".mpg",
    ".mpeg",
    ".wmv",
    ".iso",
]);
function isLibraryArtifact(name) {
    return (name.endsWith(".musiclibrary") ||
        name.endsWith(".tvlibrary") ||
        name.endsWith(".itl") ||
        name.endsWith(".itdb") ||
        name === "RDMusicLibrary.xml");
}
function isEditingArtifact(filePath) {
    const base = node_path_1.default.basename(filePath).toLowerCase();
    return (base.endsWith(".aup") ||
        filePath.includes("_data/") ||
        filePath.includes("/plex versions/") ||
        filePath.includes("/bdmv/") ||
        filePath.includes("/certificate/"));
}
async function pathExists(targetPath) {
    try {
        await promises_1.default.access(targetPath);
        return true;
    }
    catch {
        return false;
    }
}
async function auditRoot(root) {
    const exists = await pathExists(root);
    const summary = {
        root,
        exists,
        directoriesScanned: 0,
        filesScanned: 0,
        musicFiles: 0,
        videoFiles: 0,
        musicByExtension: {},
        videoByExtension: {},
        appleDoubleFiles: 0,
        libraryArtifacts: 0,
        editingArtifacts: 0,
        sampleMusicFiles: [],
        sampleVideoFiles: [],
        sampleArtifactFiles: [],
    };
    if (!exists) {
        return summary;
    }
    const stack = [root];
    while (stack.length > 0) {
        const currentPath = stack.pop();
        if (!currentPath) {
            continue;
        }
        summary.directoriesScanned += 1;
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
                stack.push(entryPath);
                continue;
            }
            if (!entry.isFile()) {
                continue;
            }
            summary.filesScanned += 1;
            if (entry.name.startsWith("._")) {
                summary.appleDoubleFiles += 1;
                if (summary.sampleArtifactFiles.length < 15) {
                    summary.sampleArtifactFiles.push(entryPath);
                }
                continue;
            }
            if (isLibraryArtifact(entry.name)) {
                summary.libraryArtifacts += 1;
                if (summary.sampleArtifactFiles.length < 15) {
                    summary.sampleArtifactFiles.push(entryPath);
                }
            }
            if (isEditingArtifact(entryPath.toLowerCase())) {
                summary.editingArtifacts += 1;
                if (summary.sampleArtifactFiles.length < 15) {
                    summary.sampleArtifactFiles.push(entryPath);
                }
            }
            const extension = node_path_1.default.extname(entry.name).toLowerCase();
            if (MUSIC_EXTENSIONS.has(extension)) {
                summary.musicFiles += 1;
                summary.musicByExtension[extension] = (summary.musicByExtension[extension] ?? 0) + 1;
                if (summary.sampleMusicFiles.length < 15) {
                    summary.sampleMusicFiles.push(entryPath);
                }
            }
            if (VIDEO_EXTENSIONS.has(extension)) {
                summary.videoFiles += 1;
                summary.videoByExtension[extension] = (summary.videoByExtension[extension] ?? 0) + 1;
                if (summary.sampleVideoFiles.length < 15) {
                    summary.sampleVideoFiles.push(entryPath);
                }
            }
        }
    }
    return summary;
}
async function main() {
    const roots = (process.env.MEDIA_AUDIT_ROOTS ?? "")
        .split(",")
        .map((value) => value.trim())
        .filter((value) => value.length > 0)
        .map((value) => node_path_1.default.resolve(value));
    if (roots.length === 0) {
        throw new Error("Set MEDIA_AUDIT_ROOTS to a comma-separated list of folders to audit.");
    }
    const summaries = [];
    for (const root of roots) {
        summaries.push(await auditRoot(root));
    }
    const output = {
        generatedAt: new Date().toISOString(),
        roots: summaries,
    };
    process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
}
void main().catch((error) => {
    const message = error instanceof Error ? error.stack ?? error.message : String(error);
    process.stderr.write(`${message}\n`);
    process.exit(1);
});
