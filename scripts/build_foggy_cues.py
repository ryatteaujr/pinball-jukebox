"""Estimate the dance pulse and banjo attack cues from the B1 recording."""
import json
from pathlib import Path
import subprocess
import numpy as np
from scipy.ndimage import median_filter, gaussian_filter1d
from scipy.signal import find_peaks, correlate

root=Path(__file__).resolve().parents[1]
rate,hop,win=12000,120,512
pcm=subprocess.check_output([str(root.parent/'Tools/FFmpeg/ffmpeg.exe'),'-v','error','-i',
    str(root/'assets/audio/Foggy_Mountain_Breakdown.mp3'),'-ac','1','-ar',str(rate),'-f','f32le','pipe:1'])
samples=np.frombuffer(pcm,dtype='<f4')
frames=np.lib.stride_tricks.sliding_window_view(samples,win)[::hop]
spec=np.abs(np.fft.rfft(frames*np.hanning(win)))
freq=np.fft.rfftfreq(win,1/rate)
def flux(lo,hi):
    band=np.log1p(4*spec[:,(freq>=lo)&(freq<=hi)])
    attack=np.maximum(0,np.diff(band,axis=0,prepend=band[:1])).mean(axis=1)
    return np.maximum(0,attack-median_filter(attack,size=35))
bass=flux(65,420)
treble=flux(700,4600)
pulse=gaussian_filter1d(bass/np.percentile(bass,95)+.25*treble/np.percentile(treble,95),1)
ac=correlate(pulse-pulse.mean(),pulse-pulse.mean(),mode='full',method='fft')[len(pulse)-1:]
period=31+int(np.argmax(ac[31:51]))
# Follow local tempo changes with continuous phase and a bounded search at each beat.
phase=max(range(period),key=lambda i:pulse[i:1200:period].mean())
beats=[phase]; stride=float(period)
while beats[-1]+stride+6 < len(pulse):
    predicted=beats[-1]+stride
    window=np.arange(round(predicted)-5,round(predicted)+6)
    chosen=int(window[np.argmax(pulse[window]-.14*np.abs(window-predicted))])
    stride=np.clip(.86*stride+.14*(chosen-beats[-1]),period*.90,period*1.1)
    beats.append(chosen)
hits=find_peaks(treble,distance=7,prominence=np.percentile(treble,76))[0]
band=(freq>=250)&(freq<1300)
picks=[]
for i in hits:
    if np.max(spec[i])<.10:continue
    region=spec[i:i+3,band].mean(axis=0)
    pitch=round(69+12*np.log2(freq[band][np.argmax(region)]/440))
    picks.append([round((i*hop+win/2)/rate,4),int(pitch)])
out=dict(duration=round(len(samples)/rate,4),beats=[round((i*hop+win/2)/rate,4) for i in beats],picks=picks)
(root/'scripts/foggy-cues.json').write_text(json.dumps(out,separators=(',',':')))
print('Duration, pulse, beat count, pick count:',out['duration'],round(6000/period,1),len(beats),len(picks))
