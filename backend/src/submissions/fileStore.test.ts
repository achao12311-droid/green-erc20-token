import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { FileSubmissionStore } from "./fileStore.ts";

test("a submission and its video survive a new store", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "eco-store-"));
  const file = path.join(dir, "submissions.sqlite");
  const video = path.join(dir, "clip.mp4");
  writeFileSync(video, Buffer.from("video-bytes"));
  const first = new FileSubmissionStore(file);
  const created = await first.create({
    wallet: "0x" + "ab".repeat(20),
    action: "RECYCLING",
    description: "sorted bottles",
    idempotencyKey: "same-key",
  });
  await first.rememberVideo(created.id, video);
  created.video = { contentType: "video/mp4", size: 11, sha256: "abc", complete: true };
  created.status = "uploaded";
  await first.save(created);
  await first.rememberFrames(created.id, ["ffff"]);
  const again = await first.create({
    wallet: created.wallet,
    action: "RECYCLING",
    description: "sorted bottles",
    idempotencyKey: "same-key",
  });
  assert.equal(again.id, created.id);

  const second = new FileSubmissionStore(file);
  const loaded = second.get(created.id);
  assert.equal(loaded?.status, "uploaded");
  assert.equal(loaded?.video?.sha256, "abc");
  assert.equal(second.priorFrameHashes("other").join(","), "ffff");
  assert.equal(second.videoPath(created.id)?.endsWith(".mp4"), true);
});
