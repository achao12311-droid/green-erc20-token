"""Score a frame against the declared activity.

CLIP compares the picture with sentences such as "a person picking up trash
on a sandy beach". Approval uses that similarity. An ImageNet object name,
including "plastic bag" or "water bottle", is not an input to the decision.
The score does not prove the video is real or that this person did the act.
"""

import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image

MODEL_URL = "https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/main/onnx/vision_model_quantized.onnx"
EXPECTED_MODEL_BYTES = 89_117_001
MODEL_DIR = Path(__file__).resolve().parents[1] / "models"
MODEL_PATH = MODEL_DIR / "clip-vit-base-patch32-vision-quantized.onnx"
PROMPT_PATH = MODEL_DIR / "activity_prompts.npz"
MODEL_NAME = "clip-vit-base-patch32"

# Measured on the quantized CLIP vision encoder. A beach-cleanup photo scored
# 0.318 for its own activity and 0.287 for the next one. Packs of bottled water
# on a sidewalk scored 0.275 for recycling and 0.282 for a non-activity phrase.
MINIMUM = 0.29
MARGIN = 0.02

MEAN = np.array([0.48145466, 0.4578275, 0.40821073], dtype=np.float32)
STD = np.array([0.26862954, 0.26130258, 0.27577711], dtype=np.float32)

PROMPTS = (
    ("PICK_UP_LITTER", "a person picking up litter from the ground"),
    ("PICK_UP_LITTER", "someone bending down to collect trash by hand"),
    ("RECYCLING", "a person putting bottles or cans into a recycling bin"),
    ("RECYCLING", "someone sorting waste into recycling containers"),
    ("PARK_CLEANUP", "people cleaning up trash in a park"),
    ("PARK_CLEANUP", "a person collecting litter beside a park path"),
    ("BEACH_CLEANUP", "a person picking up trash on a sandy beach"),
    ("BEACH_CLEANUP", "volunteers cleaning litter from a beach"),
    ("TREE_PLANTING", "a person planting a tree sapling in soil"),
    ("TREE_PLANTING", "someone placing a young tree into the ground"),
    ("ENVIRONMENTAL_EVENT", "a group of people at an outdoor community cleanup event"),
    ("ENVIRONMENTAL_EVENT", "volunteers gathered outdoors for an environmental event"),
    ("NONE", "a close-up of a plastic bottle with nobody cleaning"),
    ("NONE", "a portrait of a person indoors"),
    ("NONE", "a sports car driving on a road"),
    ("NONE", "a cat sitting indoors"),
    ("NONE", "food served on a plate"),
    ("NONE", "an empty street with no cleanup"),
    ("NONE", "a product photo of a bag or bottle on a table"),
)


def supports_action(declared_score, other_score, minimum=MINIMUM, margin=MARGIN):
    return declared_score >= minimum and declared_score >= other_score + margin


def model_ready():
    return MODEL_PATH.is_file() and MODEL_PATH.stat().st_size == EXPECTED_MODEL_BYTES and PROMPT_PATH.is_file()


def ensure_model():
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    if not PROMPT_PATH.is_file():
        raise FileNotFoundError("activity_prompts.npz is missing")
    if MODEL_PATH.is_file() and MODEL_PATH.stat().st_size == EXPECTED_MODEL_BYTES:
        return
    if MODEL_PATH.exists():
        MODEL_PATH.unlink()
    request = urllib.request.Request(MODEL_URL, headers={"User-Agent": "eco-local-test"})
    with urllib.request.urlopen(request, timeout=120) as response:
        payload = response.read(EXPECTED_MODEL_BYTES + 1)
    if len(payload) != EXPECTED_MODEL_BYTES:
        raise RuntimeError("refusing unexpected CLIP vision file size")
    MODEL_PATH.write_bytes(payload)


def _load_prompts():
    saved = np.load(PROMPT_PATH, allow_pickle=False)
    actions = [str(item) for item in saved["actions"].tolist()]
    prompts = [str(item) for item in saved["prompts"].tolist()]
    if list(zip(actions, prompts)) != list(PROMPTS):
        raise RuntimeError("activity prompt file does not match the code")
    vectors = np.asarray(saved["vectors"], dtype=np.float32)
    return actions, prompts, vectors


def _embed_image(session, image):
    scale = 224 / min(image.size)
    resized = image.resize((round(image.width * scale), round(image.height * scale)), Image.Resampling.BICUBIC)
    left = max(0, (resized.width - 224) // 2)
    top = max(0, (resized.height - 224) // 2)
    crop = resized.crop((left, top, left + 224, top + 224))
    array = np.asarray(crop.convert("RGB"), dtype=np.float32) / 255.0
    array = (array - MEAN) / STD
    array = np.transpose(array, (2, 0, 1))[None, :, :, :]
    vector = session.run(None, {"pixel_values": array})[0][0]
    return vector / np.linalg.norm(vector)


def score_images(declared_action, images):
    if declared_action not in {action for action, _prompt in PROMPTS if action != "NONE"}:
        return False, []
    ensure_model()
    import onnxruntime as ort

    actions, prompts, vectors = _load_prompts()
    session = ort.InferenceSession(str(MODEL_PATH), providers=["CPUExecutionProvider"])
    votes = []
    notes = []
    for image in images:
        scores = vectors @ _embed_image(session, image)
        declared_indexes = [index for index, action in enumerate(actions) if action == declared_action]
        other_indexes = [index for index, action in enumerate(actions) if action != declared_action]
        declared_index = declared_indexes[int(np.argmax(scores[declared_indexes]))]
        other_score = float(np.max(scores[other_indexes]))
        votes.append(supports_action(float(scores[declared_index]), other_score))
        notes.append(prompts[int(np.argmax(scores))])
    unique = []
    for note in notes:
        if note not in unique:
            unique.append(note)
    return sum(votes) * 2 >= len(votes), unique[:8]
