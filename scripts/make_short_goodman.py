"""End the Goodman edit on the final broom landing with a tiny de-click ramp."""
import json
from array import array
import math
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'assets/audio/Goodman_Sing_Sing_Sing_1937.mp3'
OUTPUT = ROOT / 'assets/audio/Goodman_Sing_Sing_Sing_Short.mp3'
FFMPEG = ROOT.parent / 'Tools/FFmpeg/ffmpeg.exe'
SYNC = ROOT / 'assets/goodman-sync.json'
final_slam = json.loads(SYNC.read_text(encoding='utf-8'))['smashes'][1]
# Keep the broom attack, then stop at the quietest nearby stereo sample. An
# inaudible 3 ms de-click ramp protects the MP3 encode from a terminal pop.
target = final_slam + .095
rate = 44100
window_start = math.floor((target - .015) * 100) / 100
raw = subprocess.run([
    str(FFMPEG), '-v', 'error', '-i', str(SOURCE),
    '-af', f'atrim=start={window_start:.2f}:end={window_start + .04:.2f}',
    '-ac', '2', '-ar', str(rate), '-f', 'f32le', 'pipe:1',
], stdout=subprocess.PIPE, check=True).stdout
samples = array('f')
samples.frombytes(raw)
choices = []
for index in range(len(samples) // 2):
    time = window_start + index / rate
    if abs(time - target) <= .004:
        left, right = samples[2 * index:2 * index + 2]
        choices.append((max(abs(left), abs(right)), time))
quietness, end_time = min(choices)
if quietness > .01:
    raise RuntimeError(f'No quiet cut near final broom slam: {quietness:.3f}')

subprocess.run([
    str(FFMPEG), '-hide_banner', '-loglevel', 'error', '-y',
    '-i', str(SOURCE), '-af',
    f'atrim=end={end_time:.9f},asetpts=PTS-STARTPTS,afade=t=out:st={end_time - .003:.9f}:d=0.003',
    '-codec:a', 'libmp3lame', '-q:a', '2', str(OUTPUT),
], check=True)
print(f'{OUTPUT} cut at {end_time:.6f}s after the final broom slam at {final_slam:.4f}s; stereo endpoint level {quietness:.4f}')
