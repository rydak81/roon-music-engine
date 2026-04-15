import { DatabaseSync } from "node:sqlite";

import type {
  JobStatus,
  QueuedFileRecord,
  SourceInventoryRecord,
  SourceScanRunSummary,
} from "./types";

export class MusicEngineDatabase {
  private readonly db: DatabaseSync;

  public constructor(databaseFile: string) {
    this.db = new DatabaseSync(databaseFile);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
  }

  public initialize(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS processing_jobs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source_path TEXT NOT NULL UNIQUE,
        file_name TEXT NOT NULL,
        extension TEXT NOT NULL,
        file_size_bytes INTEGER NOT NULL,
        status TEXT NOT NULL,
        last_error TEXT,
        library_path TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS track_registry (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        musicbrainz_recording_id TEXT,
        artist TEXT,
        album TEXT,
        title TEXT,
        library_path TEXT UNIQUE,
        quality_score REAL,
        format TEXT,
        sample_rate INTEGER,
        bit_depth INTEGER,
        bitrate INTEGER,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS processing_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        job_id INTEGER,
        level TEXT NOT NULL,
        message TEXT NOT NULL,
        context_json TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (job_id) REFERENCES processing_jobs(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_processing_jobs_status
        ON processing_jobs(status);

      CREATE INDEX IF NOT EXISTS idx_processing_events_job_id
        ON processing_events(job_id);
    `);
  }

  public initializeSourceInventory(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS source_scan_runs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        scanned_roots_json TEXT NOT NULL,
        files_seen INTEGER NOT NULL DEFAULT 0,
        audio_files INTEGER NOT NULL DEFAULT 0,
        exact_duplicate_groups INTEGER NOT NULL DEFAULT 0,
        exact_duplicate_files INTEGER NOT NULL DEFAULT 0,
        metadata_issue_files INTEGER NOT NULL DEFAULT 0,
        report_path TEXT,
        started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        completed_at TEXT
      );

      CREATE TABLE IF NOT EXISTS source_files (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source_root TEXT NOT NULL,
        file_path TEXT NOT NULL UNIQUE,
        relative_path TEXT NOT NULL,
        file_name TEXT NOT NULL,
        extension TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        modified_at TEXT NOT NULL,
        quick_hash TEXT NOT NULL,
        content_sha256 TEXT,
        container TEXT,
        codec TEXT,
        sample_rate INTEGER,
        bits_per_sample INTEGER,
        bitrate INTEGER,
        duration_seconds REAL,
        artist TEXT,
        album_artist TEXT,
        album TEXT,
        title TEXT,
        genre TEXT,
        year INTEGER,
        track_number INTEGER,
        disk_number INTEGER,
        has_artwork INTEGER NOT NULL DEFAULT 0,
        metadata_issues_json TEXT NOT NULL,
        parse_error TEXT,
        duplicate_group_key TEXT,
        last_scan_run_id INTEGER NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (last_scan_run_id) REFERENCES source_scan_runs(id)
      );

      CREATE INDEX IF NOT EXISTS idx_source_files_source_root
        ON source_files(source_root);

      CREATE INDEX IF NOT EXISTS idx_source_files_content_sha256
        ON source_files(content_sha256);

      CREATE INDEX IF NOT EXISTS idx_source_files_duplicate_group_key
        ON source_files(duplicate_group_key);
    `);
  }

  public upsertQueuedFile(record: QueuedFileRecord): number {
    const existing = this.db
      .prepare(
        `SELECT id
         FROM processing_jobs
         WHERE source_path = ?`,
      )
      .get(record.sourcePath) as { id: number } | undefined;

    if (existing) {
      this.db
        .prepare(
          `UPDATE processing_jobs
           SET file_name = ?,
               extension = ?,
               file_size_bytes = ?,
               status = 'queued',
               last_error = NULL,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`,
        )
        .run(record.fileName, record.extension, record.fileSizeBytes, existing.id);

      return existing.id;
    }

    const beforeInsert = this.db
      .prepare("SELECT last_insert_rowid() AS id")
      .get() as { id: number | bigint };

    this.db
      .prepare(
        `INSERT INTO processing_jobs (
           source_path,
           file_name,
           extension,
           file_size_bytes,
           status
         ) VALUES (
           ?,
           ?,
           ?,
           ?,
           'queued'
         )`,
      )
      .run(record.sourcePath, record.fileName, record.extension, record.fileSizeBytes);

    const afterInsert = this.db
      .prepare("SELECT last_insert_rowid() AS id")
      .get() as { id: number | bigint };

    if (afterInsert.id === beforeInsert.id) {
      throw new Error(`Failed to determine row id for queued file: ${record.sourcePath}`);
    }

    return Number(afterInsert.id);
  }

  public updateJobStatus(jobId: number, status: JobStatus, lastError?: string): void {
    this.db
      .prepare(
        `UPDATE processing_jobs
         SET status = ?,
             last_error = ?,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
      )
      .run(status, lastError ?? null, jobId);
  }

  public addEvent(jobId: number | null, level: string, message: string, context?: unknown): void {
    this.db
      .prepare(
        `INSERT INTO processing_events (
           job_id,
           level,
           message,
           context_json
         ) VALUES (
           ?,
           ?,
           ?,
           ?
         )`,
      )
      .run(jobId, level, message, context ? JSON.stringify(context) : null);
  }

  public close(): void {
    this.db.close();
  }

  public createSourceScanRun(scannedRoots: string[]): number {
    this.db
      .prepare(
        `INSERT INTO source_scan_runs (
           scanned_roots_json
         ) VALUES (?)`,
      )
      .run(JSON.stringify(scannedRoots));

    const row = this.db
      .prepare("SELECT last_insert_rowid() AS id")
      .get() as { id: number | bigint };

    return Number(row.id);
  }

  public replaceSourceFilesForRoots(
    sourceRoots: string[],
    runId: number,
    records: SourceInventoryRecord[],
  ): void {
    const deleteStatement = this.db.prepare(
      `DELETE FROM source_files
       WHERE source_root = ?`,
    );

    const insertStatement = this.db.prepare(
      `INSERT INTO source_files (
         source_root,
         file_path,
         relative_path,
         file_name,
         extension,
         size_bytes,
         modified_at,
         quick_hash,
         content_sha256,
         container,
         codec,
         sample_rate,
         bits_per_sample,
         bitrate,
         duration_seconds,
         artist,
         album_artist,
         album,
         title,
         genre,
         year,
         track_number,
         disk_number,
         has_artwork,
         metadata_issues_json,
         parse_error,
         duplicate_group_key,
         last_scan_run_id
       ) VALUES (
         ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
       )`,
    );

    this.db.exec("BEGIN");

    try {
      for (const sourceRoot of sourceRoots) {
        deleteStatement.run(sourceRoot);
      }

      for (const record of records) {
        insertStatement.run(
          record.sourceRoot,
          record.filePath,
          record.relativePath,
          record.fileName,
          record.extension,
          record.sizeBytes,
          record.modifiedAt,
          record.quickHash,
          record.contentSha256,
          record.container,
          record.codec,
          record.sampleRate,
          record.bitsPerSample,
          record.bitrate,
          record.durationSeconds,
          record.artist,
          record.albumArtist,
          record.album,
          record.title,
          record.genre,
          record.year,
          record.trackNumber,
          record.diskNumber,
          record.hasArtwork ? 1 : 0,
          JSON.stringify(record.metadataIssues),
          record.parseError,
          record.duplicateGroupKey,
          runId,
        );
      }

      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  public completeSourceScanRun(runId: number, summary: SourceScanRunSummary): void {
    this.db
      .prepare(
        `UPDATE source_scan_runs
         SET files_seen = ?,
             audio_files = ?,
             exact_duplicate_groups = ?,
             exact_duplicate_files = ?,
             metadata_issue_files = ?,
             report_path = ?,
             completed_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
      )
      .run(
        summary.filesSeen,
        summary.audioFiles,
        summary.exactDuplicateGroups,
        summary.exactDuplicateFiles,
        summary.metadataIssueFiles,
        summary.reportPath,
        runId,
      );
  }
}
