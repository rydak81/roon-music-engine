"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const promises_1 = __importDefault(require("node:fs/promises"));
const node_path_1 = __importDefault(require("node:path"));
const AUDIO_EXTENSIONS = new Set([
    ".flac",
    ".wav",
    ".aiff",
    ".aif",
    ".m4a",
    ".mp3",
    ".aac",
    ".alac",
]);
function isAppleLibraryArtifact(name) {
    return (name.endsWith(".musiclibrary") ||
        name.endsWith(".itl") ||
        name.endsWith(".itdb") ||
        name === "RDMusicLibrary.xml");
}
function isEditingArtifact(filePath) {
    const base = node_path_1.default.basename(filePath);
    return base.endsWith(".aup") || filePath.includes("_data/");
}
async function collectTopLevelDirectories(root) {
    const entries = await promises_1.default.readdir(root, { withFileTypes: true });
    const directories = entries.filter((entry) => entry.isDirectory());
    const results = [];
    for (const directory of directories) {
        const directoryPath = node_path_1.default.join(root, directory.name);
        const children = await promises_1.default.readdir(directoryPath);
        results.push({
            path: directoryPath,
            directChildren: children.length,
        });
    }
    return results.sort((left, right) => left.path.localeCompare(right.path));
}
async function main() {
    const root = node_path_1.default.resolve(process.env.AUDIT_ROOT ?? process.env.MUSIC_DRIVE_ROOT ?? "/Volumes/X10 Pro/Music");
    const summary = {
        root,
        directoriesScanned: 0,
        filesScanned: 0,
        audioFiles: 0,
        audioByExtension: {},
        appleDoubleFiles: 0,
        appleLibraryArtifacts: 0,
        editingArtifacts: 0,
        topLevelDirectories: await collectTopLevelDirectories(root),
        sampleAudioFiles: [],
        sampleArtifactFiles: [],
    };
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
            if (isAppleLibraryArtifact(entry.name)) {
                summary.appleLibraryArtifacts += 1;
                if (summary.sampleArtifactFiles.length < 15) {
                    summary.sampleArtifactFiles.push(entryPath);
                }
            }
            if (isEditingArtifact(entryPath)) {
                summary.editingArtifacts += 1;
                if (summary.sampleArtifactFiles.length < 15) {
                    summary.sampleArtifactFiles.push(entryPath);
                }
            }
            const extension = node_path_1.default.extname(entry.name).toLowerCase();
            if (AUDIO_EXTENSIONS.has(extension)) {
                summary.audioFiles += 1;
                summary.audioByExtension[extension] = (summary.audioByExtension[extension] ?? 0) + 1;
                if (summary.sampleAudioFiles.length < 15) {
                    summary.sampleAudioFiles.push(entryPath);
                }
            }
        }
    }
    process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
}
void main().catch((error) => {
    const message = error instanceof Error ? error.stack ?? error.message : String(error);
    process.stderr.write(`${message}\n`);
    process.exit(1);
});
