import path from "node:path";
import dotenv from "dotenv";
import { z } from "zod";

import type { AppConfig } from "./types";

dotenv.config();

const envSchema = z.object({
  MUSIC_DRIVE_ROOT: z.string().trim().min(1).default("/Volumes/X10 Pro/Music/Roon AI Engine"),
  SOURCE_LIBRARY_ROOTS: z.string().trim().optional(),
  LOG_LEVEL: z.string().trim().min(1).default("info"),
  QUEUE_CONCURRENCY: z.coerce.number().int().positive().default(1),
  STABILITY_CHECK_MS: z.coerce.number().int().positive().default(3000),
  STABILITY_PASSES_REQUIRED: z.coerce.number().int().positive().default(2),
  MUSICBRAINZ_USER_AGENT: z
    .string()
    .trim()
    .min(1)
    .default("RoonAIMusicEngine/0.1.0 (contact@example.com)"),
  OPENAI_API_KEY: z.string().trim().optional(),
  ACOUSTID_API_KEY: z.string().trim().optional(),
});

export const SUPPORTED_AUDIO_EXTENSIONS = new Set([
  ".flac",
  ".alac",
  ".aif",
  ".aiff",
  ".mp3",
  ".wav",
  ".aac",
  ".m4a",
]);

export function loadConfig(): AppConfig {
  const env = envSchema.parse(process.env);
  const root = path.resolve(env.MUSIC_DRIVE_ROOT);
  const sourceLibraryRoots = (env.SOURCE_LIBRARY_ROOTS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter((value) => value.length > 0)
    .map((value) => path.resolve(value));

  return {
    logLevel: env.LOG_LEVEL,
    queueConcurrency: env.QUEUE_CONCURRENCY,
    stabilityCheckMs: env.STABILITY_CHECK_MS,
    stabilityPassesRequired: env.STABILITY_PASSES_REQUIRED,
    musicBrainzUserAgent: env.MUSICBRAINZ_USER_AGENT,
    openAiApiKey: env.OPENAI_API_KEY || undefined,
    acoustIdApiKey: env.ACOUSTID_API_KEY || undefined,
    sourceLibraryRoots,
    paths: {
      root,
      library: path.join(root, "Library"),
      inbox: path.join(root, "Inbox"),
      quarantine: path.join(root, "Quarantine"),
      duplicates: path.join(root, "Duplicates"),
      dbDir: path.join(root, ".musicdb"),
      dbFile: path.join(root, ".musicdb", "music-engine.sqlite"),
      logFile: path.join(root, ".musicdb", "processing.log"),
    },
  };
}
