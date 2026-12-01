"""Read one video and print a verification decision. No signing key is used."""

import argparse
import json

from ai.inference.activity import score_images
from ai.inference.vision import near_duplicate, sample_video
from ai.verification.decision import decide


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--file", required=True)
    parser.add_argument("--action", required=True)
    parser.add_argument("--priors", default="")
    args = parser.parse_args()
    try:
        images, frame_hashes = sample_video(args.file)
        matched, notes = score_images(args.action, images)
        priors = [item for item in args.priors.split(",") if item]
        similar = near_duplicate(frame_hashes, priors)
        result = decide(True, False, similar, matched)
        payload = {
            "decision": result["decision"],
            "reason": result["reason"],
            "predictedAction": args.action if result["decision"] == "approved" else None,
            "modelsConfigured": True,
            "exactDuplicate": False,
            "nearDuplicate": similar,
            "perceptual": "average_hash",
            "observedLabels": notes,
            "frameHashes": frame_hashes,
            "model": "clip-vit-base-patch32",
        }
    except Exception as error:
        payload = {
            "decision": "rejected",
            "reason": str(error) if str(error) == "undecodable_video" else "model_failed",
            "predictedAction": None,
            "modelsConfigured": False,
            "exactDuplicate": False,
            "nearDuplicate": False,
            "perceptual": "average_hash",
            "observedLabels": [],
            "frameHashes": [],
            "model": None,
        }
    print(json.dumps(payload))


if __name__ == "__main__":
    main()
