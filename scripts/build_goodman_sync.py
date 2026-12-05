"""Match the baked broom poses to the complete 1937 RCA performance."""
import json
import subprocess
from pathlib import Path

import numpy as np
from scipy.ndimage import gaussian_filter1d, median_filter, uniform_filter1d
from scipy.signal import correlate, find_peaks

ROOT = Path(__file__).resolve().parents[1]
AUDIO = ROOT/'assets/audio/Goodman_Sing_Sing_Sing_1937.mp3'
STEP = .01


def measure():
    rate, hop, window = 12000, 120, 512
    raw = subprocess.check_output([str(ROOT.parent/'Tools/FFmpeg/ffmpeg.exe'),'-v','error',
                                  '-i',str(AUDIO),'-ac','1','-ar',str(rate),'-f','f32le','pipe:1'])
    samples = np.frombuffer(raw,'<f4')
    frames = np.lib.stride_tricks.sliding_window_view(samples,window)[::hop]
    freqs = np.fft.rfftfreq(window,1/rate)
    flux = np.zeros((len(frames),3))
    previous = np.zeros(len(freqs))
    for start in range(0,len(frames),2048):
        chunk = frames[start:start+2048]*np.hanning(window)
        bands = np.log1p(6*np.abs(np.fft.rfft(chunk)))
        rise = np.maximum(0,np.diff(bands,axis=0,prepend=previous[None,:]))
        previous = bands[-1]
        for i,(low,high) in enumerate([(46,260),(260,1700),(1700,5800)]):
            flux[start:start+len(chunk),i] = rise[:,(freqs>=low)&(freqs<high)].mean(axis=1)
    flux = np.maximum(0,flux-median_filter(flux,size=(27,1)))
    strength = gaussian_filter1d((flux/np.maximum(.001,np.percentile(flux,95,axis=0))) @ [1,.53,.59],.7)
    weight = strength/np.maximum(.65,uniform_filter1d(strength,600)*3.4)
    # Follow the live tempo in short overlapping windows using several pulse harmonics.
    centers = np.arange(0,len(weight),400)
    periods = np.arange(24,39)
    evidence = []
    for i in centers:
        section = weight[max(0,i-650):min(len(weight),i+650)]
        section = section-section.mean()
        ac = correlate(section,section,mode='full',method='fft')[len(section)-1:]
        evidence.append((ac[periods]+.7*ac[2*periods]+.4*ac[4*periods])/max(1,ac[0]))
    changes = .12*np.abs(periods[:,None]-periods)
    scores = evidence[0]
    history = []
    for row in evidence[1:]:
        choices = scores[:,None]-changes
        history.append(choices.argmax(axis=0))
        scores = row+choices.max(axis=0)
    path = [scores.argmax()]
    for back in reversed(history): path.append(back[path[-1]])
    tempo = np.interp(np.arange(len(weight)),centers,periods[path[::-1]])

    # Dynamic programming chooses a phase across fills and small tempo fluctuations.
    score = np.zeros(len(weight))
    prior = np.full(len(weight),-1,int)
    for i in range(19,len(weight)):
        period = tempo[i]
        lags = np.arange(max(19,round(.78*period)),min(i,round(1.24*period))+1)
        if not len(lags): continue
        candidate = score[i-lags]-42*np.log(lags/period)**2
        j = candidate.argmax()
        score[i] = np.clip(weight[i],0,3.3)+candidate[j]
        prior[i] = i-lags[j]
    peaks = find_peaks(strength,distance=8,prominence=.18)[0]
    end = peaks[strength[peaks]>.7][-1]
    i = max(range(max(0,end-25),end+1),key=score.__getitem__)
    ticks = []
    while i>=0:
        ticks.append(i)
        i = prior[i]
    offset = window/(2*rate)
    return (np.array(ticks[::-1])*STEP+offset, peaks*STEP+offset, strength[peaks],
            len(samples)/rate, end*STEP+offset)


