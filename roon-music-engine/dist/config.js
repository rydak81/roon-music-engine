"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SUPPORTED_AUDIO_EXTENSIONS = void 0;
exports.loadConfig = loadConfig;
const node_path_1 = __importDefault(require("node:path"));
const dotenv_1 = __importDefault(require("dotenv"));
const zod_1 = require("zod");
dotenv_1.default.config();
const envSchema = zod_1.z.object({
    MUSIC_DRIVE_ROOT: zod_1.z.string().trim().min(1).default("/Volumes/X10 Pro/Music/Roon AI Engine"),
    SOURCE_LIBRARY_ROOTS: zod_1.z.string().trim().optional(),
    LOG_LEVEL: zod_1.z.string().trim().min(1).default("info"),
    QUEUE_CONCURRENCY: zod_1.z.coerce.number().int().positive().default(1),
    STABILITY_CHECK_MS: zod_1.z.coerce.number().int().positive().default(3000),
    STABILITY_PASSES_REQUIRED: zod_1.z.coerce.number().int().positive().default(2),
    MUSICBRAINZ_USER_AGENT: zod_1.z
        .string()
        .trim()
        .min(1)
        .default("RoonAIMusicEngine/0.1.0 (contact@example.com)"),
    OPENAI_API_KEY: zod_1.z.string().trim().optional(),
    ACOUSTID_API_KEY: zod_1.z.string().trim().optional(),
});
exports.SUPPORTED_AUDIO_EXTENSIONS = new Set([
    ".flac",
    ".alac",
    ".aif",
    ".aiff",
    ".mp3",
    ".wav",
    ".aac",
    ".m4a",
]);
function loadConfig() {
    const env = envSchema.parse(process.env);
    const root = node_path_1.default.resolve(env.MUSIC_DRIVE_ROOT);
    const sourceLibraryRoots = (env.SOURCE_LIBRARY_ROOTS ?? "")
        .split(",")
        .map((value) => value.trim())
        .filter((value) => value.length > 0)
        .map((value) => node_path_1.default.resolve(value));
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
            library: node_path_1.default.join(root, "Library"),
            inbox: node_path_1.default.join(root, "Inbox"),
            quarantine: node_path_1.default.join(root, "Quarantine"),
            duplicates: node_path_1.default.join(root, "Duplicates"),
            dbDir: node_path_1.default.join(root, ".musicdb"),
            dbFile: node_path_1.default.join(root, ".musicdb", "music-engine.sqlite"),
            logFile: node_path_1.default.join(root, ".musicdb", "processing.log"),
        },
    };
}
