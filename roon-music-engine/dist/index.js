"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_path_1 = __importDefault(require("node:path"));
const config_1 = require("./config");
const db_1 = require("./db");
const folders_1 = require("./folders");
const file_queue_1 = require("./file-queue");
const inbox_watcher_1 = require("./inbox-watcher");
const intake_service_1 = require("./intake-service");
const logger_1 = require("./logger");
async function main() {
    const config = (0, config_1.loadConfig)();
    (0, folders_1.ensureMusicDriveLayout)(config.paths);
    const logger = (0, logger_1.createLogger)(config.paths.logFile, config.logLevel);
    const database = new db_1.MusicEngineDatabase(config.paths.dbFile);
    database.initialize();
    const intakeService = new intake_service_1.IntakeService(database, logger);
    const queue = new file_queue_1.FileQueue(config.queueConcurrency, logger, async (filePath) => {
        await intakeService.registerQueuedFile(filePath);
    });
    const watcher = new inbox_watcher_1.InboxWatcher({
        inboxPath: config.paths.inbox,
        stabilityCheckMs: config.stabilityCheckMs,
        stabilityPassesRequired: config.stabilityPassesRequired,
        logger,
        queue,
    });
    logger.info({
        driveRoot: config.paths.root,
        inboxPath: config.paths.inbox,
        libraryPath: config.paths.library,
        databaseFile: config.paths.dbFile,
        logFile: config.paths.logFile,
        queueConcurrency: config.queueConcurrency,
    }, "Roon AI Music Engine bootstrap complete.");
    await watcher.start();
    const shutdown = async (signal) => {
        logger.info({ signal }, "Shutdown signal received.");
        await watcher.stop();
        database.close();
        process.exit(0);
    };
    process.on("SIGINT", () => {
        void shutdown("SIGINT");
    });
    process.on("SIGTERM", () => {
        void shutdown("SIGTERM");
    });
}
void main().catch((error) => {
    const message = error instanceof Error ? error.message : "Unknown bootstrap failure";
    const stack = error instanceof Error ? error.stack : undefined;
    process.stderr.write(`Roon AI Music Engine failed to start from ${node_path_1.default.resolve(process.cwd())}\n${message}\n${stack ?? ""}\n`);
    process.exit(1);
});
