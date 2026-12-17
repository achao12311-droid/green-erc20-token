"""Public video check and durable state. This process has no minting key."""

import base64
import hashlib
import hmac
import json
import os
from pathlib import Path

import gradio as gr
import spaces
from huggingface_hub import HfApi, hf_hub_download

from ai.inference.activity import score_images
from ai.inference.vision import near_duplicate, sample_video
from ai.verification.decision import decide


def _path(video):
    if isinstance(video, str):
        return video
    if isinstance(video, dict) and video.get("path"):
        return video["path"]
    name = getattr(video, "name", None)
    return name


def _failed(reason):
    return {
        "decision": "rejected",
        "reason": reason,
        "predictedAction": None,
        "modelsConfigured": False,
        "exactDuplicate": False,
        "nearDuplicate": False,
        "perceptual": "average_hash",
        "observedLabels": [],
        "frameHashes": [],
        "model": None,
    }


@spaces.GPU(duration=10)
def keep_zero_gpu_space():
    """ZeroGPU refuses to boot unless one function asks for a GPU. Checks do not call this."""
    return "ok"


def run(data, action, priors):
    path = "/tmp/eco-video-check.mp4"
    with open(path, "wb") as handle:
        handle.write(data)
    try:
        images, frame_hashes = sample_video(path)
        matched, notes = score_images(action, images)
        prior_list = [item for item in priors.split(",") if item]
        similar = near_duplicate(frame_hashes, prior_list)
        result = decide(True, False, similar, matched)
        return json.dumps({
            "decision": result["decision"],
            "reason": result["reason"],
            "predictedAction": action if result["decision"] == "approved" else None,
            "modelsConfigured": True,
            "exactDuplicate": False,
            "nearDuplicate": similar,
            "perceptual": "average_hash",
            "observedLabels": notes,
            "frameHashes": frame_hashes,
            "model": "clip-vit-base-patch32",
        })
    except Exception as error:
        reason = str(error) if str(error) == "undecodable_video" else "model_failed"
        return json.dumps(_failed(reason))


def check(video, action, priors):
    path = _path(video)
    if not path or not action:
        return json.dumps(_failed("missing_input"))
    with open(path, "rb") as handle:
        data = handle.read()
    return run(data, action, priors or "")


STATE_REPO = "achao12311/eco-server-state"
CHUNK = 300_000
ROOT = Path("/tmp/eco-state")
NAMES = {"submissions.sqlite", "rewards.sqlite"}


def _allowed(name, proof):
    expected = os.environ.get("STATE_KEY", "")
    if not expected or not proof or name not in NAMES:
        return False
    digest = hmac.new(expected.encode(), name.encode(), hashlib.sha256).hexdigest()
    return hmac.compare_digest(digest, str(proof))


def save_chunk(name, index, total, chunk, proof):
    if not _allowed(name, proof):
        return "forbidden"
    index = int(float(index))
    total = int(float(total))
    if index < 0 or total < 1 or index >= total:
        return "rejected"
    folder = ROOT / name
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f"{index}.b64").write_text(chunk or "")
    if len(list(folder.glob("*.b64"))) < total:
        return "ok"
    data = base64.b64decode("".join((folder / f"{i}.b64").read_text() for i in range(total)))
    target = ROOT / f"{name}.bin"
    target.write_bytes(data)
    try:
        HfApi().upload_file(
            path_or_fileobj=str(target),
            path_in_repo=name,
            repo_id=STATE_REPO,
            repo_type="dataset",
            commit_message="state",
        )
    except Exception:
        return "upload_failed"
    return "saved"


def load_chunk(name, index, proof):
    if not _allowed(name, proof):
        return json.dumps({"total": 0, "chunk": "", "error": "forbidden"})
    target = ROOT / f"{name}.bin"
    if not target.exists():
        try:
            downloaded = hf_hub_download(repo_id=STATE_REPO, filename=name, repo_type="dataset")
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(Path(downloaded).read_bytes())
        except Exception:
            return json.dumps({"total": 0, "chunk": ""})
    data = target.read_bytes()
    if not data:
        return json.dumps({"total": 0, "chunk": ""})
    total = (len(data) + CHUNK - 1) // CHUNK
    index = int(float(index))
    start = index * CHUNK
    piece = data[start:start + CHUNK]
    return json.dumps({"total": total, "chunk": base64.b64encode(piece).decode()})


with gr.Blocks(title="ECO video check") as demo:
    video = gr.Video(label="video")
    action = gr.Textbox(label="action")
    priors = gr.Textbox(label="priors")
    result = gr.Textbox(label="result")
    gr.Button("Check").click(check, [video, action, priors], result, api_name="check")
    gr.Button(visible=False).click(keep_zero_gpu_space, None, result, api_name="gpu_probe")
    state_name = gr.Textbox(visible=False)
    state_index = gr.Textbox(visible=False)
    state_total = gr.Textbox(visible=False)
    state_chunk = gr.Textbox(visible=False, max_length=800_000)
    state_proof = gr.Textbox(visible=False)
    state_out = gr.Textbox(visible=False)
    gr.Button(visible=False).click(
        save_chunk,
        [state_name, state_index, state_total, state_chunk, state_proof],
        state_out,
        api_name="save_chunk",
    )
    gr.Button(visible=False).click(
        load_chunk,
        [state_name, state_index, state_proof],
        state_out,
        api_name="load_chunk",
    )

demo.launch()
