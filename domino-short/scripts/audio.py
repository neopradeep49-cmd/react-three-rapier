"""Builds the soundtrack from the Rapier collision log, checks its sync with
librosa, and muxes it into the MP4.

    python3 scripts/audio.py            # needs public/bake.json, out/timeline.json, out/video-silent.mp4

Sound design:
  * one synthesized "click" per domino hit: pitch and volume follow the impulse,
    with a little random variation, panned by where the hit is on screen
  * softer, duller clacks when a domino lands on the table or a step
  * marble roll: filtered noise that follows the marble's speed
  * a brass bell chime when the marble strikes the bell
  * a soft ambient pad underneath, ducked under the clicks
"""

import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.signal import butter, sosfilt, sosfiltfilt

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "out"
SR = 44100
DUR = 45.0
N = int(SR * DUR)
rng = np.random.default_rng(1234)


# ---------------------------------------------------------------- timing ----
bake = json.loads((ROOT / "public" / "bake.json").read_text())
tl = json.loads((OUT / "timeline.json").read_text())
knots = np.array(tl["knots"])  # [video, sim]
FPS = tl["fps"]
cams = tl.get("camera")


def sim_to_video(s):
    return np.interp(s, knots[:, 1], knots[:, 0])


def rate_at(s):
    """playback rate (sim seconds per video second) at sim time s"""
    i = np.searchsorted(knots[:, 1], s, side="right")
    i = np.clip(i, 1, len(knots) - 1)
    return (knots[i, 1] - knots[i - 1, 1]) / max(1e-9, knots[i, 0] - knots[i - 1, 0])


def pan_of(x, y, z, T):
    """-1 (left) .. 1 (right): the hit's horizontal position in the camera view at video time T"""
    if not cams:
        return 0.0
    c = cams[min(len(cams) - 1, max(0, int(round(T * FPS))))]
    p, t, up = map(np.array, (c["pos"], c["target"], c["up"]))
    fwd = t - p
    fwd /= np.linalg.norm(fwd)
    right = np.cross(fwd, up)
    right /= np.linalg.norm(right) + 1e-9
    rel = np.array([x, y, z]) - p
    depth = max(0.5, float(rel @ fwd))
    sx = float(rel @ right) / (depth * np.tan(np.radians(18)) * 1080 / 1920)
    return float(np.clip(sx, -1, 1)) * 0.85


# ---------------------------------------------------------------- voices ----
def click(pitch=1.0, bright=1.0, dur=0.09):
    """plastic tile on tile: a sharp noise transient plus a few damped resonances"""
    n = int(SR * dur)
    t = np.arange(n) / SR
    modes = [(2350, 1.0, 55), (3900, 0.6, 75), (5300, 0.35, 95), (1350, 0.45, 40)]
    y = np.zeros(n)
    for f, a, d in modes:
        f *= pitch * (1 + rng.normal(0, 0.015))
        y += a * np.sin(2 * np.pi * f * t + rng.uniform(0, 6.28)) * np.exp(-d * t / max(0.6, pitch))
    tr = rng.normal(0, 1, n) * np.exp(-t / 0.0015) * 1.3 * bright
    y = y * 0.5 + tr
    y[: int(0.0004 * SR)] *= np.linspace(0, 1, int(0.0004 * SR))
    return y


def clack(pitch=1.0, dur=0.12):
    """tile landing on wood: lower, duller"""
    n = int(SR * dur)
    t = np.arange(n) / SR
    y = np.sin(2 * np.pi * 900 * pitch * t) * np.exp(-60 * t) * 0.6
    y += np.sin(2 * np.pi * 420 * pitch * t) * np.exp(-45 * t) * 0.5
    nz = rng.normal(0, 1, n) * np.exp(-t / 0.004)
    nz = sosfilt(butter(2, [300, 3000], "bandpass", fs=SR, output="sos"), nz)
    return y + nz * 1.5


def thud(scale):
    """a big domino slamming down: sub thump"""
    n = int(SR * 0.5)
    t = np.arange(n) / SR
    f = 90 / np.sqrt(scale)
    y = np.sin(2 * np.pi * f * t * (1 - 0.3 * t)) * np.exp(-9 * t)
    nz = sosfilt(butter(2, 500, "lowpass", fs=SR, output="sos"), rng.normal(0, 1, n)) * np.exp(-t / 0.03)
    return y + nz * 2


