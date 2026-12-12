import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { spaceUrl } from "../ai/spaceClient.ts";

const FILES = ["submissions.sqlite", "rewards.sqlite"];
const CHUNK_BYTES = 300_000;

export let stateSync: "off" | "ok" | "error" = "off";

function proof(name: string): string | null {
  const key = process.env.ADMIN_KEY || "";
  if (!key) return null;
  return createHmac("sha256", key).update(name).digest("hex");
}

function seal(bytes: Buffer): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", createHash("sha256").update(process.env.ADMIN_KEY || "").digest(), iv);
  const encrypted = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
}

function openSealed(bytes: Buffer): Buffer {
  const iv = bytes.subarray(0, 12);
  const tag = bytes.subarray(12, 28);
  const encrypted = bytes.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", createHash("sha256").update(process.env.ADMIN_KEY || "").digest(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]);
}

async function gradio(base: string, apiName: string, data: unknown[]): Promise<unknown> {
  let last: Response | null = null;
  const post = async () => {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const response = await fetch(base + "/gradio_api/call/" + apiName, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ data }),
      });
      if (response.status !== 503) return response;
      last = response;
      await response.arrayBuffer();
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
    return last;
  };
  const called = await post();
  if (!called?.ok) throw new Error("state_call_failed");
  const { event_id: eventId } = await called.json() as { event_id?: string };
  if (!eventId) throw new Error("state_call_failed");
  const result = await fetch(base + "/gradio_api/call/" + apiName + "/" + eventId);
  if (!result.ok) throw new Error("state_call_failed");
  return parseEvent(await result.text());
}

function parseEvent(body: string): unknown {
  let event = "";
  for (const block of body.split("\n\n")) {
    let data = "";
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      if (line.startsWith("data:")) data += line.slice(5).trim();
    }
    if (!data) continue;
    if (event === "error") throw new Error("state_call_failed");
    if (event === "complete") {
      const payload = JSON.parse(data) as unknown;
      return Array.isArray(payload) ? payload[0] : payload;
    }
  }
  throw new Error("state_call_failed");
}

export async function pullState(dir: string): Promise<void> {
  const base = spaceUrl();
  if (process.env.STATE_SYNC !== "1" || !base) return;
  mkdirSync(dir, { recursive: true });
  try {
  for (const name of FILES) {
    const signature = proof(name);
    if (!signature) return;
    const first = await gradio(base, "load_chunk", [name, "0", signature]);
    const parsed = typeof first === "string" ? JSON.parse(first) as { total?: number; chunk?: string } : null;
    const total = parsed?.total || 0;
    if (!total || !parsed?.chunk) continue;
    const parts = [parsed.chunk];
    for (let index = 1; index < total; index += 1) {
      const next = await gradio(base, "load_chunk", [name, String(index), signature]);
      const body = typeof next === "string" ? JSON.parse(next) as { chunk?: string } : {};
      parts.push(body.chunk || "");
    }
    writeFileSync(path.join(dir, name), openSealed(Buffer.from(parts.join(""), "base64")));
  }
  stateSync = "ok";
  } catch {
    stateSync = "error";
  }
}

export async function pushState(dir: string): Promise<void> {
  const base = spaceUrl();
  if (process.env.STATE_SYNC !== "1" || !base) {
    stateSync = "off";
    return;
  }
  try {
    for (const name of FILES) {
      const file = path.join(dir, name);
      if (!existsSync(file)) continue;
      const signature = proof(name);
      if (!signature) return;
      const bytes = seal(readFileSync(file));
      const total = Math.max(1, Math.ceil(bytes.length / CHUNK_BYTES));
      for (let index = 0; index < total; index += 1) {
        const slice = bytes.subarray(index * CHUNK_BYTES, (index + 1) * CHUNK_BYTES);
        const saved = await gradio(base, "save_chunk", [name, String(index), String(total), slice.toString("base64"), signature]);
        if (saved === "forbidden" || saved === "upload_failed") throw new Error("state_rejected");
      }
    }
    stateSync = "ok";
  } catch {
    stateSync = "error";
  }
}
