import base64
import hashlib
import json
import os
from pathlib import Path
import re

from PIL import Image

folder = Path(os.environ["EVIDENCE"])
labels = {
    "00-cold-launch", "00a-after-cold-launch", "01-first-run-guide", "02-skip-after-restart",
    "03-second-step", "04-final-step", "05-complete-after-restart", "failure-skip", "failure-complete", "06-registration",
    "07-settings-guide-create", "08-settings-guide-vote", "09-settings-guide-square",
}
paths = {path.stem: path for path in folder.glob("*.png") if path.stem in labels}

def visit(node, directory):
    if isinstance(node, dict):
        name = str(node.get("suggestedHumanReadableName", ""))
        filename = node.get("exportedFileName")
        if filename:
            file = directory / filename
            for label in labels:
                if name.startswith(label) and file.is_file():
                    paths[label] = file
        for child in node.values():
            visit(child, directory)
    elif isinstance(node, list):
        for child in node:
            visit(child, directory)

for directory in folder.glob("*-attachments"):
    manifest = directory / "manifest.json"
    if manifest.exists():
        visit(json.loads(manifest.read_text()), directory)
    print("PR91_EXPORTED", directory.name, [path.name for path in directory.iterdir()])

for name, source in sorted(paths.items()):
    preview = folder / (name + "-preview.png")
    with Image.open(source) as original:
        image = original.convert("RGB")
        full = folder / (name + ".png")
        if full != source:
            image.save(full)
        image.thumbnail((500, 920))
        image.save(preview, optimize=True)
    content = preview.read_bytes()
    print(f"PR91_PNG {name} {len(content)} {hashlib.sha256(content).hexdigest()}")
    encoded = base64.b64encode(content).decode()
    for match in re.finditer(r".{1,900}", encoded):
        print(f"PR91_IMAGE_{name} {match.group()}")
