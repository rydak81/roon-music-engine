import type { Logger } from "pino";

type QueueHandler = (filePath: string) => Promise<void>;

export class FileQueue {
  private readonly pending: string[] = [];
  private readonly enqueued = new Set<string>();
  private activeCount = 0;

  public constructor(
    private readonly concurrency: number,
    private readonly logger: Logger,
    private readonly handler: QueueHandler,
  ) {}

  public enqueue(filePath: string): void {
    if (this.enqueued.has(filePath)) {
      this.logger.debug({ sourcePath: filePath }, "Skipping duplicate enqueue request.");
      return;
    }

    this.pending.push(filePath);
    this.enqueued.add(filePath);
    this.logger.debug({ sourcePath: filePath }, "Accepted file into in-memory queue.");
    this.drain();
  }

  public get size(): number {
    return this.pending.length;
  }

  private drain(): void {
    while (this.activeCount < this.concurrency && this.pending.length > 0) {
      const nextPath = this.pending.shift();
      if (!nextPath) {
        return;
      }

      this.activeCount += 1;
      void this.run(nextPath);
    }
  }

  private async run(filePath: string): Promise<void> {
    try {
      await this.handler(filePath);
    } catch (error) {
      this.logger.error(
        {
          err: error,
          sourcePath: filePath,
        },
        "Queue handler failed for file.",
      );
    } finally {
      this.activeCount -= 1;
      this.enqueued.delete(filePath);
      this.drain();
    }
  }
}
