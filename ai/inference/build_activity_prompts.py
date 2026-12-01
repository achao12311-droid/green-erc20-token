"""Rebuild activity_prompts.npz from the sentences in activity.py.

Needs the CLIP text encoder and tokenizer. Runtime verification does not.
"""

import os
from pathlib import Path

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

from ai.inference.activity import PROMPT_PATH, PROMPTS

CONTEXT = 77


def main():
    text_path = Path(os.environ["CLIP_TEXT_ONNX"])
    tokenizer_path = Path(os.environ["CLIP_TOKENIZER"])
    text = ort.InferenceSession(str(text_path), providers=["CPUExecutionProvider"])
    tokenizer = Tokenizer.from_file(str(tokenizer_path))
    tokenizer.enable_truncation(max_length=CONTEXT)
    tokenizer.enable_padding(length=CONTEXT, pad_id=0)
    vectors = []
    for _action, prompt in PROMPTS:
        ids = np.array([tokenizer.encode(prompt).ids], dtype=np.int64)
        vector = text.run(None, {"input_ids": ids})[0][0]
        vectors.append(vector / np.linalg.norm(vector))
    PROMPT_PATH.parent.mkdir(parents=True, exist_ok=True)
    np.savez(
        PROMPT_PATH,
        vectors=np.stack(vectors).astype(np.float32),
        actions=np.array([action for action, _prompt in PROMPTS]),
        prompts=np.array([prompt for _action, prompt in PROMPTS]),
    )


if __name__ == "__main__":
    main()
