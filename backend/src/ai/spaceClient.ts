import { readFile } from "node:fs/promises";
import type { ModelVerdict } from "./verifyVideo.ts";

const FAILED: ModelVerdict = {
  decision: "rejected",
  reason: "model_failed",
  predictedAction: null,
  modelsConfigured: false,
  exactDuplicate: false,
  nearDuplicate: false,
  perceptual: "average_hash",
  observedLabels: [],
  frameHashes: [],
  model: null,
};

export function spaceUrl(): string | null {
  if (process.env.HF_SPACE_URL === "") return null;
  if (process.env.HF_SPACE_URL) return process.env.HF_SPACE_URL.replace(/\/$/, "");
  if (process.env.NODE_ENV === "production") return "https://achao12311-eco-video-check.hf.space";
  return null;
}

export function parseSpaceEvents(body: string): ModelVerdict {
  let event = "";
  for (const block of body.split("\n\n")) {
    let data = "";
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      if (line.startsWith("data:")) data += line.slice(5).trim();
    }
    if (!data) continue;
    if (event === "error") {
      if (data.includes("ZeroGPU quota")) return { ...FAILED, reason: "gpu_quota" };
      return FAILED;
    }
    if (event === "complete") {
      const payload = JSON.parse(data) as unknown;
      const text = Array.isArray(payload) ? payload[0] : payload;
      const verdict = typeof text === "string" ? JSON.parse(text) : text;
      return verdict as ModelVerdict;
    }
  }
  return FAILED;
}

async function request(url: string, init: RequestInit): Promise<Response> {
  let last: Response | null = null;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const response = await fetch(url, init);
    if (response.status !== 503) return response;
    last = response;
    await response.arrayBuffer();
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
  if (last) return last;
  throw new Error("space_unavailable");
}

export async function verifyOnSpace(filePath: string, action: string, priors: string[], base: string): Promise<ModelVerdict> {
  const bytes = await readFile(filePath);
  const form = new FormData();
  form.append("files", new File([bytes], "clip.mp4", { type: "video/mp4" }));
  const uploaded = await request(base + "/gradio_api/upload", { method: "POST", body: form });
  if (!uploaded.ok) return FAILED;
  const paths = await uploaded.json() as string[];
  const remotePath = Array.isArray(paths) ? paths[0] : paths;
  const called = await request(base + "/gradio_api/call/check", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      data: [{ path: remotePath, meta: { _type: "gradio.FileData" } }, action, priors.join(",")],
    }),
  });
  if (!called.ok) return FAILED;
  const { event_id: eventId } = await called.json() as { event_id?: string };
  if (!eventId) return FAILED;
  const result = await request(base + "/gradio_api/call/check/" + eventId, { method: "GET" });
  if (!result.ok) return FAILED;
  return parseSpaceEvents(await result.text());
}