def contact_score(beats, peaks, energy, smashes):
    first, last = beats[0]-.12, smashes[-1]
    pulses = np.round(beats[(beats >= first) & (beats <= last)], 4)
    # Capture quieter passages using local salience as well as absolute attack energy.
    local = median_filter(energy, size=43)
    events = {}
    for t, power, background in zip(peaks, energy, local):
        if first <= t <= last+.0001 and (power >= 1.10 or power > max(.42,1.23*background)):
            events[round(float(t),4)] = float(power)
    for beat in pulses:
        if not any(abs(t-beat) <= .046 for t in events):
            events[float(beat)] = .52
    for t in smashes:
        events[t] = 12
    # Leave room to lift for the big overhead strokes. Interleave quieter
    # subdivisions between two sections so each bristle plant lasts 90 ms.
    masks = {}
    busy = [[] for _ in range(5)]
    for t, power in sorted(events.items(), key=lambda item: -item[1]):
        hero = t in smashes
        if not hero and any(0 < h-t < .43 for h in smashes):
            continue
        available = [i for i, times in enumerate(busy)
                     if not any(abs(other-t) < .128 for other in times)]
        if not available:
            continue
        ensemble = hero or power >= 1.68
        if ensemble:
            players = available
        else:
            parity = int(np.searchsorted(pulses,t+.04)) % 2
            players = [i for i in available if i%2 == parity] or available[:1]
        for i in players:
            busy[i].append(t)
        lift = 2.68 if hero else min(.83, .13+.12*power+.085*max(0,power-1.4))
        masks[t] = [sum(1<<i for i in players), round(lift,3)]
    # Let one dancer answer a close fill while the others hold the preceding
    # accent. Keep the largest band hits and the overhead windups intact.
    for t, power in sorted(events.items(), key=lambda item: -item[1]):
        if t in masks or power < 1.1 or any(0 < h-t < .43 for h in smashes):
            continue
        lead = int(np.searchsorted(pulses,t))//8 % 5
        for shift in range(5):
            player = (lead+shift) % 5
            blocked = [other for other in busy[player] if abs(other-t) < .128]
            if any(events[other] >= 2.5 or masks[other][0].bit_count() < 3 for other in blocked):
                continue
            bit = 1 << player
            for other in blocked:
                masks[other][0] &= ~bit
                busy[player].remove(other)
            busy[player].append(t)
            masks[t] = [bit, round(min(.43,.13+.12*power),3)]
            break
    # Grid-only entries document pulses which share a nearby recorded transient.
    return [[t, *masks.get(t,[0,0])] for t in sorted(set(pulses) | set(masks))]


def build():
    beats, peaks, energy, duration, end = measure()
    first = peaks[energy > 1][0]
    beats = beats[np.argmin(abs(beats - first)):]
    source = json.loads((ROOT/'scripts/broom-cues.json').read_text())
    poses = np.array(source['beats'])
    strikes, smashes = set(), set()
    for times, indices in [([s[0] for s in source['strokes']], strikes),
                           (source['smashes'], smashes)]:
        for t in times:
            index = int(np.argmin(abs(poses-t)))
            poses[index] = round(t*24)/24
            indices.add(index)

    # Each of these returns to the same five stage marks after ten exchanges.
    # Even beat differences preserve the leading foot at each transition.
    cuts = [(126,0), (136,8), (146,18), (126,0), (126,0), (126,0)]
    indices, outgoing = [], {}
    start = 0
    for stop, restart in cuts:
        indices.extend(range(start, stop))
        outgoing[len(indices)] = poses[stop]
        start = restart
    indices.extend(range(start,len(poses)))
    timeline = np.arange(len(indices))
    ticks = np.rint(timeline*(len(beats)-1)/(len(indices)-1)).astype(int)
    base = beats[ticks]
    hero = [k for k,idx in enumerate(indices) if idx in smashes]
    # Find a pronounced attack for each overhead drop. Move its approach and
    # recovery with it so the lift remains fluid through the live drum fills.
    anchors, offsets = [0], [first-base[0]]
    for k in hero:
        closing = k == len(indices)-1
        window = (peaks >= end-.7) & (peaks <= end) if closing else abs(peaks-base[k]) < 1.35
        nearby = np.flatnonzero(window)
        best = nearby[np.argmax(energy[nearby] / (1+.17*abs(peaks[nearby]-base[k])))]
        for j in [k-9, k, k+9]:
            if j < len(indices) and j > anchors[-1]:
                anchors.append(j)
                offsets.append(peaks[best]-base[k] if j==k else 0)
    times = base + np.interp(timeline,anchors,offsets)
    smashes = [round(float(times[k]),4) for k in hero]
    # Only the walking and formation changes use this broad phrase clock.
    # Slopes for each forward section are interpolated independently at the joins.
    from scipy.interpolate import PchipInterpolator
    formation = []
    boundaries = [0,*outgoing,len(indices)-1]
    for a,b in zip(boundaries,boundaries[1:]):
        keep = sorted({a,b,*range(a+12,b-5,12),*(k for k in hero if a < k < b)})
        src = [float(poses[indices[k]]) for k in keep]
        src[-1] = float(outgoing.get(b,src[-1]))
        song = times[keep]
        slopes = PchipInterpolator(song,src).derivative()(song)
        formation.append([[round(float(t),4),round(y,5),round(float(m),6)]
                          for t,y,m in zip(song,src,slopes)])
    knots = contact_score(beats, peaks, energy, smashes)
    data = dict(knots=knots, formation=formation, smashes=smashes, duration=round(duration,4))
    (ROOT/'assets/goodman-sync.json').write_text(json.dumps(data,separators=(',',':'))+'\n')
    print(len(knots),'grid points;',sum(mask != 0 for _,mask,_ in knots),'strikes;',
          sum(mask == 31 for _,mask,_ in knots),'unison strikes')


if __name__=='__main__':
    build()
