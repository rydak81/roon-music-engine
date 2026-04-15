import fs from "node:fs";
import path from "node:path";

import type { MusicDrivePaths } from "./types";

function assertVolumeMounted(rootPath: string): void {
  if (!rootPath.startsWith("/Volumes/")) {
    return;
  }

  const segments = rootPath.split(path.sep).filter(Boolean);
  const mountPoint = path.join(path.sep, segments[0], segments[1] ?? "");

  if (!fs.existsSync(mountPoint)) {
    throw new Error(
      `Expected external volume mount point "${mountPoint}" to exist before writing under "${rootPath}".`,
    );
  }
}

export function ensureMusicDriveLayout(paths: MusicDrivePaths): void {
  assertVolumeMounted(paths.root);

  for (const target of [
    paths.root,
    paths.library,
    paths.inbox,
    paths.quarantine,
    paths.duplicates,
    paths.dbDir,
  ]) {
    fs.mkdirSync(target, { recursive: true });
  }
}
