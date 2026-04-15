import fs from "node:fs/promises";
import path from "node:path";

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

interface AuditSummary {
  root: string;
  directoriesScanned: number;
  filesScanned: number;
  audioFiles: number;
  audioByExtension: Record<string, number>;
  appleDoubleFiles: number;
  appleLibraryArtifacts: number;
  editingArtifacts: number;
  topLevelDirectories: Array<{
    path: string;
    directChildren: number;
  }>;
  sampleAudioFiles: string[];
  sampleArtifactFiles: string[];
}

function isAppleLibraryArtifact(name: string): boolean {
  return (
    name.endsWith(".musiclibrary") ||
    name.endsWith(".itl") ||
    name.endsWith(".itdb") ||
    name === "RDMusicLibrary.xml"
  );
}

function isEditingArtifact(filePath: string): boolean {
  const base = path.basename(filePath);
  return base.endsWith(".aup") || filePath.includes("_data/");
}

async function collectTopLevelDirectories(root: string): Promise<AuditSummary["topLevelDirectories"]> {
  const entries = await fs.readdir(root, { withFileTypes: true });
  const directories = entries.filter((entry) => entry.isDirectory());

  const results: AuditSummary["topLevelDirectories"] = [];

  for (const directory of directories) {
    const directoryPath = path.join(root, directory.name);
    const children = await fs.readdir(directoryPath);
    results.push({
      path: directoryPath,
      directChildren: children.length,
    });
  }

  return results.sort((left, right) => left.path.localeCompare(right.path));
}

async function main(): Promise<void> {
  const root = path.resolve(process.env.AUDIT_ROOT ?? process.env.MUSIC_DRIVE_ROOT ?? "/Volumes/X10 Pro/Music");
  const summary: AuditSummary = {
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
      entries = await fs.readdir(currentPath, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      const entryPath = path.join(currentPath, entry.name);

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

      const extension = path.extname(entry.name).toLowerCase();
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
