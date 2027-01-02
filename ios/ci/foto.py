"""Scrive le schermate nel log come testo: serve dove gli allegati di GitHub non si possono scaricare."""
import base64
import json
import pathlib
import subprocess
import sys

folder = pathlib.Path(sys.argv[1])
for test in json.loads((folder / "manifest.json").read_text()):
    for a in test["attachments"]:
        small = folder / "piccola.jpg"
        subprocess.run(["sips", "-Z", "1000", "-s", "format", "jpeg", "-s", "formatOptions", "45", str(folder / a["exportedFileName"]), "--out", str(small)], capture_output=True)
        if small.exists():
            print("FOTO", a["suggestedHumanReadableName"].split("_")[0].replace(" ", "-"), base64.b64encode(small.read_bytes()).decode())
            small.unlink()
