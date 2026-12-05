"""Bake the reference-observed Charleston cues into a 60 fps robot motion clip.

The visible poses were keyed from 10 fps contact sheets of the supplied Short.
Hidden joints and depth are art-directed. This is not automated pose capture.
"""
from __future__ import annotations

import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'assets/swing-dancer-motion.json'
FPS = 60
DURATION = 17.06
BEAT = .2805
START = 47.79
COLUMNS = [
    'time', 'x', 'z', 'yaw', 'rootY',
    'pelvisRoll', 'pelvisYaw', 'torsoRoll', 'torsoYaw', 'torsoPitch',
    'neckPitch', 'neckRoll', 'headYaw', 'headPitch',
    'armSwingL', 'armSwingR', 'armOutL', 'armOutR',
    'elbowL', 'elbowR', 'wristPitchL', 'wristPitchR',
    'wristRollL', 'wristRollR', 'fingerCurlL', 'fingerCurlR',
    'fingerSpreadL', 'fingerSpreadR',
    'legSwingL', 'legSwingR', 'legOutL', 'legOutR',
    'legTwistL', 'legTwistR', 'kneeL', 'kneeR',
    'anklePitchL', 'anklePitchR', 'contactL', 'contactR',
    *(f'petal{i}' for i in range(8)),
    'smile','mouthOpen','eyeYaw','eyePitch','blink','gripL','gripR','skirtLag',
]


def smooth(value: float, start: float, end: float) -> float:
    x = min(1., max(0., (value - start) / (end - start)))
    return x * x * (3 - 2 * x)


def window(t: float, a: float, b: float, c: float, d: float) -> float:
    return smooth(t, a, b) * (1 - smooth(t, c, d))


def set_window(p: dict, t: float, bounds: tuple, **values: float) -> None:
    weight = window(t, *bounds)
    if not weight:
        return
    for key, target in values.items():
        p[key] += (target - p[key]) * weight


def spin(t: float) -> float:
    # An unwrapped yaw preserves two complete rotations on their observed beats.
    profile = 1.10 * window(t, 4.2, 4.8, 5.15, 5.9)
    profile += 1.12 * window(t, 9.25, 9.8, 10.5, 11.2)
    return profile + math.tau * smooth(t, 6.0, 6.4) + math.tau * smooth(t, 12.5, 13.3)


