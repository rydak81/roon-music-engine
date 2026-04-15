"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FileQueue = void 0;
class FileQueue {
    concurrency;
    logger;
    handler;
    pending = [];
    enqueued = new Set();
    activeCount = 0;
    constructor(concurrency, logger, handler) {
        this.concurrency = concurrency;
        this.logger = logger;
        this.handler = handler;
    }
    enqueue(filePath) {
        if (this.enqueued.has(filePath)) {
            this.logger.debug({ sourcePath: filePath }, "Skipping duplicate enqueue request.");
            return;
        }
        this.pending.push(filePath);
        this.enqueued.add(filePath);
        this.logger.debug({ sourcePath: filePath }, "Accepted file into in-memory queue.");
        this.drain();
    }
    get size() {
        return this.pending.length;
    }
    drain() {
        while (this.activeCount < this.concurrency && this.pending.length > 0) {
            const nextPath = this.pending.shift();
            if (!nextPath) {
                return;
            }
            this.activeCount += 1;
            void this.run(nextPath);
        }
    }
    async run(filePath) {
        try {
            await this.handler(filePath);
        }
        catch (error) {
            this.logger.error({
                err: error,
                sourcePath: filePath,
            }, "Queue handler failed for file.");
        }
        finally {
            this.activeCount -= 1;
            this.enqueued.delete(filePath);
            this.drain();
        }
    }
}
exports.FileQueue = FileQueue;
