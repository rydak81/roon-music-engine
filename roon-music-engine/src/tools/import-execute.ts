import { loadConfig } from "../config";
import { ensureMusicDriveLayout } from "../folders";
import { executeImportPlan } from "../import-executor";

async function main(): Promise<void> {
  const config = loadConfig();
  ensureMusicDriveLayout(config.paths);

  const result = await executeImportPlan(config);

  process.stdout.write(
    `${JSON.stringify(
      {
        jsonPath: result.jsonPath,
        markdownPath: result.markdownPath,
        copiedCount: result.report.copiedCount,
        skippedManualReviewCount: result.report.skippedManualReviewCount,
        skippedIdenticalCount: result.report.skippedIdenticalCount,
        conflictCount: result.report.conflictCount,
      },
      null,
      2,
    )}\n`,
  );
}

void main().catch((error) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exit(1);
});
