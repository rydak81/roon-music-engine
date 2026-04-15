import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

import type { AppConfig } from "./types";

interface ImportPlanItem {
  sourceFile: string;
  sourceRoot: string;
  duplicateGroupKey: string | null;
  action: "import" | "manual_review";
  reason: string;
  targetPath: string | null;
  metadataIssues: string[];
}

interface ImportPlanReport {
  generatedAt: string;
  totalCandidates: number;
  importableCount: number;
  manualReviewCount: number;
  importItems: ImportPlanItem[];
}

interface ImportExecutionItem {
  sourceFile: string;
  targetPath: string | null;
  status: "copied" | "skipped_manual_review" | "skipped_identical" | "conflict";
  reason: string;
}

interface ImportExecutionReport {
  generatedAt: string;
  planGeneratedAt: string;
  copiedCount: number;
  skippedManualReviewCount: number;
  skippedIdenticalCount: number;
  conflictCount: number;
  items: ImportExecutionItem[];
}

async function readJsonFile<T>(filePath: string): Promise<T> {
  const contents = await fs.readFile(filePath, "utf8");
  return JSON.parse(contents) as T;
}

async function sha256(filePath: string): Promise<string> {
  const handle = await fs.open(filePath, "r");

  try {
    const hash = crypto.createHash("sha256");
    const buffer = Buffer.alloc(1024 * 1024);

    while (true) {
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
      if (bytesRead === 0) {
        break;
      }

      hash.update(buffer.subarray(0, bytesRead));
    }

    return hash.digest("hex");
  } finally {
    await handle.close();
  }
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function copyWithParentDirectories(sourceFile: string, targetPath: string): Promise<void> {
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.copyFile(sourceFile, targetPath);
}

function toMarkdown(report: ImportExecutionReport): string {
  const lines: string[] = [];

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

export async function executeImportPlan(config: AppConfig): Promise<{
  jsonPath: string;
  markdownPath: string;
  report: ImportExecutionReport;
}> {
  const importPlanPath = path.join(config.paths.dbDir, "import-plan-latest.json");
  const plan = await readJsonFile<ImportPlanReport>(importPlanPath);

  const items: ImportExecutionItem[] = [];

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

  const report: ImportExecutionReport = {
    generatedAt: new Date().toISOString(),
    planGeneratedAt: plan.generatedAt,
    copiedCount: items.filter((item) => item.status === "copied").length,
    skippedManualReviewCount: items.filter((item) => item.status === "skipped_manual_review").length,
    skippedIdenticalCount: items.filter((item) => item.status === "skipped_identical").length,
    conflictCount: items.filter((item) => item.status === "conflict").length,
    items,
  };

  const jsonPath = path.join(config.paths.dbDir, "import-execution-latest.json");
  const markdownPath = path.join(config.paths.dbDir, "import-execution-latest.md");

  await fs.writeFile(jsonPath, JSON.stringify(report, null, 2));
  await fs.writeFile(markdownPath, toMarkdown(report));

  return {
    jsonPath,
    markdownPath,
    report,
  };
}
