"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createLogger = createLogger;
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const pino_1 = __importDefault(require("pino"));
function createLogger(logFilePath, level) {
    node_fs_1.default.mkdirSync(node_path_1.default.dirname(logFilePath), { recursive: true });
    const fileStream = pino_1.default.destination({
        dest: logFilePath,
        sync: true,
    });
    return (0, pino_1.default)({
        level,
        base: undefined,
        timestamp: pino_1.default.stdTimeFunctions.isoTime,
    }, pino_1.default.multistream([
        { stream: process.stdout },
        { stream: fileStream },
    ]));
}
