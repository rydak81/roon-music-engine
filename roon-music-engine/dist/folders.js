"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ensureMusicDriveLayout = ensureMusicDriveLayout;
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
function assertVolumeMounted(rootPath) {
    if (!rootPath.startsWith("/Volumes/")) {
        return;
    }
    const segments = rootPath.split(node_path_1.default.sep).filter(Boolean);
    const mountPoint = node_path_1.default.join(node_path_1.default.sep, segments[0], segments[1] ?? "");
    if (!node_fs_1.default.existsSync(mountPoint)) {
        throw new Error(`Expected external volume mount point "${mountPoint}" to exist before writing under "${rootPath}".`);
    }
}
function ensureMusicDriveLayout(paths) {
    assertVolumeMounted(paths.root);
    for (const target of [
        paths.root,
        paths.library,
        paths.inbox,
        paths.quarantine,
        paths.duplicates,
        paths.dbDir,
    ]) {
        node_fs_1.default.mkdirSync(target, { recursive: true });
    }
}
