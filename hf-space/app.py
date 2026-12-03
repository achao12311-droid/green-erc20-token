"""Public video check. This process has no minting key."""

import json

import gradio as gr
import spaces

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


@spaces.GPU(duration=120)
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


demo = gr.Interface(
    fn=check,
    inputs=[gr.Video(label="video"), gr.Textbox(label="action"), gr.Textbox(label="priors")],
    outputs=gr.Textbox(label="result"),
    api_name="check",
    title="ECO video check",
)
demo.launch()
