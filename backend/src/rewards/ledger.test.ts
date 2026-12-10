import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { RewardLedger, type RewardAuthorization } from "./ledger.ts";

test("a submission can be authorized once", () => {
  const ledger = new RewardLedger();
  const first = authorization("submission-1");
  const again = { ...authorization("submission-1"), id: "different-id", wei: "1" };
  const created = ledger.authorize(first);
  const duplicate = ledger.authorize(again);
  assert.equal(created.created, true);
  assert.equal(duplicate.created, false);
  assert.equal(duplicate.record.id, first.id);
  assert.equal(duplicate.record.wei, first.wei);
  assert.equal(duplicate.record.signature, null);
  assert.equal(ledger.listFor(first.wallet).length, 1);
});

test("a completed mint is still the only signature after the ledger reopens", () => {
  const file = path.join(mkdtempSync(path.join(tmpdir(), "eco-ledger-")), "rewards.sqlite");
  const first = new RewardLedger(file);
  const created = first.authorize(authorization("keep"));
  first.complete(created.record.submissionId, { signature: "0xsig", txHash: "0xtx" });
  const reopened = new RewardLedger(file);
  const again = reopened.authorize({ ...authorization("keep"), id: "other", wei: "9" });
  assert.equal(again.created, false);
  assert.equal(again.record.signature, "0xsig");
  assert.equal(again.record.txHash, "0xtx");
  assert.equal(again.record.wei, "30");
});

function authorization(submissionId: string): RewardAuthorization {
  return {
    id: "auth-" + submissionId,
    submissionId,
    wallet: "0xabc",
    points: 30,
    wei: "30",
    policyVersion: 1,
    status: "ready_for_attestation",
    signature: null,
    txHash: null,
  };
}
