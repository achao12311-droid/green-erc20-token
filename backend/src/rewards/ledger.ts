import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export type RewardAuthorization = {
  id: string;
  submissionId: string;
  wallet: string;
  points: number;
  wei: string;
  policyVersion: number;
  status: "ready_for_attestation" | "minted";
  signature: string | null;
  txHash: string | null;
};

type StoredRow = { payload: string };

/// One submission can produce one attestation request.
/// The insert runs inside a SQLite transaction. This is not the PostgreSQL database.
export class RewardLedger {
  private readonly db: DatabaseSync;

  constructor(file = ":memory:") {
    if (file !== ":memory:") mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS reward_authorization (
        submission_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL
      )
    `);
  }

  authorize(record: RewardAuthorization): { record: RewardAuthorization; created: boolean } {
    const existing = this.read(record.submissionId);
    if (existing) return { record: existing, created: false };
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const raced = this.read(record.submissionId);
      if (raced) {
        this.db.exec("COMMIT");
        return { record: raced, created: false };
      }
      this.db
        .prepare("INSERT INTO reward_authorization (submission_id, payload) VALUES (?, ?)")
        .run(record.submissionId, JSON.stringify(record));
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      const saved = this.read(record.submissionId);
      if (saved) return { record: saved, created: false };
      throw error;
    }
    const stored = this.read(record.submissionId);
    if (!stored || stored.signature !== null) {
      throw new Error("reward_transaction_failed");
    }
    return { record: stored, created: true };
  }

  complete(submissionId: string, mint: { signature: string; txHash: string }): RewardAuthorization {
    const current = this.read(submissionId);
    if (!current) throw new Error("reward_missing");
    if (current.txHash) return current;
    const next: RewardAuthorization = { ...current, status: "minted", signature: mint.signature, txHash: mint.txHash };
    this.db.prepare("UPDATE reward_authorization SET payload = ? WHERE submission_id = ?").run(JSON.stringify(next), submissionId);
    return next;
  }

  listFor(wallet: string): RewardAuthorization[] {
    return this.all().filter((row) => row.wallet === wallet);
  }

  getById(id: string): RewardAuthorization | undefined {
    return this.all().find((row) => row.id === id);
  }

  private read(submissionId: string): RewardAuthorization | undefined {
    const row = this.db.prepare("SELECT payload FROM reward_authorization WHERE submission_id = ?").get(submissionId) as
      | StoredRow
      | undefined;
    return row ? (JSON.parse(row.payload) as RewardAuthorization) : undefined;
  }

  private all(): RewardAuthorization[] {
    const rows = this.db.prepare("SELECT payload FROM reward_authorization").all() as StoredRow[];
    return rows.map((row) => JSON.parse(row.payload) as RewardAuthorization);
  }
}
