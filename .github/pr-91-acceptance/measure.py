import concurrent.futures
import json
import os
from pathlib import Path
import re
import subprocess
import time

from PIL import Image

device = os.environ["SIMULATOR_UDID"]
folder = Path(os.environ["EVIDENCE"])
frames_folder = folder / "timing-frames"
frames_folder.mkdir(exist_ok=True)
bundle = "org.sd5913.bothpls"
simctl = subprocess.check_output(["xcrun", "--find", "simctl"], text=True).strip()

def screenshot(name):
    path = frames_folder / f"{name}.jpg"
    opened = time.monotonic()
    try:
        result = subprocess.run([simctl, "io", device, "screenshot", "--type=jpeg", str(path)],
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=12)
    except subprocess.TimeoutExpired:
        return None
    closed = time.monotonic()
    if result.returncode or not path.is_file():
        return None
    return {"path": str(path), "start": opened, "end": closed}

def is_launch_screenshot(frame):
    try:
        with Image.open(frame["path"]) as source:
            image = source.convert("RGB").resize((220, 475))
    except OSError:
        return False
    top = image.getpixel((27, 61))
    bottom = image.getpixel((198, 361))
    if not (top[0] > 216 and top[1] > 210 and top[2] > 231
            and 175 < bottom[0] < 236 and bottom[1] > 216 and bottom[2] > 233
            and bottom[2] - bottom[0] > 16):
        return False
    wordmark = sum(
        r < 111 and g < 80 and b > 78 and b - r > 32
        for r, g, b in image.crop((54, 385, 168, 433)).getdata()
    )
    slogan = sum(
        abs(r - 141) + abs(g - 117) + abs(b - 154) < 58
        for r, g, b in image.crop((30, 125, 190, 190)).getdata()
    )
    return wordmark > 40 and slogan > 85

def sample(attempt, lane, cutoff):
    if lane:
        time.sleep(lane * 0.12)
    captures = []
    index = 0
    while time.monotonic() < cutoff:
        frame = screenshot(f"{attempt}-{lane}-{index:03d}")
        if frame:
            captures.append(frame)
        index += 1
    return captures

def measure(attempt):
    if attempt > 1:
        try:
            subprocess.run([simctl, "terminate", device, bundle], capture_output=True, timeout=32)
        except subprocess.TimeoutExpired:
            print(f"PR91_CAPTURE_WARNING attempt {attempt} could not terminate the previous process")
            return {"attempt": attempt, "error": "terminate timed out"}
    time.sleep(1)
    baseline = screenshot(f"{attempt}-baseline")
    started = time.monotonic()
    launch = subprocess.Popen([simctl, "launch", device, bundle, "-AppleLanguages", "(zh-Hans)",
                               "-AppleLocale", "zh_CN"], stdout=subprocess.PIPE, text=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        scans = [pool.submit(sample, attempt, lane, started + 19) for lane in range(3)]
        captures = ([baseline] if baseline else []) + [frame for scan in scans for frame in scan.result()]
    stdout, _ = launch.communicate(timeout=15)
    pid = re.search(r": (\d+)", stdout)
    captures.sort(key=lambda item: (item["start"] + item["end"]) / 2)
    for frame in captures:
        frame["launch"] = is_launch_screenshot(frame)
    intervals = []
    active = []
    for index, frame in enumerate(captures):
        if frame["launch"]:
            active.append(index)
        elif active:
            intervals.append(active)
            active = []
    if active:
        intervals.append(active)
    best = max(intervals, key=len, default=[])
    evidence = {**{"attempt": attempt, "pid": int(pid[1]) if pid else None}, "captures": []}
    if captures:
        evidence["lastScreenshot"] = captures[-1]["path"]
    if best:
        first_index, last_index = best[0], best[-1]
        first, last = captures[first_index], captures[last_index]
        before = captures[first_index - 1] if first_index else None
        after = captures[last_index + 1] if last_index + 1 < len(captures) else None
        if before and after:
            evidence["lowerSeconds"] = round(max(0, last["start"] - first["end"]), 3)
            evidence["upperSeconds"] = round(after["end"] - before["start"], 3)
        evidence["visualSamples"] = len(best)
        evidence["screenshot"] = captures[best[len(best) // 2]]["path"]
        if after:
            evidence["firstNonLaunchScreenshot"] = after["path"]
    for frame in captures:
        evidence["captures"].append({
            "file": Path(frame["path"]).name,
            "startSecondsFromRequest": round(frame["start"] - started, 3),
            "endSecondsFromRequest": round(frame["end"] - started, 3),
            "launch": frame["launch"],
        })
    print("PR91_TIMING " + json.dumps({key: value for key, value in evidence.items() if key != "captures"}), flush=True)
    return evidence

attempts = []
for index in range(1, 4):
    try:
        evidence = measure(index)
    except subprocess.TimeoutExpired as error:
        print(f"PR91_CAPTURE_WARNING attempt {index}: {error}")
        evidence = {"attempt": index, "error": "simctl timed out"}
    attempts.append(evidence)
    if evidence.get("upperSeconds", float("inf")) - evidence.get("lowerSeconds", 0) <= 0.90:
        break

valid = [record for record in attempts if "upperSeconds" in record]
selected = min(valid, key=lambda record: record["upperSeconds"] - record["lowerSeconds"], default=None)
summary = {"model": "iPhone 17", "runtime": "iOS 26.5", "selected": selected, "attempts": attempts}
(folder / "timing.json").write_text(json.dumps(summary, indent=2))
def save_png(source, target):
    with Image.open(source) as image:
        image.convert("RGB").save(folder / target)

if selected:
    save_png(selected["screenshot"], "00-cold-launch.png")
    save_png(selected["firstNonLaunchScreenshot"], "00a-after-cold-launch.png")
    print("PR91_SELECTED " + json.dumps({key: selected[key] for key in ("attempt", "lowerSeconds", "upperSeconds", "visualSamples")}))
else:
    fallback = next((record for record in attempts if "screenshot" in record), None)
    if fallback:
        save_png(fallback["screenshot"], "00-cold-launch.png")
    latest = next((record for record in reversed(attempts) if "lastScreenshot" in record), None)
    if latest:
        save_png(latest["lastScreenshot"], "00a-after-cold-launch.png")
    print("PR91_SELECTED no_bracketed_launch_screenshot")
