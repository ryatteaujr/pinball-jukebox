"""Verify the B2 edit ends on the final broom contact without a long fade or click."""
from array import array
import json
import math
from pathlib import Path
import subprocess

root = Path(__file__).resolve().parents[1]
ffmpeg = root.parent / 'Tools/FFmpeg/ffmpeg.exe'
song = root / 'assets/audio/Goodman_Sing_Sing_Sing_Short.mp3'
smash = json.loads((root / 'assets/goodman-sync.json').read_text(encoding='utf-8'))['smashes'][1]
expected = smash + .095
result = subprocess.run([
    str(ffmpeg), '-v', 'error', '-i', str(song), '-ac', '1', '-ar', '16000',
    '-f', 'f32le', 'pipe:1',
], stdout=subprocess.PIPE, check=True)
samples = array('f')
samples.frombytes(result.stdout)
duration = len(samples) / 16000
assert abs(duration - expected) < .005, f'Cut {duration:.4f}s misses broom slam {smash:.4f}s'
tail = samples[-800:]
rms = math.sqrt(sum(value*value for value in tail) / len(tail))
assert rms > .02, f'Final 50 ms is too quiet ({rms:.4f}); the edit may still fade'
endpoint = abs(samples[-1])
assert endpoint < .025, f'Endpoint jumps to silence from {endpoint:.3f}; audible click risk'
print(f'B2 ends {duration:.4f}s, {round((duration - smash) * 1000)} ms after broom slam; final 50 ms RMS {rms:.3f}; endpoint {endpoint:.4f}')
