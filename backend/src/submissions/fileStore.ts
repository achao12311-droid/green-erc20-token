import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { MemoryStore, type Submission } from "./memoryStore.ts";
import { pushState } from "./remoteState.ts";

type StoredRow = {
  payload: string;
  frames: string;
  video: Uint8Array | null;
};

/// SQLite copy of MemoryStore. Tests keep using MemoryStore.
export class FileSubmissionStore extends MemoryStore {
  private readonly db: DatabaseSync;
  private readonly videoDir: string;
  private readonly directory: string;

  constructor(file: string) {
    super();
    this.directory = path.dirname(file);
    mkdirSync(path.dirname(file), { recursive: true });
    this.videoDir = path.join(path.dirname(file), "videos");
    this.db = new DatabaseSync(file);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS submission (
        id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        frames TEXT NOT NULL DEFAULT '[]',
        video BLOB
      )
    `);
    const rows = this.db.prepare("SELECT payload, frames, video FROM submission").all() as StoredRow[];
    for (const row of rows) {
      const submission = JSON.parse(row.payload) as Submission;
      this.submissions.set(submission.id, submission);
      this.byKey.set(submission.wallet + ":" + submission.idempotencyKey, submission.id);
      const frames = JSON.parse(row.frames) as string[];
      if (frames.length > 0) this.frameHashes.set(submission.id, frames);
      if (row.video && submission.video) {
        mkdirSync(this.videoDir, { recursive: true });
        const extension = submission.video.contentType.includes("webm") ? "webm" : "mp4";
        const restored = path.join(this.videoDir, submission.id + "." + extension);
        writeFileSync(restored, row.video);
        this.videoFiles.set(submission.id, restored);
      }
    }
  }

  override async create(input: { wallet: string; action: string; description: string; idempotencyKey: string }): Promise<Submission> {
    const created = super.create(input);
    this.write(created);
    await this.sync();
    return created;
  }

  override async save(submission: Submission): Promise<Submission> {
    super.save(submission);
    this.write(submission);
    await this.sync();
    return submission;
  }

  override async rememberVideo(id: string, filePath: string): Promise<void> {
    super.rememberVideo(id, filePath);
    const found = this.submissions.get(id);
    if (found) this.write(found);
    await this.sync();
  }

  override async rememberFrames(id: string, hashes: string[]): Promise<void> {
    super.rememberFrames(id, hashes);
    const found = this.submissions.get(id);
    if (found) this.write(found);
    await this.sync();
  }

  private write(submission: Submission): void {
    const videoPath = this.videoFiles.get(submission.id);
    const video = videoPath ? readFileSync(videoPath) : null;
    const frames = JSON.stringify(this.frameHashes.get(submission.id) || []);
    this.db
      .prepare(
        `INSERT INTO submission (id, payload, frames, video) VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, frames = excluded.frames, video = excluded.video`,
      )
      .run(submission.id, JSON.stringify(submission), frames, video);
  }

  private async sync(): Promise<void> {
    if (process.env.STATE_SYNC === "1") await pushState(this.directory);
  }
}
