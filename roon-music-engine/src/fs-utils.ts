import fs from "node:fs/promises";
import path from "node:path";

import { SUPPORTED_AUDIO_EXTENSIONS } from "./config";
import type { FileStabilityOptions } from "./types";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isSupportedAudioFile(filePath: string): boolean {
  const fileName = path.basename(filePath);

  if (fileName.startsWith(".") || fileName.startsWith("._")) {
    return false;
  }

  return SUPPORTED_AUDIO_EXTENSIONS.has(path.extname(fileName).toLowerCase());
}

export async function waitForStableFile(
  filePath: string,
  options: FileStabilityOptions,
): Promise<void> {
  const startedAt = Date.now();
  let consecutiveStablePasses = 0;
  let lastSignature = "";

  while (Date.now() - startedAt < options.timeoutMs) {
    const stat = await fs.stat(filePath);
    const nextSignature = `${stat.size}:${stat.mtimeMs}`;

    if (nextSignature === lastSignature) {
      consecutiveStablePasses += 1;
      if (consecutiveStablePasses >= options.passesRequired) {
        return;
      }
    } else {
      consecutiveStablePasses = 0;
      lastSignature = nextSignature;
    }

    await sleep(options.intervalMs);
  }

  throw new Error(`Timed out waiting for file copy to stabilize: ${filePath}`);
}
