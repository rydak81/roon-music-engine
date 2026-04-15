"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.executeImportPlan = executeImportPlan;
const node_crypto_1 = __importDefault(require("node:crypto"));
const promises_1 = __importDefault(require("node:fs/promises"));
const node_path_1 = __importDefault(require("node:path"));
async function readJsonFile(filePath) {
    const contents = await promises_1.default.readFile(filePath, "utf8");
    return JSON.parse(contents);
}
async function sha256(filePath) {
    const handle = await promises_1.default.open(filePath, "r");
    try {
        const hash = node_crypto_1.default.createHash("sha256");
        const buffer = Buffer.alloc(1024 * 1024);
        while (true) {
            const { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
            if (bytesRead === 0) {
                break;
            }
            hash.update(buffer.subarray(0, bytesRead));
        }
        return hash.digest("hex");
    }
    finally {
        await handle.close();
    }
}
async function pathExists(filePath) {
    try {
        await promises_1.default.access(filePath);
        return true;
    }
    catch {
        return false;
    }
}
async function copyWithParentDirectories(sourceFile, targetPath) {
    await promises_1.default.mkdir(node_path_1.default.dirname(targetPath), { recursive: true });
    await promises_1.default.copyFile(sourceFile, targetPath);
}
function toMarkdown(report) {
    const lines = [];
    lines.push("# Import Execution");
    lines.push("");
    lines.push(`Generated: ${report.generatedAt}`);
    lines.push(`Plan generated: ${report.planGeneratedAt}`);
    lines.push("");
    lines.push("## Summary");
    lines.push("");
    lines.push(`- Copied: ${report.copiedCount}`);
    lines.push(`- Skipped manual review: ${report.skippedManualReviewCount}`);
    lines.push(`- Skipped identical: ${report.skippedIdenticalCount}`);
    lines.push(`- Conflicts: ${report.conflictCount}`);
    lines.push("");
    lines.push("## Details");
    lines.push("");
    for (const item of report.items) {
        lines.push(`- ${item.status}: ${item.sourceFile}`);
        if (item.targetPath) {
            lines.push(`  Target: ${item.targetPath}`);
        }
        lines.push(`  Reason: ${item.reason}`);
    }
    lines.push("");
    return lines.join("\n");
}
async function executeImportPlan(config) {
    const importPlanPath = node_path_1.default.join(config.paths.dbDir, "import-plan-latest.json");
    const plan = await readJsonFile(importPlanPath);
    const items = [];
    for (const entry of plan.importItems) {
        if (entry.action === "manual_review" || !entry.targetPath) {
            items.push({
                sourceFile: entry.sourceFile,
                targetPath: entry.targetPath,
                status: "skipped_manual_review",
                reason: entry.reason,
            });
            continue;
        }
        const targetExists = await pathExists(entry.targetPath);
        if (!targetExists) {
            await copyWithParentDirectories(entry.sourceFile, entry.targetPath);
            items.push({
                sourceFile: entry.sourceFile,
                targetPath: entry.targetPath,
                status: "copied",
                reason: entry.reason,
            });
            continue;
        }
        const [sourceHash, targetHash] = await Promise.all([sha256(entry.sourceFile), sha256(entry.targetPath)]);
        if (sourceHash === targetHash) {
            items.push({
                sourceFile: entry.sourceFile,
                targetPath: entry.targetPath,
                status: "skipped_identical",
                reason: "target-already-exists-with-identical-content",
            });
            continue;
        }
        items.push({
            sourceFile: entry.sourceFile,
            targetPath: entry.targetPath,
            status: "conflict",
            reason: "target-exists-with-different-content",
        });
    }
    const report = {
        generatedAt: new Date().toISOString(),
        planGeneratedAt: plan.generatedAt,
        copiedCount: items.filter((item) => item.status === "copied").length,
        skippedManualReviewCount: items.filter((item) => item.status === "skipped_manual_review").length,
        skippedIdenticalCount: items.filter((item) => item.status === "skipped_identical").length,
        conflictCount: items.filter((item) => item.status === "conflict").length,
        items,
    };
    const jsonPath = node_path_1.default.join(config.paths.dbDir, "import-execution-latest.json");
    const markdownPath = node_path_1.default.join(config.paths.dbDir, "import-execution-latest.md");
    await promises_1.default.writeFile(jsonPath, JSON.stringify(report, null, 2));
    await promises_1.default.writeFile(markdownPath, toMarkdown(report));
    return {
        jsonPath,
        markdownPath,
        report,
    };
}