def pose(t: float) -> dict:
    beat_number = math.floor(t / BEAT)
    phase = (t / BEAT) - beat_number
    pulse = math.sin(math.pi * phase)
    fast = math.tau * t / BEAT
    left_support = beat_number % 2 == 0
    p = {key: 0. for key in COLUMNS}
    p.update(
        time=t, x=.075 * math.sin(.62 * t), z=.045 * math.sin(.87 * t),
        yaw=spin(t), rootY=.028 + .04 * pulse * pulse,
        pelvisRoll=.12 * math.sin(fast), pelvisYaw=.23 * math.sin(fast + .35),
        torsoRoll=-.13 * math.sin(fast + .4), torsoYaw=-.32 * math.sin(fast + .9),
        torsoPitch=0, neckPitch=.12 * math.sin(fast + .5),
        neckRoll=.15 * math.sin(fast + .2), headYaw=.18 * math.sin(fast + .8),
        headPitch=.12 * math.sin(fast + .3),
        armSwingL=-.16 + .28 * math.sin(fast * .5),
        armSwingR=.22 + .24 * math.sin(fast * .5 + 1.6),
        armOutL=-.46 - .20 * math.sin(fast * .5),
        armOutR=.62 + .16 * math.sin(fast * .5 + .7),
        elbowL=1.15 + .25 * math.sin(fast * .5 + .5),
        elbowR=-1.48 + .22 * math.sin(fast * .5),
        wristPitchL=-.25 + .22 * math.sin(fast),
        wristPitchR=.42 + .30 * math.sin(fast + 1.1),
        wristRollL=-.14 * math.sin(fast + .7),
        wristRollR=.20 * math.sin(fast + 1.3),
        fingerCurlL=.18 + .18 * math.sin(fast),
        fingerCurlR=.30 + .22 * math.sin(fast + 1),
        fingerSpreadL=.13 + .06 * math.sin(fast),
        fingerSpreadR=.12 + .06 * math.sin(fast + .7),
        contactL=1 if left_support else 0,
        contactR=0 if left_support else 1,
    )
    free = 'R' if left_support else 'L'
    planted = 'L' if left_support else 'R'
    p['knee' + planted] = .12 + .34 * (1 - pulse * pulse)
    p['anklePitch' + planted] = .40
    back_flick = beat_number % 7 == 3
    p['legSwing' + free] = (.48 if back_flick else -.68) * pulse
    p['knee' + free] = (1.25 if back_flick else .35) * pulse
    p['legOut' + free] = (-.19 if free == 'L' else .19) * pulse
    p['anklePitch' + free] = -.55 * pulse
    p['legTwistL'] = -.19 + .08 * math.sin(fast)
    p['legTwistR'] = .19 - .08 * math.sin(fast)

    # Art-directed changes of direction from the 10 fps frame study.
    set_window(p, t, (.15, .55, 1.9, 2.25),
               armOutL=-.30, elbowL=1.75, armOutR=.72, elbowR=-1.95,
               wristPitchR=.72, neckRoll=.24)
    set_window(p, t, (2.18, 2.35, 2.85, 3.0),
               legOutL=-.45, legOutR=.45, kneeL=.7, kneeR=.7,
               armOutL=-1.1, armOutR=1.25, elbowL=.2, elbowR=-.2)
    set_window(p, t, (3.0, 3.1, 3.25, 3.42),
               legOutL=-.8, legOutR=.8, armOutL=-2.8,
               armOutR=1.55, elbowL=.05, elbowR=-.05,
               torsoPitch=-.20, fingerCurlL=0)
    set_window(p, t, (3.0, 3.1, 3.25, 3.42),
               fingerSpreadL=.34, fingerSpreadR=.25)
    set_window(p, t, (3.52, 3.7, 3.85, 4.02),
               legSwingR=.45, kneeR=1.55, armOutL=-1.5,
               armOutR=1.45, elbowL=.05, elbowR=-.05)
    set_window(p, t, (4.42, 4.62, 4.78, 4.95),
               legSwingL=-1.65, legOutL=-.32, kneeL=.05, anklePitchL=-.62,
               armOutL=-1.45, armOutR=1.55, elbowL=.05,
               elbowR=-.05, headPitch=-.38)
    set_window(p, t, (5.28, 5.45, 5.68, 5.83),
               armOutR=2.7, elbowR=0, wristPitchR=.7,
               armOutL=-.7, elbowL=1.2)
    set_window(p, t, (5.92, 6.02, 6.4, 6.52),
               armOutL=-.35, armOutR=.35, elbowL=2.0,
               elbowR=-2.0, wristPitchL=.45, wristPitchR=-.45,
               fingerCurlL=.8, fingerCurlR=.8,
               legSwingL=0, legOutL=0, kneeL=.12,
               legSwingR=.30, kneeR=1.25)
    set_window(p, t, (6.5, 6.7, 8.25, 8.45),
               armSwingL=-.1, armSwingR=.12, armOutL=-.35,
               armOutR=.35, elbowL=1.85, elbowR=-1.85,
               wristPitchL=-.5, wristPitchR=.5,
               fingerCurlL=.8, fingerCurlR=.8, headPitch=-.22)
    for when, side in [(7.05, 'L'), (7.55, 'R'), (8.05, 'L')]:
        set_window(p, t, (when-.19, when-.07, when+.06, when+.20),
                   **{'legSwing'+side: -.85, 'legOut'+side: -.43 if side == 'L' else .43,
                      'knee'+side: .05, 'anklePitch'+side: -.55})
    set_window(p, t, (8.48, 8.68, 8.81, 9.02),
               legSwingR=-2.73, legOutR=.59, kneeR=.02, anklePitchR=-.65,
               armOutL=-2.62, armOutR=2.62, elbowL=0, elbowR=0,
               wristPitchL=-.55, wristPitchR=.55,
               torsoPitch=-.40, headPitch=-.35,
               fingerCurlL=0, fingerCurlR=0,
               fingerSpreadL=.38, fingerSpreadR=.38)
    set_window(p, t, (9.12, 9.3, 9.58, 9.85),
               legOutL=-.7, legOutR=.7, legTwistL=-.48,
               legTwistR=.48, kneeL=.62, kneeR=.62,
               armOutL=-.22, armOutR=.22, elbowL=1.7, elbowR=-1.7)
    set_window(p, t, (9.9, 10.1, 10.75, 11.0),
               rootY=.025, kneeL=1.65, kneeR=1.5,
               armOutL=-.35, armOutR=.35,
               elbowL=1.75, elbowR=-1.8, torsoPitch=.26)
    set_window(p, t, (11.65, 11.75, 11.95, 12.12),
               legSwingL=-.8, legSwingR=-.72, kneeL=1.65,
               kneeR=1.65, armOutL=-1.85, armOutR=2.45,
               elbowL=.55, elbowR=.1, headPitch=-.25)
    set_window(p, t, (12.42, 12.55, 13.22, 13.38),
               armOutL=-1.55, armOutR=2.6, elbowL=.1,
               elbowR=-.3, wristPitchL=.75,
               legSwingL=0, legOutL=0, kneeL=.12,
               legSwingR=.35, kneeR=1.35)
    set_window(p, t, (13.52, 13.62, 13.79, 13.94),
               armOutL=-2.6, elbowL=0, wristPitchL=.45)
    set_window(p, t, (14.0, 14.22, 14.43, 14.65),
               legSwingL=-2.84, legOutL=-.70, kneeL=.02, anklePitchL=-.65,
               armOutL=-2.65, armOutR=2.15,
               elbowL=0, elbowR=0, torsoPitch=-.43,
               headPitch=-.36, fingerCurlL=0,
               fingerSpreadL=.34, fingerSpreadR=.30)
    set_window(p, t, (15.12, 15.32, 15.47, 15.65),
               armOutR=2.8, elbowR=0, wristPitchR=.75,
               armOutL=-1.0, elbowL=.3)
    set_window(p, t, (15.9, 16.02, 16.16, 16.29),
               rootY=.025, kneeL=2.3, kneeR=2.3,
               elbowL=2.4, elbowR=-2.4,
               armOutL=-.5, armOutR=.5,
               fingerCurlL=1.2, fingerCurlR=1.2,
               fingerSpreadL=0, fingerSpreadR=0,
               torsoPitch=.34, headPitch=.2)
    set_window(p, t, (16.25, 16.33, 16.52, 16.66),
               legOutL=-1.48, legOutR=1.48, legSwingL=-.2,
               legSwingR=-.2, kneeL=.02, kneeR=.02,
               armOutL=-2.58, armOutR=2.58,
               elbowL=0, elbowR=0, fingerCurlL=0,
               fingerCurlR=0, fingerSpreadL=.4,
               fingerSpreadR=.4, torsoPitch=-.2)
    set_window(p, t, (16.64, 16.73, 17.07, 17.08),
               rootY=.03, kneeL=.5, kneeR=.5,
               legSwingL=0, legSwingR=0, legOutL=0, legOutR=0,
               anklePitchL=0, anklePitchR=0,
               armOutL=-1.4, armOutR=1.4,
               elbowL=.35, elbowR=-.35)

    # Contact states are independent; jumps interrupt the beatwise steps.
    for a, b in [(3.07, 3.26), (5.91, 6.04), (11.72, 12.07), (16.29, 16.73)]:
        if a <= t < b:
            p['contactL'] = p['contactR'] = 0
            u = (t-a)/(b-a)
            p['rootY'] = max(p['rootY'], .04 + (.18 if a < 16 else .12)*math.sin(math.pi*u))
    for a, b in [(3.26, 3.52), (6.50, 6.78), (9.25, 9.60), (15.95, 16.29), (16.73, 17.07)]:
        if a <= t < b:
            p['contactL'] = p['contactR'] = 2
            p['anklePitchL'] = p['anklePitchR'] = 0
    for a, b, side in [(6.0, 6.5, 'L'), (8.5, 9.0, 'L'),
                       (12.5, 13.3, 'L'), (14.1, 14.6, 'R')]:
        if a <= t < b:
            p['contactL'] = 1 if side == 'L' else 0
            p['contactR'] = 1 if side == 'R' else 0
    for a, b, kicking in [(3.52, 4.02, 'R'), (4.42, 4.95, 'L'),
                          (6.86, 7.25, 'L'), (7.36, 7.75, 'R'),
                          (7.86, 8.25, 'L')]:
        if a <= t < b:
            p['contactL'] = 0 if kicking == 'L' else 1
            p['contactR'] = 0 if kicking == 'R' else 1
    # Ease between deliberate looks, leaving the beat in the lower body.
    def keys(points):
        for (a,av),(b,bv) in zip(points,points[1:]):
            if t <= b:
                return av+(bv-av)*smooth(t,a,b)
        return points[-1][1]
    shimmy=window(t,.25,.5,1.98,2.2)
    p.update(pelvisYaw=.006*math.sin(fast+.35),pelvisRoll=.004*math.sin(fast),
             torsoYaw=.007*math.sin(fast)+.14*shimmy*math.sin(fast*.5),torsoRoll=.004*math.sin(fast+.4),
             neckPitch=0,neckRoll=keys([(0,0),(.65,.06),(1.12,.17),(1.90,-.16),(2.50,0)]),
             headPitch=keys([(0,0),(.55,.07),(2.28,.07),(3,-.15),(3.6,0),(4.6,-.20),
                (5.25,0),(6.36,0),(6.78,-.33),(7.20,-.33),(7.7,0),(8.72,-.27),
                (9.32,0),(13.75,0),(14.32,-.29),(14.94,0),(16,0),(16.45,-.17),(17,0)]),
             headYaw=keys([(0,-.32),(.5,0),(9.6,0),(10.18,.15),(10.9,.15),(11.6,0)]))
    # Spot the audience while the body rotates, releasing the neck once per spin.
    for a,b in [(6,6.4),(12.5,13.3)]:
        if a<t<b:
            u=smooth(t,a,b)
            p['headYaw']+=max(-.90,min(.90,math.tau*(smooth(u,.36,.64)-u)))
    p['smile']=keys([(0,.4),(1,.4),(1.28,.84),(2.75,.84),(3,1),(3.4,.84),
                      (6.4,.84),(6.7,1),(7.3,1),(7.65,.84),(16,.84),(16.4,1)])
    p['mouthOpen']=keys([(0,0),(1,0),(1.3,.35),(6.35,.35),(6.66,1),(7.26,1),
                         (7.6,.35),(8.72,.9),(9.1,.35),(13.96,.35),(14.28,1),
                         (14.63,.9),(14.93,.35),(16.36,.56),(17,.45)])
    p['eyeYaw']=max(-.43,min(.43,-p['headYaw']-((1-window(t,9.55,9.95,10.82,11.22))*math.sin(p['yaw']))))
    p['eyePitch']=max(-.43,min(.43,-p['headPitch']))
    p['blink']=max(window(t,b,b+.05,b+.065,b+.12) for b in (2.32,5.12,7.78,10.96,13.58,15.73))
    together=window(t,6.44,6.62,8.27,8.43)
    p['gripL']=max(shimmy,together)
    p['gripR']=together
    for side,sign in [('L',-1),('R',1)]:
        accent=max(window(t,a-.16,a-.02,a+.17,a+.31) for a in (3,8.7,14.3,16.4))
        opened=max(accent,window(t,3.42,3.55,4.23,4.43))
        fist=max(window(t,9.88,10.03,10.86,11.02),window(t,15.84,16.01,16.15,16.30))
        curl=(.33*(1-opened)+.8*fist)*(1-p['grip'+side])+1.0*p['grip'+side]
        flick=shimmy if side=='R' else 0
        p['fingerCurl'+side]=curl+.085*flick*math.sin(2*math.pi*1.76*(t-.05))
        p['fingerSpread'+side]=.06+.29*opened-.045*max(fist,p['grip'+side])
        p['wristPitch'+side]=sign*(.12+.42*accent+.59*flick*math.sin(2*math.pi*1.76*t)
            +.23*window(t,2.13,2.3,2.85,3)*math.sin(fast))
        p['wristRoll'+side]=sign*(.07+.22*opened)
        if p['contact'+side]==0:
            p['anklePitch'+side]-=.23*min(1,abs(p['legSwing'+side]))
    # A short collecting hop brings the support foot in from the straddle.
    straddle=window(t,2.96,3.07,3.30,3.50)
    for side,sign in [('L',-1),('R',1)]:
        p['legOut'+side]=p['legOut'+side]*(1-straddle)+sign*.35*straddle
    if 3.46<=t<3.53:
        p['contactL']=p['contactR']=0
        p['rootY']+=.035*math.sin(math.pi*(t-3.46)/.07)
    if 3.53<=t<4.2:
        p['contactL'],p['contactR']=1,0
    for landing in (3.26,12.07,16.73):
        if landing<=t<landing+.05:
            p['contactL']=p['contactR']=1
    p['skirtLag']=smooth(t,0,.10)*.006*(math.sin(fast+.35-math.tau*.1/BEAT)-math.sin(fast+.35))
    return p


