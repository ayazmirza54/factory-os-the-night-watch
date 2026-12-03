"""The film's score and effects as one piece: 100 BPM, D major, every hit on the beat grid.
python3 score.py out.wav [full]   teaser (index.html, 55.2 s) or the full demo (full.html, 117.6 s)
(then loudness-normalised with ffmpeg)"""
import sys
import wave

import numpy as np

FULL = sys.argv[2:] == ["full"]
# scene starts (s) for the effects, and the bar the claim lands on; picture times from index.html / full.html
AT = ({"fire": 19.2, "gate": 24.0, "line": 36.0, "forge": 43.2, "voice": 50.4, "webmcp": 57.6, "chat": 81.6, "home": 105.6} if FULL
      else {"line": 19.2, "voice": 26.4, "webmcp": 33.6, "chat": 38.4, "home": 43.2})
CLAIM_BAR = 46 if FULL else 20
QUIET = set(range(39, 42)) if FULL else set()  # full demo: "Why you can trust it" breathes, drums out
SR, BPM, DUR = 48000, 100, (CLAIM_BAR + 3) * 2.4
BEAT = 60 / BPM
N = int(SR * DUR)
t = np.arange(N) / SR
L = np.zeros(N)
R = np.zeros(N)
rng = np.random.default_rng(7)  # seeded: the score is identical every render


def hz(m):
    return 440 * 2 ** ((m - 69) / 12)


def at(sec):
    return int(round(sec * SR))


def add(sig, start, gain=1.0, pan=0.0):
    i = at(start)
    j = min(N, i + len(sig))
    if j <= i:
        return
    s = sig[: j - i] * gain
    L[i:j] += s * np.sqrt((1 - pan) / 2) * 1.41
    R[i:j] += s * np.sqrt((1 + pan) / 2) * 1.41


def env(n, a, d, sustain=1.0, r=0.0):
    e = np.ones(n) * sustain
    na, nr = int(a * SR), int(r * SR)
    if na:
        e[:na] = np.linspace(0, 1, na) ** 2
    if d:
        nd = int(d * SR)
        e[na:na + nd] = np.linspace(1, sustain, len(e[na:na + nd]))
    if nr:
        e[-nr:] *= np.linspace(1, 0, nr) ** 2
    return e


def lowpass(x, cutoff):
    a = np.exp(-2 * np.pi * cutoff / SR)
    y = np.empty_like(x)
    acc = 0.0
    for k in range(len(x)):  # one-pole, enough for soft pads
        acc = (1 - a) * x[k] + a * acc
        y[k] = acc
    return y


def pad(notes, dur, gain=1.0):
    n = int(dur * SR)
    tt = np.arange(n) / SR
    s = np.zeros(n)
    for m in notes:
        f = hz(m)
        for det in (-0.12, 0.0, 0.11):  # gently detuned partial stack
            ph = 2 * np.pi * f * (1 + det / 100) * tt
            s += np.sin(ph) + 0.28 * np.sin(2 * ph) + 0.1 * np.sin(3 * ph)
    s = lowpass(s / (len(notes) * 3), 1800)
    return s * env(n, 0.35, 0, 1, 0.5) * gain


def pluck(m, gain):
    n = int(0.55 * SR)
    tt = np.arange(n) / SR
    f = hz(m)
    s = (np.sin(2 * np.pi * f * tt) + 0.35 * np.sin(4 * np.pi * f * tt)) * np.exp(-tt * 7.5)
    return s * env(n, 0.003, 0) * gain


def kick(gain):
    n = int(0.42 * SR)
    tt = np.arange(n) / SR
    f = 46 + 70 * np.exp(-tt * 28)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-tt * 9) * gain


def hat(gain):
    n = int(0.05 * SR)
    s = np.diff(rng.standard_normal(n + 1))  # crude high-pass
    return s * np.exp(-np.arange(n) / SR * 90) * gain


def click(gain):
    n = int(0.03 * SR)
    tt = np.arange(n) / SR
    return (np.sin(2 * np.pi * 2350 * tt) * np.exp(-tt * 260) + 0.4 * np.sin(2 * np.pi * 1175 * tt) * np.exp(-tt * 180)) * gain


def tick(gain):
    n = int(0.018 * SR)
    tt = np.arange(n) / SR
    return np.sin(2 * np.pi * 1760 * tt) * np.exp(-tt * 380) * gain  # A6, in key


def whoosh(dur, gain, rising=True):
    n = int(dur * SR)
    s = rng.standard_normal(n)
    sweep = np.linspace(400, 5200, n) if rising else np.linspace(5200, 400, n)
    out = np.zeros(n)
    acc = 0.0
    for k in range(n):  # a moving one-pole band
        a = np.exp(-2 * np.pi * sweep[k] / SR)
        acc = (1 - a) * s[k] + a * acc
        out[k] = acc
    shape = np.sin(np.linspace(0, np.pi, n)) ** 1.6
    return (out - lowpass(out, 300)) * shape * gain


def boom(gain):
    n = int(2.6 * SR)
    tt = np.arange(n) / SR
    f = 38 + 40 * np.exp(-tt * 10)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-tt * 1.8) * gain


B = lambda i: i * BEAT  # beat index -> seconds (never accumulated, so no drift)
BAR = lambda i: i * 4 * BEAT

