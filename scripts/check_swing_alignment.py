"""Compare local swing reference transients with the jukebox recording."""
from pathlib import Path
import subprocess

import numpy as np
from scipy.signal import stft

ROOT = Path(__file__).resolve().parents[1]
FFMPEG = ROOT.parent / 'Tools/FFmpeg/ffmpeg.exe'


def flux(path: Path) -> np.ndarray:
    result = subprocess.run(
        [str(FFMPEG), '-hide_banner', '-loglevel', 'error', '-i', str(path),
         '-vn', '-ac', '1', '-ar', '8000', '-f', 'f32le', 'pipe:1'],
        check=True, capture_output=True,
    )
    audio = np.frombuffer(result.stdout, dtype='<f4')
    _, _, spectrogram = stft(audio, fs=8000, nperseg=1024, noverlap=944)
    log_magnitude = np.log1p(np.abs(spectrogram) * 300)
    return np.maximum(np.diff(log_magnitude, axis=1), 0).mean(axis=0)


reference = flux(ROOT / 'references/viellebee-swing-reference.mp4')
song = flux(ROOT / 'assets/audio/Goodman_Sing_Sing_Sing_Short.mp3')
reference -= reference.mean()
reference /= max(reference.std(), 1e-9)
window = len(reference)
scores = []
for start in range(4000, min(6000, len(song) - window)):
    sample = song[start:start + window]
    sample = (sample - sample.mean()) / max(sample.std(), 1e-9)
    scores.append((float(np.dot(reference, sample) / window), start / 100))
for score, second in sorted(scores, reverse=True)[:15]:
    print(f'{second:.2f}s: {score:.3f}')
for second in (47.66, 52.10, 53.0):
    score = scores[round(second * 100) - 4000][0]
    print(f'candidate {second:.2f}s: {score:.3f}')
