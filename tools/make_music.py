#!/usr/bin/env python3
"""Kurulum müziği (installer/music.wav): bu proje için yazılmış, kodla üretilen kısa ve neşeli bir döngü.
Ukulele (telli çalgı modeli), marimba ezgisi, yumuşak bas ve parmak şıklatma; hafif seste, kesintisiz döner.
Çalıştırma: python3 tools/make_music.py   (numpy gerekir)"""
import pathlib, wave
import numpy as np

SR, BPM = 22050, 116
BEAT = 60 / BPM; BARS = 12; N = int(round(BARS * 4 * BEAT * SR))
rng = np.random.default_rng(7)
mix = np.zeros(N)
f = lambda m: 440 * 2 ** ((m - 69) / 12)

def put(sig, t, g=1.0):
    """Döngünün sonuna taşan kuyruk başa eklenir: dikiş duyulmaz."""
    i = int(round(t * SR)); idx = (i + np.arange(len(sig))) % N
    np.add.at(mix, idx, sig * g)

def pluck(m, dur=0.9, bright=0.5):
    n = int(dur * SR); p = SR / f(m); L = int(p) + 1; real = L - (1 - bright)     # süzgecin kayması perdeyi düşürmesin
    b = rng.uniform(-1, 1, L); b = np.convolve(np.r_[b, b], np.ones(3) / 3, "same")[:L]; b -= b.mean()
    raw = np.empty(int(n * 1.05) + 4)
    for i in range(len(raw)):
        raw[i] = b[i % L]; b[i % L] = (bright * b[i % L] + (1 - bright) * b[(i + 1) % L]) * 0.994
    out = np.interp(np.arange(n) * real / p, np.arange(len(raw)), raw)                        # tam perdeye getir
    return out * np.minimum(1, np.arange(n)[::-1] / (0.05 * SR))

def marimba(m, dur=0.7):
    t = np.arange(int(dur * SR)) / SR; w = 2 * np.pi * f(m)
    s = np.sin(w * t) * np.exp(-6 * t) + 0.28 * np.sin(3.93 * w * t) * np.exp(-16 * t) + 0.08 * np.sin(9.2 * w * t) * np.exp(-34 * t)
    return s * np.minimum(1, t / 0.003)

def bass(m, dur=0.55):
    t = np.arange(int(dur * SR)) / SR; w = 2 * np.pi * f(m)
    return (np.sin(w * t) + 0.25 * np.sin(2 * w * t)) * np.exp(-4 * t) * np.minimum(1, t / 0.006) * np.minimum(1, (dur - t) / 0.05)

def snap():
    t = np.arange(int(0.07 * SR)) / SR; n = rng.normal(0, 1, len(t)); n = n - np.convolve(n, np.ones(5) / 5, "same")
    return n * np.exp(-70 * t)

C, G, Am, F = ([60, 64, 67, 72], 48), ([59, 62, 67, 71], 43), ([57, 60, 64, 69], 45), ([57, 60, 65, 69], 41)
prog = [C, G, Am, F, C, G, F, G, F, G, C, C]
# (vuruş, nota) - her ölçü 4 vuruş
tune = [[(0, 76), (1, 79), (1.5, 76), (2.5, 74), (3, 72)], [(0, 74), (1, 71), (2, 74), (3, 79)],
        [(0, 76), (.5, 77), (1, 76), (2, 72), (3, 69)], [(0, 72), (1, 77), (1.5, 76), (2.5, 74), (3, 72)],
        [(0, 76), (1, 79), (1.5, 76), (2.5, 79), (3, 84)], [(0, 83), (1, 79), (2, 74), (3, 76)],
        [(0, 77), (.5, 76), (1, 74), (2, 72), (3, 69)], [(0, 71), (1, 74), (2, 79), (3, 77)],
        [(0, 81), (1, 77), (1.5, 79), (2.5, 81), (3, 77)], [(0, 79), (1, 74), (2, 79), (3, 83)],
        [(0, 84), (1, 79), (1.5, 76), (2, 79), (3, 72)], [(0, 76), (.5, 74), (1, 72)]]
for b, ((ch, root), mel) in enumerate(zip(prog, tune)):
    t0 = b * 4 * BEAT
    for beat, g in ((0, 1), (1, .7), (1.5, .55), (2.5, .75), (3, .7), (3.5, .5)):      # calypso tıngırtısı
        order = ch if beat in (0, 1, 2.5, 3) else ch[::-1]
        for k, m in enumerate(order): put(pluck(m), t0 + beat * BEAT + k * 0.013, 0.16 * g)
    for beat, m in ((0, root), (2, root + 7), (3, root + 12)): put(bass(m), t0 + beat * BEAT, 0.34)
    for beat in (1, 3): put(snap(), t0 + beat * BEAT, 0.10)
    for beat, m in mel: put(marimba(m), t0 + beat * BEAT, 0.42)
mix = np.tanh(mix * 1.1); mix *= 0.17 / np.abs(mix).max()                              # hafif ses (tepe -15 dB)
out = pathlib.Path(__file__).resolve().parent.parent / "installer" / "music.wav"
with wave.open(str(out), "wb") as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix * 32767).round().astype("<i2").tobytes())
print(f"{out.name}: {N / SR:.1f} sn, {out.stat().st_size / 1024:.0f} KB, RMS {20 * np.log10(np.sqrt((mix ** 2).mean())):.1f} dB")