def petal_targets(p: dict, yaw_speed: float, root_speed: float) -> list[float]:
    # Eight independently hinged panels. The strongest kick raises the panel
    # over the thigh and its neighbours; spins and landings lift the full hem.
    spin_flare = min(1.08, max(0., abs(yaw_speed) - 1.5) * .105)
    landing_flare = max(window(p['time'],a,a+.15,a+.26,a+.5)*.36 for a in (11.87,16.48))
    result = [.09 + max(spin_flare, landing_flare)] * 8
    for side, sign in [('L', -1), ('R', 1)]:
        swing, out = p['legSwing'+side], p['legOut'+side]
        x = sign * .16 + .34 * math.sin(out)
        z = -.34 * math.sin(swing) + .10
        direction = math.atan2(x, z)
        lift = max(min(1., abs(swing)/2.35) * 1.03,
                   min(1., abs(out)/1.4) * 1.05)
        if swing > .3:
            lift = max(lift, min(.6, swing*.7))
        for i in range(8):
            sector = i * math.tau / 8
            difference = abs(math.atan2(math.sin(sector-direction),
                                        math.cos(sector-direction)))
            influence = max(0., 1.-difference/.90)
            result[i] = max(result[i], .09 + lift*influence)
    for side,panel in [('L',6),('R',2)]:
        swish=.67+.32*math.sin(math.tau*p['time']) if p['time']<2.5 else 1.20
        for offset,weight in [(0,1),(-1,.52),(1,.52)]:
            j=(panel+offset)%8
            result[j]=max(result[j],.09+p['grip'+side]*swish*weight)
    return [min(1.42, value) for value in result]