def bell(f0=523.25, dur=6.0, stretch=1.0):
    """hand bell: inharmonic partials, long decay, slight beating"""
    n = int(SR * dur * stretch)
    t = np.arange(n) / SR
    partials = [(0.5, 0.45, 0.6), (1.0, 1.0, 0.9), (1.19, 0.55, 1.3), (1.5, 0.4, 1.6), (2.0, 0.6, 2.0), (2.51, 0.3, 2.8), (2.66, 0.25, 3.0), (3.0, 0.2, 3.6), (4.07, 0.12, 5.0)]
    y = np.zeros(n)
    for r, a, d in partials:
        f = f0 * r
        y += a * np.sin(2 * np.pi * f * t) * (1 + 0.04 * np.sin(2 * np.pi * 1.3 * t)) * np.exp(-d * t / stretch)
        y += a * 0.3 * np.sin(2 * np.pi * f * 1.003 * t) * np.exp(-d * t / stretch)
    strike = rng.normal(0, 1, n) * np.exp(-t / 0.004) * 0.6
    strike = sosfilt(butter(2, 2000, "highpass", fs=SR, output="sos"), strike)
    return (y + strike) * np.minimum(1, t / 0.002)


def add(buf, sig, T, gain, pan):
    i = int(round(T * SR))
    if i >= buf.shape[1] or i + len(sig) <= 0:
        return
    j = min(buf.shape[1], i + len(sig))
    s = sig[: j - i]
    l = np.cos((pan + 1) * np.pi / 4)
    r = np.sin((pan + 1) * np.pi / 4)
    buf[0, i:j] += s * gain * l
    buf[1, i:j] += s * gain * r


# ------------------------------------------------------------- collisions ----
ndom = bake["meta"]["dominoes"]
scales = {}
try:
    import subprocess as _sp

    lay = json.loads(_sp.run(["node", "-e", "import('" + str(ROOT / "src" / "layout.ts") + "').then(m=>{const L=m.buildLayout(" + (ROOT / "public" / "tweaks.json").read_text().strip() + ");console.log(JSON.stringify(L.dominoes.map(d=>d.scale)))})"], capture_output=True, text=True, check=True).stdout)
    scales = {i: s for i, s in enumerate(lay)}
except Exception as e:  # layout only matters for the big growing dominoes
    print("note: could not read domino scales:", e, file=sys.stderr)

clicks = np.zeros((2, N))
other = np.zeros((2, N))
expected = []  # video times of the clicks, for the librosa check
last_pair = {}


def is_dom(s):
    return s.startswith("d") and s[1:].isdigit()


for e in bake["events"]:
    a, b, s = e["a"], e["b"], e["t"]
    T = float(sim_to_video(s))
    if s < 0.05 or T > DUR - 0.05:
        continue  # contacts that exist from the start (wall caps on pillars, tiles on the table)
    slow = rate_at(s) < 0.9
    pslow = 0.8 if rate_at(s) < 0.4 else 1.0
    pan = pan_of(e["x"], e["y"], e["z"], T)
    key = (a, b)
    if key in last_pair and s - last_pair[key] < 0.03:
        continue
    last_pair[key] = s
    if is_dom(a) and is_dom(b):
        imp = e["impulse"]
        sc = max(scales.get(int(a[1:]), 1), scales.get(int(b[1:]), 1))
        # impulse of a unit-domino hit is ~0.13; scale it so typical hits sit mid-range
        k = np.clip(np.sqrt(max(imp, 0.004) / 0.13), 0.15, 2.2)
        gain = 0.18 * (0.35 + 0.65 * min(k, 1.4)) * (1 + 0.15 * rng.normal())
        pitch = (1.12 - 0.12 * min(k, 2)) * (1 + rng.normal(0, 0.05)) / sc**0.45 * pslow
        add(clicks, click(pitch, bright=min(1.5, k)), T, gain * min(2.5, sc**0.5), pan)
        expected.append(T)
        if sc > 2.5:
            add(other, thud(sc), T, 0.12 * sc**0.6, pan)
    elif (is_dom(a) and b in ("table", "static")) or (is_dom(b) and a in ("table", "static")):
        d = a if is_dom(a) else b
        sc = scales.get(int(d[1:]), 1)
        v = e["speed"]
        if v < 0.3 and e["impulse"] < 0.05:
            continue  # resting contacts, not landings
        k = np.clip(v / 3.0, 0.1, 1.5)
        add(clicks, clack((1 + rng.normal(0, 0.06)) / sc**0.4 * pslow), T, 0.07 * k * min(3, sc**0.6), pan)
        if sc > 2.5:
            add(other, thud(sc), T, 0.1 * sc**0.6, pan)
    elif "pusher" in (a, b):
        add(clicks, click(0.9), T, 0.12, pan)
        expected.append(T)

