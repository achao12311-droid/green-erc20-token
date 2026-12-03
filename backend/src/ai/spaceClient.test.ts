import assert from "node:assert/strict";
import test from "node:test";
import { parseSpaceEvents } from "./spaceClient.ts";

test("a completed space event becomes the verdict", () => {
  const body = [
    "event: complete",
    'data: ["{\\"decision\\":\\"approved\\",\\"reason\\":\\"action_match\\",\\"predictedAction\\":\\"BEACH_CLEANUP\\",\\"modelsConfigured\\":true,\\"exactDuplicate\\":false,\\"nearDuplicate\\":false,\\"perceptual\\":\\"average_hash\\",\\"observedLabels\\":[],\\"frameHashes\\":[],\\"model\\":\\"clip-vit-base-patch32\\"}"]',
    "",
  ].join("\n");
  const verdict = parseSpaceEvents(body);
  assert.equal(verdict.decision, "approved");
  assert.equal(verdict.reason, "action_match");
});

test("a space error stays a rejection", () => {
  assert.equal(parseSpaceEvents("event: error\ndata: \"boom\"\n").decision, "rejected");
});
