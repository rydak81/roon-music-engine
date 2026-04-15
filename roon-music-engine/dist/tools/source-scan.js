"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const config_1 = require("../config");
const db_1 = require("../db");
const folders_1 = require("../folders");
const logger_1 = require("../logger");
const source_scanner_1 = require("../source-scanner");
async function main() {
    const config = (0, config_1.loadConfig)();
    (0, folders_1.ensureMusicDriveLayout)(config.paths);
    const logger = (0, logger_1.createLogger)(config.paths.logFile, config.logLevel);
    const database = new db_1.MusicEngineDatabase(config.paths.dbFile);
    database.initialize();
    try {
        const scanner = new source_scanner_1.SourceScanner(config, database, logger);
        const result = await scanner.run();
        process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    }
    finally {
        database.close();
    }
}
void main().catch((error) => {
    const message = error instanceof Error ? error.stack ?? error.message : String(error);
    process.stderr.write(`${message}\n`);
    process.exit(1);
});
