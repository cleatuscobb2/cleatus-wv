"""
Fits a bought clip to the two photographs it was made from. Called by add.ts.

    python fit.py <clip.mp4> <from.jpg> <to.jpg> <out.mp4> <seconds> <ffmpeg>

- Finds where the clip's first frame lies in the first photograph, and its last in the second, so that
  the reel can lay each exactly over the other. The AI keeps very nearly, but not quite, to what it was given.
- Brings it to the length a flight has, at 30 frames a second. An AI's camera stands almost still at
  either end and then goes very fast, so the time is shared out by how much moves: less for what
  stands, more for what flies. Frames that fall between two of the clip's are drawn from both.

Prints {"fromPart": {...}, "toPart": {...}} in shares of each photograph.
"""
import json
import subprocess
import sys

import cv2
import numpy as np

clip, first, last, out, secs, ffmpeg = sys.argv[1:7]
FPS = 30


def part(frame, photo):
    """The part of `photo` that `frame` shows, or None when it isn't to be found there."""
    sift = cv2.SIFT_create(6000)
    (ka, da), (kb, db) = (sift.detectAndCompute(cv2.cvtColor(i, cv2.COLOR_BGR2GRAY), None) for i in (frame, photo))
    good = [m for m, n in cv2.BFMatcher().knnMatch(da, db, k=2) if m.distance < 0.75 * n.distance]
    if len(good) < 40:
        return None
    a, b = (np.float32(p) for p in ([ka[m.queryIdx].pt for m in good], [kb[m.trainIdx].pt for m in good]))
    move, sure = cv2.estimateAffinePartial2D(a, b, ransacReprojThreshold=3)
    if move is None or int(sure.sum()) < 40 or abs(np.degrees(np.arctan2(move[1, 0], move[0, 0]))) > 1:
        return None
    scale = float(np.hypot(move[0, 0], move[1, 0]))
    (h, w), (ph, pw) = frame.shape[:2], photo.shape[:2]
    x0, y0 = max(0.0, move[0, 2] / pw), max(0.0, move[1, 2] / ph)
    x1, y1 = min(1.0, move[0, 2] / pw + scale * w / pw), min(1.0, move[1, 2] / ph + scale * h / ph)
    return {k: round(float(v), 4) for k, v in zip("xywh", (x0, y0, x1 - x0, y1 - y0))}


film = cv2.VideoCapture(clip)
frames = []
while True:
    ok, frame = film.read()
    if not ok:
        break
    frames.append(frame)
if len(frames) < 24:
    sys.exit("the clip can't be read")
parts = {"fromPart": part(frames[0], cv2.imread(first)), "toPart": part(frames[-1], cv2.imread(last))}
for name, found in parts.items():
    if not found:
        sys.exit(f"the clip's {'first' if name == 'fromPart' else 'last'} frame isn't that photograph")

flow = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
small = [cv2.cvtColor(cv2.resize(f, (640, 360), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY) for f in frames]
speed = np.array([float(np.median(np.linalg.norm(flow.calc(a, b, None), axis=2))) for a, b in zip(small, small[1:])])
speed = np.convolve(np.pad(speed, 4, mode="edge"), np.ones(9) / 9, mode="valid")
spent = np.concatenate([[0], np.cumsum((speed + 0.15) ** 0.5)])
count = round(float(secs) * FPS)
when = np.interp(np.linspace(0, spent[-1], count), spent, np.arange(len(frames)))

h, w = frames[0].shape[:2]
grid = np.stack(np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32)), axis=2)
fine = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)


def at(t):
    i = min(int(t), len(frames) - 2)
    k = float(t) - i
    if k < 0.04:
        return frames[i]
    if k > 0.96:
        return frames[i + 1]
    a, b = frames[i], frames[i + 1]
    ga, gb = (cv2.cvtColor(f, cv2.COLOR_BGR2GRAY) for f in (a, b))
    there, back = fine.calc(ga, gb, None), fine.calc(gb, ga, None)
    from_a = cv2.remap(a, grid - there * k, None, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    from_b = cv2.remap(b, grid - back * (1 - k), None, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    return cv2.addWeighted(from_a, 1 - k, from_b, k, 0)


made = subprocess.Popen(
    [ffmpeg, "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{w}x{h}", "-r", str(FPS), "-i", "-",
     "-an", "-vf", "scale=1280:720:flags=lanczos,format=yuv420p", "-c:v", "libx264", "-profile:v", "high", "-preset", "slow", "-crf", "21",
     "-maxrate", "9M", "-bufsize", "9M", "-g", "30", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", out],
    stdin=subprocess.PIPE)
for t in when:
    made.stdin.write(at(t).tobytes())
made.stdin.close()
if made.wait():
    sys.exit("ffmpeg couldn't write the flight")
print(json.dumps(parts))
