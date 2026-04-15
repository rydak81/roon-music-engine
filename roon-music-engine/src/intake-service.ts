import fs from "node:fs/promises";
import path from "node:path";
import type { Logger } from "pino";

import { MusicEngineDatabase } from "./db";

export class IntakeService {
  public constructor(
    private readonly database: MusicEngineDatabase,
    private readonly logger: Logger,
  ) {}

  public async registerQueuedFile(filePath: string): Promise<void> {
    const stat = await fs.stat(filePath);
    const fileName = path.basename(filePath);
    const jobId = this.database.upsertQueuedFile({
      sourcePath: filePath,
      fileName,
      extension: path.extname(fileName).toLowerCase(),
      fileSizeBytes: stat.size,
    });

    this.database.addEvent(jobId, "info", "File admitted to processing queue.", {
      sourcePath: filePath,
      fileSizeBytes: stat.size,
    });

    this.logger.info(
      {
        jobId,
        sourcePath: filePath,
        fileSizeBytes: stat.size,
      },
      "Queued file for downstream processing.",
    );
  }
}
