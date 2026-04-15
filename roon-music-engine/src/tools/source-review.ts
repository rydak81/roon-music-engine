import { loadConfig } from "../config";
import { ensureMusicDriveLayout } from "../folders";
import { generateSourceReview } from "../source-review";

async function main(): Promise<void> {
  const config = loadConfig();
  ensureMusicDriveLayout(config.paths);

  const result = await generateSourceReview(config);

  process.stdout.write(
    `${JSON.stringify(
      {
        jsonPath: result.jsonPath,
        markdownPath: result.markdownPath,
        filesReviewed: result.report.filesReviewed,
        duplicateGroups: result.report.duplicateGroups,
        metadataIssueFiles: result.report.metadataIssueFiles,
        canonicalByRoot: result.report.canonicalByRoot,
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
