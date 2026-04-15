import fs from "node:fs";
import path from "node:path";
import pino, { type Logger } from "pino";

export function createLogger(logFilePath: string, level: string): Logger {
  fs.mkdirSync(path.dirname(logFilePath), { recursive: true });

  const fileStream = pino.destination({
    dest: logFilePath,
    sync: true,
  });

  return pino(
    {
      level,
      base: undefined,
      timestamp: pino.stdTimeFunctions.isoTime,
    },
    pino.multistream([
      { stream: process.stdout },
      { stream: fileStream },
    ]),
  );
}
