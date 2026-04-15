import { loadConfig } from "../config";
import { ensureMusicDriveLayout } from "../folders";
import { generateImportPlan } from "../import-planner";

async function main(): Promise<void> {
  const config = loadConfig();
  ensureMusicDriveLayout(config.paths);

  const result = await generateImportPlan(config);

  process.stdout.write(
    `${JSON.stringify(
      {
        jsonPath: result.jsonPath,
        markdownPath: result.markdownPath,
        totalCandidates: result.report.totalCandidates,
        importableCount: result.report.importableCount,
        manualReviewCount: result.report.manualReviewCount,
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
