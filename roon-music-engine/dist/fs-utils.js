"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.isSupportedAudioFile = isSupportedAudioFile;
exports.waitForStableFile = waitForStableFile;
const promises_1 = __importDefault(require("node:fs/promises"));
const node_path_1 = __importDefault(require("node:path"));
const config_1 = require("./config");
function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
function isSupportedAudioFile(filePath) {
    const fileName = node_path_1.default.basename(filePath);
    if (fileName.startsWith(".") || fileName.startsWith("._")) {
        return false;
    }
    return config_1.SUPPORTED_AUDIO_EXTENSIONS.has(node_path_1.default.extname(fileName).toLowerCase());
}
async function waitForStableFile(filePath, options) {
    const startedAt = Date.now();
    let consecutiveStablePasses = 0;
    let lastSignature = "";
    while (Date.now() - startedAt < options.timeoutMs) {
        const stat = await promises_1.default.stat(filePath);
        const nextSignature = `${stat.size}:${stat.mtimeMs}`;
        if (nextSignature === lastSignature) {
            consecutiveStablePasses += 1;
            if (consecutiveStablePasses >= options.passesRequired) {
                return;
            }
        }
        else {
            consecutiveStablePasses = 0;
            lastSignature = nextSignature;
        }
        await sleep(options.intervalMs);
    }
    throw new Error(`Timed out waiting for file copy to stabilize: ${filePath}`);
}
