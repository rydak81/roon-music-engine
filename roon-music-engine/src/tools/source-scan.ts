import { loadConfig } from "../config";
import { MusicEngineDatabase } from "../db";
import { ensureMusicDriveLayout } from "../folders";
import { createLogger } from "../logger";
import { SourceScanner } from "../source-scanner";

async function main(): Promise<void> {
  const config = loadConfig();
  ensureMusicDriveLayout(config.paths);

  const logger = createLogger(config.paths.logFile, config.logLevel);
  const database = new MusicEngineDatabase(config.paths.dbFile);
  database.initialize();

  try {
    const scanner = new SourceScanner(config, database, logger);
    const result = await scanner.run();
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } finally {
    database.close();
  }
}

void main().catch((error) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exit(1);
});