# ----------------------------------------------------------------- marble ----
mt = np.array(bake["tracks"][ndom]).reshape(-1, 8)
ks, pos = mt[:, 0], mt[:, 1:4]
hz = bake["meta"]["sampleHz"]
bell_hit = bake["meta"]["bellHit"]
samples = np.arange(N)
Tv = samples / SR
S = np.interp(Tv, knots[:, 0], knots[:, 1])
mx = np.interp(S * hz, ks, pos[:, 0])
my = np.interp(S * hz, ks, pos[:, 1])
mz = np.interp(S * hz, ks, pos[:, 2])
vel = np.sqrt(np.gradient(mx) ** 2 + np.gradient(my) ** 2 + np.gradient(mz) ** 2) * SR  # units per video second
rolling = (S > ks[1] / hz) & (S < bell_hit + 3)
amp = np.clip(vel / 12, 0, 1) * rolling
amp = sosfiltfilt(butter(1, 8, "lowpass", fs=SR, output="sos"), amp)
noise = rng.normal(0, 1, N)
roll = sosfilt(butter(2, [90, 700], "bandpass", fs=SR, output="sos"), noise) * 0.9
roll += sosfilt(butter(2, [1500, 4000], "bandpass", fs=SR, output="sos"), noise) * 0.12
roll *= amp * (1 + 0.3 * np.sin(2 * np.pi * np.cumsum(vel / SR) / (2 * np.pi * 0.35)))  # rotation flutter
other[0] += roll * 0.32
other[1] += roll * 0.32

# ------------------------------------------------------------------- bell ----
for e in bake["events"]:
    if {e["a"], e["b"]} == {"bell", "marble"}:
        T = float(sim_to_video(e["t"]))
        g = np.clip(e["impulse"] / 5.0, 0.15, 1.0)
        slow = rate_at(e["t"]) < 0.4
        add(other, bell(523.25 * (0.84 if slow else 1.0), 6.5, 1.6 if slow else 1.0), T, 0.16 * g, pan_of(e["x"], e["y"], e["z"], T))

