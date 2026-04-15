"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.InboxWatcher = void 0;
const promises_1 = __importDefault(require("node:fs/promises"));
const node_path_1 = __importDefault(require("node:path"));
const chokidar_1 = __importDefault(require("chokidar"));
const fs_utils_1 = require("./fs-utils");
class InboxWatcher {
    watcher;
    logger;
    queue;
    inboxPath;
    stabilityCheckMs;
    stabilityPassesRequired;
    constructor(options) {
        this.inboxPath = options.inboxPath;
        this.logger = options.logger;
        this.queue = options.queue;
        this.stabilityCheckMs = options.stabilityCheckMs;
        this.stabilityPassesRequired = options.stabilityPassesRequired;
        this.watcher = chokidar_1.default.watch(this.inboxPath, {
            ignoreInitial: true,
            persistent: true,
            depth: 10,
            usePolling: true,
            interval: 2000,
            binaryInterval: 2000,
            awaitWriteFinish: false,
        });
    }
    async start() {
        this.watcher.on("add", (filePath) => {
            void this.handleCandidate(filePath, "watcher:add");
        });
        this.watcher.on("error", (error) => {
            this.logger.error({ err: error }, "Inbox watcher error.");
        });
        await this.scanExistingInbox();
        this.logger.info({ inboxPath: this.inboxPath }, "Inbox watcher started.");
    }
    async stop() {
        await this.watcher.close();
    }
    async scanExistingInbox() {
        const pendingDirectories = [this.inboxPath];
        while (pendingDirectories.length > 0) {
            const currentDirectory = pendingDirectories.shift();
            if (!currentDirectory) {
                continue;
            }
            const entries = await promises_1.default.readdir(currentDirectory, { withFileTypes: true });
            for (const entry of entries) {
                const entryPath = node_path_1.default.join(currentDirectory, entry.name);
                if (entry.isDirectory()) {
                    pendingDirectories.push(entryPath);
                    continue;
                }
                if (entry.isFile()) {
                    await this.handleCandidate(entryPath, "startup:scan");
                }
            }
        }
    }
    async handleCandidate(filePath, source) {
        if (!(0, fs_utils_1.isSupportedAudioFile)(filePath)) {
            this.logger.debug({ sourcePath: filePath, source }, "Ignoring unsupported file.");
            return;
        }
        try {
            await (0, fs_utils_1.waitForStableFile)(filePath, {
                intervalMs: this.stabilityCheckMs,
                passesRequired: this.stabilityPassesRequired,
                timeoutMs: Math.max(this.stabilityCheckMs * this.stabilityPassesRequired * 20, 60_000),
            });
            this.queue.enqueue(filePath);
            this.logger.info({
                sourcePath: filePath,
                source,
                queueDepth: this.queue.size,
            }, "Stable inbox file accepted for queueing.");
        }
        catch (error) {
            this.logger.error({
                err: error,
                sourcePath: filePath,
                source,
            }, "Failed to stabilize inbox file before queueing.");
        }
    }
}
exports.InboxWatcher = InboxWatcher;
