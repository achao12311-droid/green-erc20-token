import { randomUUID } from "node:crypto";
import { MemoryStore, type ReviewRecord, type Submission, type SubmissionStatus, type VerificationResult, type VideoEvidence } from "./memoryStore.ts";

type PrismaLike = {
  user: { create: (args: unknown) => Promise<{ id: string }> };
  wallet: { findUnique: (args: unknown) => Promise<{ id: string; userId: string } | null>; create: (args: unknown) => Promise<{ id: string; userId: string }> };
  ecoAction: { upsert: (args: unknown) => Promise<{ id: string }> };
  submission: { upsert: (args: unknown) => Promise<Row>; findUnique: (args: unknown) => Promise<Row | null>; findMany: (args: unknown) => Promise<Row[]> };
  video: { upsert: (args: unknown) => Promise<unknown> };
  aIResult: { create: (args: unknown) => Promise<unknown> };
  review: { create: (args: unknown) => Promise<unknown> };
  $connect: () => Promise<void>;
  $disconnect: () => Promise<void>;
};

type Row = {
  id: string;
  description: string;
  status: string;
  idempotencyKey: string;
  createdAt: Date;
  user: { wallets: { address: string }[] };
  action: { code: string };
  video: { contentType: string; byteSize: bigint; sha256: string | null; objectKey: string } | null;
  aiResults: { output: unknown }[];
  reviews: { decision: string; reason: string | null; createdAt: Date; reviewer: { wallets: { address: string }[] } }[];
};

const CHAIN_ID = 11155111;

function statusFromDb(value: string): SubmissionStatus {
  const normalized = value.toLowerCase();
  if (normalized === "pending_review") return "pending_review";
  if (normalized === "uploaded" || normalized === "rejected" || normalized === "approved" || normalized === "draft") return normalized;
  return "draft";
}

function statusToDb(value: SubmissionStatus): string {
  return value.toUpperCase();
}

/// PostgreSQL store with the same calls as MemoryStore.
/// Tests keep injecting MemoryStore and never open this class.
export class PrismaSubmissionStore extends MemoryStore {
  private readonly db: PrismaLike;

  private constructor(db: PrismaLike) {
    super();
    this.db = db;
  }

  static async connect(): Promise<PrismaSubmissionStore> {
    const prisma = await import("@prisma/client");
    const db = new prisma.PrismaClient() as PrismaLike;
    await db.$connect();
    return new PrismaSubmissionStore(db);
  }

  override async create(input: { wallet: string; action: string; description: string; idempotencyKey: string }): Promise<Submission> {
    const wallet = input.wallet.toLowerCase();
    const userId = await this.userIdFor(wallet);
    const action = await this.db.ecoAction.upsert({
      where: { code: input.action },
      update: {},
      create: { code: input.action, title: input.action },
    });
    const row = await this.db.submission.upsert({
      where: { userId_idempotencyKey: { userId, idempotencyKey: input.idempotencyKey } },
      update: {},
      create: {
        id: randomUUID(),
        userId,
        actionId: action.id,
        description: input.description,
        idempotencyKey: input.idempotencyKey,
        chainId: CHAIN_ID,
        status: "DRAFT",
      },
      include: includeRow,
    });
    return toSubmission(row);
  }

  override async get(id: string): Promise<Submission | undefined> {
    const row = await this.db.submission.findUnique({ where: { id }, include: includeRow });
    return row ? toSubmission(row) : undefined;
  }

  override async list(wallet?: string): Promise<Submission[]> {
    const rows = await this.db.submission.findMany({
      where: wallet ? { user: { wallets: { some: { address: wallet.toLowerCase(), chainId: CHAIN_ID } } } } : undefined,
      include: includeRow,
      orderBy: { createdAt: "asc" },
    });
    return rows.map(toSubmission);
  }

  override async hasExactSha256Duplicate(submission: Submission): Promise<boolean> {
    const digest = submission.video?.sha256;
    if (!digest) return false;
    const rows = await this.list();
    return rows.some((other) => other.id !== submission.id && other.video?.sha256 === digest);
  }

  override async save(submission: Submission): Promise<Submission> {
    const userId = await this.userIdFor(submission.wallet);
    const action = await this.db.ecoAction.upsert({
      where: { code: submission.action },
      update: {},
      create: { code: submission.action, title: submission.action },
    });
    await this.db.submission.upsert({
      where: { id: submission.id },
      update: { status: statusToDb(submission.status), description: submission.description },
      create: {
        id: submission.id,
        userId,
        actionId: action.id,
        description: submission.description,
        idempotencyKey: submission.idempotencyKey,
        chainId: CHAIN_ID,
        status: statusToDb(submission.status),
      },
    });
    if (submission.video) {
      await this.db.video.upsert({
        where: { submissionId: submission.id },
        update: {
          contentType: submission.video.contentType,
          byteSize: submission.video.size,
          sha256: submission.video.sha256,
        },
        create: {
          submissionId: submission.id,
          objectKey: this.videoFiles.get(submission.id) || submission.id,
          contentType: submission.video.contentType,
          byteSize: submission.video.size,
          sha256: submission.video.sha256,
        },
      });
    }
    if (submission.verification) {
      await this.db.aIResult.create({
        data: {
          submissionId: submission.id,
          modelName: "clip-vit-base-patch32",
          modelVersion: "1",
          output: { verification: submission.verification, frameHashes: this.frameHashes.get(submission.id) || [] },
        },
      });
    }
    return submission;
  }

  override async rememberVideo(id: string, filePath: string): Promise<void> {
    this.videoFiles.set(id, filePath);
    await this.db.video.upsert({
      where: { submissionId: id },
      update: { objectKey: filePath },
      create: { submissionId: id, objectKey: filePath, contentType: "video/mp4", byteSize: 0 },
    });
  }

  override videoPath(id: string): string | undefined {
    return this.videoFiles.get(id);
  }

  private async userIdFor(wallet: string): Promise<string> {
    const existing = await this.db.wallet.findUnique({ where: { address_chainId: { address: wallet, chainId: CHAIN_ID } } });
    if (existing) return existing.userId;
    const user = await this.db.user.create({ data: {} });
    const created = await this.db.wallet.create({ data: { userId: user.id, address: wallet, chainId: CHAIN_ID } });
    return created.userId;
  }
}

const includeRow = {
  user: { include: { wallets: true } },
  action: true,
  video: true,
  aiResults: { orderBy: { createdAt: "desc" } },
  reviews: { include: { reviewer: { include: { wallets: true } } }, orderBy: { createdAt: "asc" } },
};

function toSubmission(row: Row): Submission {
  const latest = row.aiResults[0]?.output as { verification?: VerificationResult; frameHashes?: string[] } | undefined;
  const video: VideoEvidence | null = row.video
    ? {
        contentType: row.video.contentType,
        size: Number(row.video.byteSize),
        sha256: row.video.sha256 || "",
        complete: Boolean(row.video.sha256),
      }
    : null;
  const reviews: ReviewRecord[] = row.reviews.map((review) => ({
    reviewer: review.reviewer.wallets[0]?.address || "",
    decision: review.decision === "REJECTED" ? "rejected" : "approved",
    reason: review.reason,
    at: review.createdAt.toISOString(),
  }));
  return {
    id: row.id,
    wallet: row.user.wallets[0]?.address || "",
    action: row.action.code,
    description: row.description,
    status: statusFromDb(row.status),
    idempotencyKey: row.idempotencyKey,
    video,
    verification: latest?.verification || null,
    reviews,
    createdAt: row.createdAt.toISOString(),
  };
}
