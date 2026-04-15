"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const config_1 = require("../config");
const folders_1 = require("../folders");
const import_planner_1 = require("../import-planner");
async function main() {
    const config = (0, config_1.loadConfig)();
    (0, folders_1.ensureMusicDriveLayout)(config.paths);
    const result = await (0, import_planner_1.generateImportPlan)(config);
    process.stdout.write(`${JSON.stringify({
        jsonPath: result.jsonPath,
        markdownPath: result.markdownPath,
        totalCandidates: result.report.totalCandidates,
        importableCount: result.report.importableCount,
        manualReviewCount: result.report.manualReviewCount,
    }, null, 2)}\n`);
}
void main().catch((error) => {
    const message = error instanceof Error ? error.stack ?? error.message : String(error);
    process.stderr.write(`${message}\n`);
    process.exit(1);
});
