import fs from "node:fs/promises";
import path from "node:path";
import chokidar, { type FSWatcher } from "chokidar";
import type { Logger } from "pino";

import { waitForStableFile, isSupportedAudioFile } from "./fs-utils";
import { FileQueue } from "./file-queue";

interface InboxWatcherOptions {
  inboxPath: string;
  stabilityCheckMs: number;
  stabilityPassesRequired: number;
  logger: Logger;
  queue: FileQueue;
}

export class InboxWatcher {
  private readonly watcher: FSWatcher;
  private readonly logger: Logger;
  private readonly queue: FileQueue;
  private readonly inboxPath: string;
  private readonly stabilityCheckMs: number;
  private readonly stabilityPassesRequired: number;

  public constructor(options: InboxWatcherOptions) {
    this.inboxPath = options.inboxPath;
    this.logger = options.logger;
    this.queue = options.queue;
    this.stabilityCheckMs = options.stabilityCheckMs;
    this.stabilityPassesRequired = options.stabilityPassesRequired;

    this.watcher = chokidar.watch(this.inboxPath, {
      ignoreInitial: true,
      persistent: true,
      depth: 10,
      usePolling: true,
      interval: 2000,
      binaryInterval: 2000,
      awaitWriteFinish: false,
    });
  }

  public async start(): Promise<void> {
    this.watcher.on("add", (filePath) => {
      void this.handleCandidate(filePath, "watcher:add");
    });

    this.watcher.on("error", (error) => {
      this.logger.error({ err: error }, "Inbox watcher error.");
    });

    await this.scanExistingInbox();

    this.logger.info({ inboxPath: this.inboxPath }, "Inbox watcher started.");
  }

  public async stop(): Promise<void> {
    await this.watcher.close();
  }

  private async scanExistingInbox(): Promise<void> {
    const pendingDirectories = [this.inboxPath];

    while (pendingDirectories.length > 0) {
      const currentDirectory = pendingDirectories.shift();
      if (!currentDirectory) {
        continue;
      }

      const entries = await fs.readdir(currentDirectory, { withFileTypes: true });

      for (const entry of entries) {
        const entryPath = path.join(currentDirectory, entry.name);

        if (entry.isDirectory()) {
          pendingDirectories.push(entryPath);
          continue;
        }

        if (entry.isFile()) {
          await this.handleCandidate(entryPath, "startup:scan");
        }
      }
    }
  }

  private async handleCandidate(filePath: string, source: string): Promise<void> {
    if (!isSupportedAudioFile(filePath)) {
      this.logger.debug({ sourcePath: filePath, source }, "Ignoring unsupported file.");
      return;
    }

    try {
      await waitForStableFile(filePath, {
        intervalMs: this.stabilityCheckMs,
        passesRequired: this.stabilityPassesRequired,
        timeoutMs: Math.max(this.stabilityCheckMs * this.stabilityPassesRequired * 20, 60_000),
      });

      this.queue.enqueue(filePath);
      this.logger.info(
        {
          sourcePath: filePath,
          source,
          queueDepth: this.queue.size,
        },
        "Stable inbox file accepted for queueing.",
      );
    } catch (error) {
      this.logger.error(
        {
          err: error,
          sourcePath: filePath,
          source,
        },
        "Failed to stabilize inbox file before queueing.",
      );
    }
  }
}
