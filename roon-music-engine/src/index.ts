import path from "node:path";

import { loadConfig } from "./config";
import { MusicEngineDatabase } from "./db";
import { ensureMusicDriveLayout } from "./folders";
import { FileQueue } from "./file-queue";
import { InboxWatcher } from "./inbox-watcher";
import { IntakeService } from "./intake-service";
import { createLogger } from "./logger";

async function main(): Promise<void> {
  const config = loadConfig();

  ensureMusicDriveLayout(config.paths);

  const logger = createLogger(config.paths.logFile, config.logLevel);
  const database = new MusicEngineDatabase(config.paths.dbFile);
  database.initialize();

  const intakeService = new IntakeService(database, logger);
  const queue = new FileQueue(config.queueConcurrency, logger, async (filePath) => {
    await intakeService.registerQueuedFile(filePath);
  });

  const watcher = new InboxWatcher({
    inboxPath: config.paths.inbox,
    stabilityCheckMs: config.stabilityCheckMs,
    stabilityPassesRequired: config.stabilityPassesRequired,
    logger,
    queue,
  });

  logger.info(
    {
      driveRoot: config.paths.root,
      inboxPath: config.paths.inbox,
      libraryPath: config.paths.library,
      databaseFile: config.paths.dbFile,
      logFile: config.paths.logFile,
      queueConcurrency: config.queueConcurrency,
    },
    "Roon AI Music Engine bootstrap complete.",
  );

  await watcher.start();

  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, "Shutdown signal received.");
    await watcher.stop();
    database.close();
    process.exit(0);
  };

  process.on("SIGINT", () => {
    void shutdown("SIGINT");
  });

  process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
  });
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown bootstrap failure";
  const stack = error instanceof Error ? error.stack : undefined;

  process.stderr.write(
    `Roon AI Music Engine failed to start from ${path.resolve(process.cwd())}\n${message}\n${stack ?? ""}\n`,
  );
  process.exit(1);
});
