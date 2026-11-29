"""Inspect local MP3 energy changes to find a candidate electronic-section cue."""
import numpy as np
from build_motion_cues import MP3S, RATE, ROOT, decode

for song_id, filename in MP3S:
    samples = decode(ROOT / "assets" / "audio" / filename)
    records = []
    for second in range(len(samples) // RATE):
        block = samples[second*RATE:(second+1)*RATE]
        spectrum = np.abs(np.fft.rfft(block)) ** 2
        freqs = np.fft.rfftfreq(len(block), 1 / RATE)
        total = spectrum.sum()
        bass = spectrum[(freqs >= 40) & (freqs < 250)].sum() / total
        treble = spectrum[(freqs >= 2500) & (freqs < 9000)].sum() / total
        rms = np.sqrt(np.mean(block * block))
        records.append((rms, bass, treble))
    data = np.array(records)
    print("\n", song_id, "duration", len(records))
    print("  5s samples [time,rms,bass,treble]:")
    print(" ", [(t, *np.round(data[t], 3)) for t in range(0, len(data), 5)])
    # Positive change in low-end pulse and top-end percussion is a possible
    # entry into a denser electronic arrangement, but not a genre classifier.
    score = data[:, 0] * (data[:, 1] + data[:, 2])
    delta = np.convolve(score, np.ones(4)/4, mode="same") - np.convolve(score, np.ones(12)/12, mode="same")
    changes = np.argsort(delta[5:-5])[-8:] + 5
    print("  strongest density increases", sorted([(int(t), round(float(delta[t]), 4)) for t in changes]))
