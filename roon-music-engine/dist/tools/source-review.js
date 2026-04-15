"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const config_1 = require("../config");
const folders_1 = require("../folders");
const source_review_1 = require("../source-review");
async function main() {
    const config = (0, config_1.loadConfig)();
    (0, folders_1.ensureMusicDriveLayout)(config.paths);
    const result = await (0, source_review_1.generateSourceReview)(config);
    process.stdout.write(`${JSON.stringify({
        jsonPath: result.jsonPath,
        markdownPath: result.markdownPath,
        filesReviewed: result.report.filesReviewed,
        duplicateGroups: result.report.duplicateGroups,
        metadataIssueFiles: result.report.metadataIssueFiles,
        canonicalByRoot: result.report.canonicalByRoot,
    }, null, 2)}\n`);
}
void main().catch((error) => {
    const message = error instanceof Error ? error.stack ?? error.message : String(error);
    process.stderr.write(`${message}\n`);
    process.exit(1);
});