poses = [pose(index / FPS) for index in range(round(DURATION * FPS) + 1)]
# Restrict the speed of the torso bow so the neck can compensate on accents.
for i in range(1,len(poses)):
    prev=poses[i-1]['torsoPitch']
    poses[i]['torsoPitch']=max(prev-.015,min(prev+.015,poses[i]['torsoPitch']))
petals = [0.] * 8
velocity = [0.] * 8
for index, values in enumerate(poses):
    previous = poses[max(0, index-1)]
    yaw_speed = (values['yaw']-previous['yaw']) * FPS
    root_speed = (values['rootY']-previous['rootY']) * FPS
    targets = petal_targets(values, yaw_speed, root_speed)
    for petal in range(8):
        if index == 0:
            petals[petal] = targets[petal]
        else:
            velocity[petal] += ((targets[petal]-petals[petal])*15.7**2 -
                                2*.74*15.7*velocity[petal]) / FPS
            petals[petal] += velocity[petal] / FPS
        values[f'petal{petal}'] = max(.09, min(1.42, petals[petal]))

frames = [[int(values[key]) if key.startswith('contact') else round(values[key], 5)
           for key in COLUMNS] for values in poses]
motion = {
    'source': 'https://www.youtube.com/shorts/owUteX8UFfs',
    'referenceVideo': 'references/viellebee-swing-reference.mp4',
    'method': 'Art-directed 60 fps keying from 10 fps reference frame sheets and event cues; inferred hidden-side joints; not automated markerless MoCap',
    'audioAlignmentSeconds': START,
    'beatSeconds': BEAT,
    'phraseSeconds': DURATION,
    'entry': [START - 3, START],
    'interval': [START, START + DURATION],
    'exit': [START + DURATION, START + DURATION + 3],
    'fps': FPS,
    'contactStates': {'air': 0, 'ball': 1, 'flat': 2},
    'poseColumns': COLUMNS,
    'frames': frames,
}
OUTPUT.write_text(json.dumps(motion, separators=(',', ':')) + '\n', encoding='utf-8')
print(f'{OUTPUT}: {len(frames)} frames at {FPS} fps, phrase {START:.2f}–{START+DURATION:.2f}s')
