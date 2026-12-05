"""Render the local trio and the note events for its Blender performers."""
from functools import lru_cache
import json
from pathlib import Path
import subprocess

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
FFMPEG = ROOT.parent / 'Tools/FFmpeg/ffmpeg.exe'
RATE = 44100
BEAT = 60 / 160
BARS = 32
parts = {name: [] for name in ('piano', 'bass', 'guitar')}


def play(role, beat, notes, length, level):
    parts[role].append([round(.12 + beat * BEAT, 5), list(notes),
                        round(length * BEAT, 5), level])


def melody(start):
    # A ten-bar statement. The first note belongs to the previous bar.
    a, b, c = (60, 68), (63, 70), (68, 72)
    for phrase in (0, 16):
        for beat, chord, length, accent in [
            (-.5,a,.96,.88), (.5,b,.46,.79), (1,c,.92,.98),
            (2,c,.46,.92), (2.5,b,.45,.78), (3,a,.93,.88),
            (4,b,1.43,.93), (5.5,a,1.92,.86)
        ]:
            play('piano', start+phrase+beat, chord, length, accent)
    for beat,chord,length in [(7.5,a,.96),(8.5,b,.46),(9,c,.89),(10,c,3.91),
                               (23.5,(63,68),1.95),(25.5,b,4.42),
                               (31.5,a,1.94),(33.5,b,4.42)]:
        play('piano', start+beat,chord,length,.90)


def ostinato(bar, root, top, previous_tie):
    # The final eighth anticipates the following bar's bass note.
    pattern = [(0,root,.46),(.5,root+7,.43),(1,top,.44),(1.5,root,.43),
               (2,root+7,.42),(2.5,top,.89)]
    for offset,n,length in pattern[int(previous_tie):]:
        play('piano',bar*4+offset,[n],length,.72 if offset in (0,1.5) else .59)


def bridge(start):
    # The left hand punctuates the first four eighths, then leaves space.
    for offset in (0,8,16):
        beat=start+offset
        for i in range(4):
            last=i==3
            chord=(63,68,75) if last else (61,65,68,73)
            root=39 if last else 37
            play('piano',beat+i*.5,chord,.40 if last else .32,.92 if last else .79)
            play('piano',beat+i*.5,(root,root+12),.34,.58)
            play('bass',beat+i*.5,[root],.39,.53)
        for off,chord,length in [(2.5,(75,80),.37),(3,(77,80),.32),(3.5,(77,80),.32),
                                  (4,(75,80),.36),(4.5,(77,80),.31),(5,(77,80),.31),
                                  (5.5,(75,80),.36),(6,(77,80),.34),(6.5,(77,80),.34),
                                  (7,(75,),.80)]:
            play('piano',beat+off,chord,length,.79)
        for off in (1.5,4.5,6.5):
            play('guitar',beat+off,[55,63,68],.41,.29)


def bass_shape(bar):
    for start in (4,22):
        if bar in (start+6,start+7):
            return 35, 47 if bar==start+6 else 44
    return 32,44 if bar%2==0 else 41


melody(4*4)
bridge(14*4)
melody(22*4)
for bar in range(BARS):
    if 14<=bar<20:
        continue
    root,top=bass_shape(bar)
    ostinato(bar,root,top,bar not in (0,20))
    if bar+1 not in (14,BARS):
        next_root,_=bass_shape(bar+1)
        play('piano',bar*4+3.5,[next_root],.92,.70)
    for off,n,length in [(0,root,1.32),(1.5,root+7,.70),(2.5,top,.68)]:
        play('bass',bar*4+off,[n],length,.46)
    if bar>=4:
        for off in (1,3):
            play('guitar',bar*4+off,[root+24,root+28,root+31],.34,.21)
for notes,gain in [([32,44],.71),([60,63,68],.93)]:
    play('piano',BARS*4,notes,2.65,gain)
play('bass',BARS*4,[32],2.1,.48)
play('guitar',BARS*4,[56,60,63],1.6,.26)

SAMPLES = Path(__file__).parent/'samples/salamander'
sample_names = {12*(int(p.stem[-1])+1)+{'C':0,'Ds':3,'Fs':6,'A':9}[p.stem[:-1]]:p
                for p in SAMPLES.glob('*.mp3')}


@lru_cache(maxsize=None)
def grand_sample(note):
    nearest=min(sample_names,key=lambda n:abs(n-note))
    speed=round(RATE*2**((note-nearest)/12))
    data=subprocess.check_output([str(FFMPEG),'-v','error','-i',str(sample_names[nearest]),
                                 '-af',f'aresample={RATE},asetrate={speed},aresample={RATE}',
                                 '-ac','2','-f','f32le','pipe:1'])
    stereo=np.frombuffer(data,dtype='<f4').reshape(-1,2)
    # Strip encoder padding and place the recorded hammer attack at the cue.
    hits=np.flatnonzero(np.max(np.abs(stereo),axis=1)>.001*np.max(np.abs(stereo)))
    return stereo[max(0,int(hits[0]) - 32):]


duration=.12+(BARS*4+4)*BEAT
mix=np.zeros((round(RATE*duration),2))
for role,events in parts.items():
    events.sort()
    for start,notes,length,level in events:
        for i,note in enumerate(notes):
            offset=round((start+i*({'guitar':.007,'piano':.0015}.get(role,0)))*RATE)
            count=min(round((length+.40)*RATE),len(mix)-offset)
            t=np.arange(count)/RATE
            release=np.exp(-np.maximum(t-length,0)*22)
            if role=='piano':
                sample=grand_sample(note)[:count]
                mix[offset:offset+len(sample)] += 2.4*level*sample*release[:len(sample),None]
            else:
                phase=2*np.pi*440*2**((note-69)/12)*t
                gains=[1,.55,.17,.05] if role=='bass' else [1,.46,.25,.14,.08,.04]
                voice=sum(g*np.sin(k*phase)*np.exp(-t*(2+k)) for k,g in enumerate(gains,1))
                env=(1-np.exp(-t*(100 if role=='bass' else 360)))*release
                pan=np.array([.36,.35]) if role=='bass' else np.array([.18,.35])
                mix[offset:offset+count]+=(level*env*voice/len(notes)**.5)[:,None]*pan
audio=ROOT/'assets/audio/Linus_and_Lucy_Robot_Trio.mp3'
pcm=(mix*(28900/np.max(np.abs(mix)))).astype('<i2')
subprocess.run([str(FFMPEG),'-loglevel','error','-y','-f','s16le','-ar',str(RATE),'-ac','2',
                '-i','pipe:0','-b:a','192k',str(audio)],input=pcm.tobytes(),check=True)
(ROOT/'assets/christmas-score.json').write_text(json.dumps(dict(duration=duration,parts=parts),separators=(',',':')))
