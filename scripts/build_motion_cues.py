"""Extract approximate pitched-note attacks from the supplied local MP3s.

This is a visual cue generator, not a transcription. It uses spectral changes
in the melody register and maps the strongest pitch to one of 13 model bars.
"""
from __future__ import annotations

import json
import subprocess
from pathlib import Path

import numpy as np
from scipy.signal import find_peaks, stft

ROOT = Path(__file__).resolve().parents[1]
FFMPEG = ROOT.parent / "Tools" / "FFmpeg" / "ffmpeg.exe"
RATE = 22050
HOP = 256
MP3S = [
    ("popcorn", "Popcorn_Six_Instrument_Cover.mp3"),
    ("entertainer", "The_Entertainer_Six_Instrument_Cover.mp3"),
    ("imperial", "The_Imperial_March_Six_Instrument_Cover.mp3"),
    ("pokemon", "Pokemon_Theme_Six_Instrument_Cover.mp3"),
]
# First sustained bass-beat entrance measured in 100 ms windows of the two
# recordings the user identified as containing an electronic section.
ELECTRONIC_ENTRY = {"popcorn": 7.7, "pokemon": 3.4}


def decode(path: Path) -> np.ndarray:
    result = subprocess.run(
        [str(FFMPEG), "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(RATE),
         "-f", "f32le", "pipe:1"], capture_output=True, check=True
    )
    return np.frombuffer(result.stdout, dtype="<f4")


def extract(path: Path) -> list[list[float | int]]:
    samples = decode(path)
    frequencies, times, spectrum = stft(samples, fs=RATE, nperseg=4096,
                                         noverlap=4096-HOP, boundary=None)
    magnitudes = np.abs(spectrum)
    melody = (frequencies >= 320) & (frequencies <= 2300)
    bright = np.log1p(magnitudes[melody] * 1000)
    # Positive spectral change favors new pitched attacks over sustained notes.
    flux = np.maximum(0, np.diff(bright, axis=1)).mean(axis=0)
    flux = np.r_[0, flux]
    smooth = np.convolve(flux, np.ones(5) / 5, mode="same")
    floor = np.percentile(smooth, 40)
    peak_height = max(float(np.percentile(smooth, 68)), floor * 1.5)
    peaks, _ = find_peaks(smooth, height=peak_height,
                          prominence=max(float(np.percentile(smooth, 45)), 0.015),
                          distance=int(0.105 * RATE / HOP))
    cues: list[list[float | int]] = []
    last_time = -1.0
    for frame in peaks:
        t = float(times[frame])
        if t < .08 or t - last_time < .105:
            continue
        # Attack + short sustain; the highest salient pitched partial is a
        # useful but imperfect proxy for a xylophone/vibraphone note.
        end = min(frame + 9, magnitudes.shape[1])
        start = min(frame + 2, end - 1)
        before = magnitudes[:, max(0, frame-7):max(1, frame-2)].mean(axis=1)
        band = np.maximum(0, magnitudes[:, start:end].mean(axis=1) - before)
        valid = (frequencies >= 220) & (frequencies <= 1200)
        candidates = np.where(valid)[0]
        if not len(candidates):
            continue
        strengths = band[candidates]
        strongest = int(candidates[np.argmax(strengths)])
        frequency = float(frequencies[strongest])
        midi = int(round(69 + 12 * np.log2(frequency / 440)))
        cues.append([round(t, 3), 0, midi])
        last_time = t
    # The 13 bars are modeled by relative size, with no measured tuning.
    # Spread each recording's melodic register across the visible row.
    notes = np.array([cue[2] for cue in cues])
    low, high = np.percentile(notes, [10, 90])
    span = max(8.0, high - low)
    for cue in cues:
        cue[1] = int(np.clip(round((cue[2] - low) * 12 / span), 0, 12))
    return cues


def main() -> None:
    songs = {}
    beats = {}
    for song_id, filename in MP3S:
        cues = extract(ROOT / "assets" / "audio" / filename)
        songs[song_id] = cues
        intervals = np.diff([cue[0] for cue in cues])
        subdivisions = intervals[(intervals >= .12) & (intervals <= .32)]
        bins = np.round(subdivisions / .01) * .01
        subdivision = float(np.median(subdivisions[np.abs(bins - np.bincount(
            np.round(bins * 100).astype(int)).argmax() / 100) <= .015]))
        beat = subdivision * (4 if subdivision < .19 else 2)
        beats[song_id] = [round(beat, 3), cues[0][0]]
        print(f"{song_id}: {len(cues)} note attacks, {cues[:12]}")
    output = ROOT / "assets" / "motion-cues.json"
    output.write_text(json.dumps({"version": 2, "source": "local MP3 spectral attacks",
                                  "bars": 13, "beats": beats, "electronicEntry": ELECTRONIC_ENTRY,
                                  "songs": songs}, separators=(",", ":")),
                      encoding="utf-8")
    print(output)


if __name__ == "__main__":
    main()