# -------------------------------------------------------------- ambient pad ----
def pad():
    y = np.zeros(N)
    t = np.arange(N) / SR
    # D major: Dmaj9 - Bm7 - Gmaj7 - Asus4, 4 bars of 2.4 s, looping
    chords = [[146.83, 220.0, 277.18, 329.63, 440.0], [123.47, 185.0, 220.0, 293.66, 369.99], [98.0, 196.0, 246.94, 293.66, 369.99], [110.0, 164.81, 220.0, 293.66, 329.63]]
    bar = 2.4
    for i in range(int(DUR / bar) + 1):
        ch = chords[i % 4]
        i0 = int(i * bar * SR)
        n = int((bar + 1.5) * SR)
        tt = np.arange(n) / SR
        env = np.minimum(1, tt / 0.9) * np.exp(-np.maximum(0, tt - bar) / 0.5)
        seg = np.zeros(n)
        for f in ch:
            for det in (-0.12, 0.0, 0.11):
                ff = f * 2 ** (det / 12)
                seg += np.sin(2 * np.pi * ff * tt + rng.uniform(0, 6.28)) + 0.25 * np.sin(4 * np.pi * ff * tt)
        j = min(N, i0 + n)
        y[i0:j] += (seg * env)[: j - i0]
    # soft plucked arpeggio, a few notes per bar
    for i in range(int(DUR / (bar / 4))):
        ch = chords[(i // 4) % 4]
        f = ch[(i * 3) % len(ch)] * 2
        i0 = int(i * bar / 4 * SR)
        n = int(1.2 * SR)
        tt = np.arange(n) / SR
        seg = (np.sin(2 * np.pi * f * tt) + 0.3 * np.sin(4 * np.pi * f * tt)) * np.exp(-tt * 3.5) * np.minimum(1, tt / 0.004)
        j = min(N, i0 + n)
        y[i0:j] += seg[: j - i0] * 1.6
    y = sosfilt(butter(2, 2200, "lowpass", fs=SR, output="sos"), y)
    y /= np.abs(y).max()
    fade = np.minimum(1, t / 2.0) * np.minimum(1, (DUR - t) / 2.5)
    return y * fade


music = pad()
# duck under the clicks: envelope follower, fast attack, slow release
env = np.abs(clicks[0]) + np.abs(clicks[1])
env = sosfilt(butter(1, 6, "lowpass", fs=SR, output="sos"), env)
env /= np.percentile(env, 99.5) + 1e-9
duck = 1 - 0.6 * np.clip(env, 0, 1)


def rms_db(x):
    return 20 * np.log10(np.sqrt(np.mean(np.square(x))) + 1e-12)


# levels: the domino run sits around -20 dBFS RMS, the pad about 12 dB under it
fx = clicks + other
run = (Tv > 2) & (Tv < 30)
g = 10 ** ((-20 - rms_db(fx[:, run])) / 20)
fx *= g
music *= 10 ** ((-33 - rms_db(music[run])) / 20)
mix = fx.copy()
mix[0] += music * duck
mix[1] += music * duck * 0.98
# soft limiter with a -1 dBFS ceiling
ceil = 10 ** (-1 / 20)
mix = ceil * np.tanh(mix / ceil)
print("levels dBFS rms: run", round(rms_db(mix[:, run]), 1), "music", round(rms_db(music[run] * duck[run]), 1), "peak", round(20 * np.log10(np.abs(mix).max()), 1))

import soundfile as sf

wav = OUT / "audio.wav"
sf.write(wav, mix.T.astype(np.float32), SR, subtype="PCM_16")
print(f"wrote {wav}: {len(expected)} clicks")

# ----------------------------------------------------------- librosa check ----
import librosa

mono_clicks = (clicks[0] + clicks[1]).astype(np.float32)
hop = 128
onsets = librosa.onset.onset_detect(y=mono_clicks, sr=SR, hop_length=hop, units="time", backtrack=True, delta=0.02, wait=1)
exp = np.array(sorted(expected))
err = np.array([np.min(np.abs(exp - o)) for o in onsets]) if len(onsets) else np.array([np.inf])
# each expected click should also land on the frame that shows it
frame_err = np.abs(exp * FPS - np.round(exp * FPS)) / FPS
report = {
    "clicks_expected": int(len(exp)),
    "onsets_detected": int(len(onsets)),
    "median_offset_ms": round(float(np.median(err)) * 1000, 2),
    "p95_offset_ms": round(float(np.percentile(err, 95)) * 1000, 2),
    "onsets_within_half_frame_pct": round(float(np.mean(err <= 0.5 / FPS)) * 100, 1),
    "max_click_to_nearest_frame_ms": round(float(frame_err.max()) * 1000, 2),
}
(OUT / "sync_report.json").write_text(json.dumps(report, indent=2))
print("librosa sync check:", json.dumps(report))
if report["onsets_within_half_frame_pct"] < 95:
    print("WARNING: clicks drift from the frames", file=sys.stderr)

# -------------------------------------------------------------------- mux ----
silent = OUT / "video-silent.mp4"
final = OUT / "domino-short.mp4"
if silent.exists():
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(silent), "-i", str(wav), "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", str(final)], check=True)
    print(f"wrote {final}")
else:
    print("no out/video-silent.mp4 yet: run scripts/render.mjs, then this again")