# ---- bars 0-3 (0-9.6 s): 03:07, the old way. A low drone and a heartbeat, near silence.
drone = np.sin(2 * np.pi * hz(38) * t[: at(9.6)]) * env(at(9.6), 1.2, 0, 1, 0.8)
add(drone, 0, 0.16)
add(pad([50, 57], 9.6), 0, 0.10)
for b in range(16):
    add(kick(0.30), B(b) if b % 2 == 0 else B(b) + 0.18, 1 if b % 2 == 0 else 0.55)
for k in range(28):  # soft key ticks as the log scrolls (S2, 4.8-8.2 s), on 16ths
    add(tick(0.06 + 0.02 * (k % 3)), 4.8 + k * BEAT / 4, pan=(k % 5 - 2) * 0.15)

# ---- bars 4 to the claim: Night Watch. Chords open: Dmaj9 Bm9 Gmaj7 A6sus, a pluck arp, soft drums.
prog = [[50, 54, 57, 61, 64], [47, 50, 54, 57, 61], [43, 47, 50, 54, 59], [45, 50, 52, 54, 57]]
arp_pat = [0, 2, 4, 3, 1, 3, 4, 2]
for bar in range(4, CLAIM_BAR):
    chord = prog[(bar - 4) % 4]
    add(pad(chord, 4 * BEAT + 0.5, 0.20), BAR(bar), pan=-0.1)
    add(np.sin(2 * np.pi * hz(chord[0] - 12) * t[: at(4 * BEAT)]) * env(at(4 * BEAT), 0.02, 0.6, 0.55, 0.1), BAR(bar), 0.20)
    for e in range(8):
        add(pluck(chord[arp_pat[e]] + 12, 0.13 if bar > 5 else 0.09), BAR(bar) + e * BEAT / 2, pan=0.35 if e % 2 else -0.35)
    if bar in QUIET:
        continue
    for b in range(4):
        if b in (0, 2):
            add(kick(0.42), BAR(bar) + B(b))
        if bar >= 6:
            add(hat(0.05), BAR(bar) + B(b) + BEAT / 2, pan=0.2)
add(whoosh(0.9, 0.22), 9.6 - 0.7)  # into the reveal

# ---- effects on real on-screen actions (picture times from SPEC.md)
add(click(0.5), AT["line"] + 4.4 + 1 / 30)     # Approve in the Drafting bay
add(click(0.5), AT["voice"] + 1.2 + 1 / 30)    # Autopilot Start
add(whoosh(0.5, 0.2), AT["voice"] + 1.25)      # zoom through the button
add(whoosh(0.4, 0.16), AT["webmcp"] + 0.95)    # WebMCP: the ask gives way to the real Control Room
add(click(0.42), AT["webmcp"] + 1.45)          # highlight() lights the NW-0003 card
add(pluck(81, 0.12), AT["webmcp"] + 1.5)
for k in range(6):                             # the page's tools arrive, one pluck each, on 16ths
    add(pluck([74, 78, 81, 85, 81, 78][k], 0.07), AT["webmcp"] + 3.2 + k * BEAT / 4, pan=(k - 2.5) * 0.12)
add(click(0.5), AT["chat"] + 1.2 + 1 / 30)     # Open incident
add(whoosh(0.45, 0.16), AT["line"] + 1.3)      # the Office Line floor rises in over the page
for sec in (1.2, 2.6):                          # the landing page scrolls: product tour, then the pipeline
    add(whoosh(0.6, 0.15), AT["home"] + sec)
if FULL:
    add(click(0.5), AT["fire"] + 1.4 + 1 / 30)     # Fire a test failure
    add(whoosh(0.4, 0.14), AT["fire"] + 2.45)      # it lands in the queue
    add(click(0.5), AT["gate"] + 1.4 + 1 / 30)     # Start voice gate
    add(pluck(81, 0.1), AT["gate"] + 2.0)          # "confirm rerun"
    add(whoosh(0.45, 0.14), AT["forge"] + 1.8)     # down the line to the Code Forge
for k, sec in enumerate([17.4, 17.55, 17.7]):  # the camera settles on the three real tiers
    add(pluck(74 + [0, 4, 7][k], 0.12), sec)

# ---- the claim (one bar). Drums drop, a riser into the mark.
CLAIM = BAR(CLAIM_BAR)
add(pad(prog[0], 2.4 + 0.4, 0.18), CLAIM)
add(whoosh(2.3, 0.30, rising=True), CLAIM + 0.05)
riser = np.sin(2 * np.pi * np.cumsum(np.linspace(hz(62), hz(74), at(2.3))) / SR) * np.linspace(0, 1, at(2.3)) ** 2
add(riser, CLAIM + 0.05, 0.08)

# ---- the last two bars: the mark lands. Impact, then a held Dmaj9 and a last arp, fade on the bar line.
add(boom(0.55), CLAIM + 2.4)
add(kick(0.5), CLAIM + 2.4)
end = pad([38, 50, 54, 57, 61, 64], 4.8, 0.24)
end *= np.r_[np.ones(len(end) - at(1.4)), np.linspace(1, 0, at(1.4)) ** 2]
add(end, CLAIM + 2.4)
for e, m in enumerate([74, 78, 81, 85, 88, 85]):
    add(pluck(m, 0.10), CLAIM + 2.4 + 0.6 + e * BEAT / 2, pan=0.3 if e % 2 else -0.3)

mix = np.stack([L, R], axis=1)
mix /= np.max(np.abs(mix)) * 1.12
with wave.open(sys.argv[1], "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes((mix * 32767).astype("<i2").tobytes())
print("wrote", sys.argv[1], f"{DUR:.1f}s")
