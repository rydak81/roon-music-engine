"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const config_1 = require("../config");
const folders_1 = require("../folders");
const import_executor_1 = require("../import-executor");
async function main() {
    const config = (0, config_1.loadConfig)();
    (0, folders_1.ensureMusicDriveLayout)(config.paths);
    const result = await (0, import_executor_1.executeImportPlan)(config);
    process.stdout.write(`${JSON.stringify({
        jsonPath: result.jsonPath,
        markdownPath: result.markdownPath,
        copiedCount: result.report.copiedCount,
        skippedManualReviewCount: result.report.skippedManualReviewCount,
        skippedIdenticalCount: result.report.skippedIdenticalCount,
        conflictCount: result.report.conflictCount,
    }, null, 2)}\n`);
}
void main().catch((error) => {
    const message = error instanceof Error ? error.stack ?? error.message : String(error);
    process.stderr.write(`${message}\n`);
    process.exit(1);
});
