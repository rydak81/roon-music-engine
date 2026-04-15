"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.IntakeService = void 0;
const promises_1 = __importDefault(require("node:fs/promises"));
const node_path_1 = __importDefault(require("node:path"));
class IntakeService {
    database;
    logger;
    constructor(database, logger) {
        this.database = database;
        this.logger = logger;
    }
    async registerQueuedFile(filePath) {
        const stat = await promises_1.default.stat(filePath);
        const fileName = node_path_1.default.basename(filePath);
        const jobId = this.database.upsertQueuedFile({
            sourcePath: filePath,
            fileName,
            extension: node_path_1.default.extname(fileName).toLowerCase(),
            fileSizeBytes: stat.size,
        });
        this.database.addEvent(jobId, "info", "File admitted to processing queue.", {
            sourcePath: filePath,
            fileSizeBytes: stat.size,
        });
        this.logger.info({
            jobId,
            sourcePath: filePath,
            fileSizeBytes: stat.size,
        }, "Queued file for downstream processing.");
    }
}
exports.IntakeService = IntakeService;
