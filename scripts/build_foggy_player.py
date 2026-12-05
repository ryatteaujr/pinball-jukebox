"""Build the bluegrass show from the editable jukebox street performer."""
import bisect
import json
import math
import sys
from pathlib import Path
import bpy
from mathutils import Matrix, Vector

ROOT=Path(__file__).resolve().parents[1]
cues=json.loads((ROOT/'scripts/foggy-cues.json').read_text())
bpy.ops.wm.open_mainfile(filepath=str(ROOT/'models/alexander-street-band.blend'))
scene=bpy.context.scene
FPS=30
scene.render.fps=FPS
scene.frame_end=math.ceil(FPS*cues['duration'])
scene.frame_set(0)
actor=scene.objects['Street performance']
actor.name='Breakdown dancer'
actor.scale.x=1
arm=scene.objects['Robot_Performer_Rig']
# Clear the inherited song in this scene before giving the same robot new parts.
for obj in list(scene.objects):
    obj.animation_data_clear()
    if obj.name.split('.')[0] in {
        'Spruce acoustic guitar','Dark fingerboard','Tuning head','Bridge','Nickel fret',
        'String','Tuning machine','Rosette outer','Rosette inlay','Sound hole',
        'Neck rack mouthpiece','Mouth rack support'}:
        bpy.data.objects.remove(obj,do_unlink=True)
for bone in arm.pose.bones:
    bone.matrix_basis=Matrix.Identity(4)
bpy.context.view_layer.update()
def mat(name,rgb,metal,rough):
    m=bpy.data.materials.new(name);m.diffuse_color=(*rgb,1);m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    for key,val in [('Base Color',(*rgb,1)),('Metallic',metal),('Roughness',rough)]:
        p.inputs[key].default_value=val
    return m
nickel=bpy.data.materials['Bright nickel hardware']
brass=bpy.data.materials['Brushed cymbal brass']
maple=mat('Flamed maple',(.37,.126,.035),.10,.31)
ebony=mat('Ebony',(.030,.017,.014),.10,.31)
vellum=mat('Natural banjo head',(.88,.81,.65),.06,.48)
pearl=mat('Pearl inlay',(.80,.90,.83),.3,.23)
felt=mat('Midnight hat felt',(.019,.033,.041),.01,.67)
turq=mat('Peacock satin',(.012,.43,.43),.32,.24)
def cylinder(name,a,b,r,m,r2=None,segments=40):
    a,b=Vector(a),Vector(b)
    bpy.ops.mesh.primitive_cone_add(vertices=segments,radius1=r,radius2=r if r2 is None else r2,
                                    depth=(b-a).length,location=(a+b)/2)
    o=bpy.context.object;o.name=name;o.rotation_euler=(b-a).to_track_quat('Z','Y').to_euler()
    o.data.materials.append(m);o.parent=actor
    for f in o.data.polygons:f.use_smooth=len(f.vertices)<=4
    return o

angle=-1.04
orient=Matrix.Rotation(angle,3,'Y')
def banjo(x,y,z):
    return Vector((.17,-.33,1.22))+orient@Vector((x,y,z))
def disc(name,y1,y2,r,m,r2=None):
    return cylinder(name,banjo(0,y1,0),banjo(0,y2,0),r,m,r2,80)
def block(name,x,y,z,w,d,h,m):
    bpy.ops.mesh.primitive_cube_add(size=1,location=banjo(x,y,z))
    o=bpy.context.object;o.name=name;o.dimensions=(w,d,h)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    o.rotation_euler.y=angle;o.parent=actor;o.data.materials.append(m)
    mod=o.modifiers.new('Edge finish','BEVEL');mod.width=min(.009,d/4);mod.segments=2
    o.modifiers.new('Normals','WEIGHTED_NORMAL')
    return o

disc('Curly maple resonator',.095,.047,.283,maple,.307)
disc('Resonator binding',.047,.036,.31,pearl)
disc('Banjo pot',.036,-.083,.285,maple)
disc('Nickel flange',.026,.012,.309,nickel)
disc('Tension hoop',-.073,-.096,.287,nickel)
disc('Banjo membrane',-.096,-.098,.269,vellum)
for i in range(24):
    a=i*math.tau/24
    x,z=.286*math.sin(a),.286*math.cos(a)
    cylinder('Tension hook',banjo(x,-.088,z),banjo(x,.027,z),.0048,nickel,segments=8)
    cylinder('Hex nut',banjo(x,.028,z),banjo(x,.043,z),.010,brass,segments=6)
block('Five string maple neck',0,-.053,.651,.079,.075,.87,maple)
block('Ebony fingerboard',0,-.097,.66,.086,.019,.85,ebony)
block('Banjo peghead',0,-.063,1.135,.141,.06,.16,maple)
block('Peghead face',0,-.098,1.135,.134,.013,.15,ebony)
bridge=-.105; nut=1.06
for fret in range(1,23):
    pos=bridge+(nut-bridge)*2**(-fret/12)
    cylinder('Fret %02d'%fret,banjo(-.041,-.110,pos),banjo(.041,-.110,pos),.0029,nickel,segments=10)
    if fret in (3,5,7,10,12,15,17,19):
        cylinder('Pearl diamond',banjo(0,-.107,pos+.014),banjo(0,-.110,pos+.014),.018,pearl,segments=4)
block('Maple bridge',0,-.113,bridge,.14,.032,.019,maple)
block('Nickel tailpiece',0,-.106,-.224,.079,.024,.080,nickel)
drone=bridge+(nut-bridge)*2**(-5/12)
for i in range(5):
    x=(i-2)*.013
    end=drone if i==4 else nut
    cylinder('Banjo string '+str(i+1),banjo(x,-.126,-.221),banjo(x,-.121,end),.0017,nickel,segments=8)
    side=1 if i%2 else -1
    z=drone if i==4 else 1.10+.057*(i//2)
    side=1 if i==4 else side
    cylinder('Tuner shaft',banjo(.022*side,-.071,z),banjo(.083*side,-.071,z),.009,nickel)
    cylinder('Fifth string peg' if i==4 else 'Peghead tuner',banjo(.078*side,-.071,z),banjo(.097*side,-.071,z),.016,pearl)
# A tilted short-brim stage hat. Bind it to the head for nods and turns.
for name,z1,z2,r,r2,m in [('Porkpie brim',2.10,2.124,.245,.242,felt),
                            ('Porkpie crown',2.12,2.243,.178,.153,felt),
                            ('Teal hatband',2.126,2.155,.180,.175,turq)]:
    hat=cylinder(name,(0,-.026,z1),(.012,-.029,z2),r,m,r2)
    hat.scale.y=.86
    bpy.context.view_layer.update()
    world=hat.matrix_world.copy();hat.parent=arm;hat.parent_type='BONE';hat.parent_bone='head'
    bpy.context.view_layer.update();hat.matrix_world=world
for name in ('Nickel plinth','Walnut plinth'):
    scene.objects[name].scale.x*=2.05
    scene.objects[name].scale.y*=1.23
def key(obj,attr,val,f):
    setattr(obj,attr,val);obj.keyframe_insert(data_path=attr,frame=f)
def empty(name):
    o=bpy.data.objects.new(name,None);scene.collection.objects.link(o);o.empty_display_size=.06
    return o
# Stage-space ankle targets let a boot stay planted while the pelvis passes it.
feet=[]
sole_rotations=[]
for side in ('L','R'):
    foot=empty('Planted boot '+side);feet.append(foot)
    c=arm.pose.bones['shin.'+side].constraints.new('IK');c.target=foot;c.chain_count=2;c.use_stretch=False
    # The mirrored shin bones have opposite rolls. Fix their bend plane
    # relative to the dancer so it turns with him through the full pivot.
    guide=empty('Forward knee guide '+side)
    guide.parent=actor
    guide.location=(-.21 if side=='L' else .21,-1.45,.57)
    c.pole_target=guide
    c.pole_angle=math.radians(90 if side=='L' else -90)
    ankle=arm.pose.bones['foot.'+side]
    ankle.bone.use_inherit_rotation=False
    # Keep the sole level, independently of the shin's angle.
    c=ankle.constraints.new('COPY_ROTATION');c.target=foot
    c.owner_space='WORLD';c.target_space='WORLD'
    bpy.context.view_layer.update()
    c.mute=True
    foot.rotation_euler=(arm.matrix_world@ankle.bone.matrix_local).to_euler()
    sole_rotations.append(foot.rotation_euler.to_matrix())
    c.mute=False

beats=cues['beats']
def path(p):
    # Eight counts travel left, eight return right. Each fourth phrase pivots.
    wave=math.sin(math.tau*p/16)
    yaw=.38*math.sin(math.tau*p/8)+.25*wave+math.tau*math.floor(p/64)
    if int(p//16)%4==3:
        frac=(p%16)/16
        yaw+=math.tau*frac*frac*(3-2*frac)
    return Vector((.70*wave,.13*math.sin(math.tau*p/8),0)),yaw
def landing(side,p):
    xy,yaw=path(p)
    return xy+Matrix.Rotation(yaw,3,'Z')@Vector((-.23 if side==0 else .23, .04 if side==0 else -.05,.116))
left=scene.objects['guitar wrist L'];left.name='Banjo fretting wrist'
right=scene.objects['guitar wrist R'];right.name='Banjo picking wrist'
picks=cues['picks']
# Use the same integer-frame beat clock for the pedal and the supporting boots.
beat_frames=[round(t*FPS) for t in beats]
def step_phase(f):
    i=max(0,min(len(beat_frames)-2,bisect.bisect_right(beat_frames,f)-1))
    return min(len(beats)-1,max(0,i+(f-beat_frames[i])/(beat_frames[i+1]-beat_frames[i])))

def heel_lift(p):
    amplitude=.115 if int(p//8)%2 else .095
    return amplitude*math.sin(math.pi*(p%1))

for f in range(scene.frame_end+1):
    p=step_phase(f)
    center,yaw=path(p)
    phase=p*math.pi
    dip=.066*(.5+.5*math.cos(2*phase))
    center.z=-.112-dip
    center.x+=.066*math.sin(phase)
    key(actor,'location',center,f)
    key(actor,'rotation_euler',(.052*math.sin(phase),.078*math.sin(phase),yaw),f)
    arm.pose.bones['head'].rotation_mode='XYZ'
    key(arm.pose.bones['head'],'rotation_euler',(.12*math.cos(2*phase),.09*math.sin(phase),.21*math.sin(phase/2)),f)
    for side,foot in enumerate(feet):
        half=math.floor((p-side)/2)*2+side
        q=max(0,min(1,p-half))
        start,end=landing(side,half-.5),landing(side,half+1.5)
        pos=start.lerp(end,q*q*(3-2*q))
        pos.z+=heel_lift(p) if q<1 else 0
        key(foot,'location',pos,f)
        # Reorient the boot in the air; keep the sole and toes steady in stance.
        start_yaw=path(half-.5)[1]
        toe_yaw=start_yaw+(path(half+1.5)[1]-start_yaw)*q*q*(3-2*q)
        rot=Matrix.Rotation(toe_yaw,3,'Z')@sole_rotations[side]
        key(foot,'rotation_euler',rot.to_euler('XYZ',foot.rotation_euler),f)

# Face the two brass plates toward each other on one mast. Their outer rims
# are .024 below each pivot before the lower plate is inverted.
upper=scene.objects['Overhead crash']
lower=scene.objects['Small splash']
lower.rotation_euler=(math.pi,0,0)
lower.scale=(.31/.205,.31/.205,1)
upper.rotation_euler=(0,0,0)
bpy.data.objects.remove(scene.objects['Small splash mast'],do_unlink=True)
contact_z=2.66
def clap(frame,gap):
    key(upper,'location',(-.14,.51,contact_z+.024+.74*gap),frame)
    key(lower,'location',(-.14,.51,contact_z-.024-.26*gap),frame)

# Rotate the felt ball into tangency with the outside of the drumhead.
beater=scene.objects['Bass drum beater axle']
felt_offset=scene.objects['Felt beater'].location
drum_contact=math.asin((.240+.045-beater.location.x)/math.hypot(felt_offset.x,felt_offset.z))-math.atan2(felt_offset.x,felt_offset.z)
def swing(frame,angle):
    key(beater,'rotation_euler',(0,angle,0),frame)

clap(0,.19);swing(0,.24)
active_beats=[t for t in beats if picks[0][0]-.10<=t<=picks[-1][0]+.12]
for i,time in enumerate(active_beats):
    f=round(time*FPS)

    if i%2==1:
        clap(f-4,.19);clap(f,0);clap(f+1,0);clap(f+3,.085);clap(f+6,.19)
# Save a right-handed stage transform so the planted targets share the dancer's axes.
for f in range(scene.frame_end+1):
    p=step_phase(f)
    if round(active_beats[0]*FPS)<=f<=round(active_beats[-1]*FPS):
        lift=heel_lift(p)
        swing(f,drum_contact+(.24-drum_contact)*min(1,lift/.095))
    elif f in (0,round(active_beats[0]*FPS)-3,round(active_beats[-1]*FPS)+4,scene.frame_end):
        swing(f,.24)
scene.frame_set(0)
sys.path.insert(0,str(Path(__file__).resolve().parent))
from fit_banjo_hardware import fit_hardware
fit_hardware(scene,actor,arm)
from fit_musician_contacts import player
bpy.context.view_layer.update()
player(arm,scene,'banjo',[(t,[pitch],.055,1) for t,pitch in picks],actor=actor)
for obj in (left,right):
    bpy.data.objects.remove(obj,do_unlink=True)
scene.frame_set(0)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'models/foggy-banjo.blend'),compress=True)
bpy.ops.export_scene.gltf(filepath=str(ROOT/'assets/foggy-banjo.glb'),export_format='GLB',
   export_animation_mode='SCENE',export_force_sampling=True,export_frame_range=True,
   export_frame_step=1,export_anim_scene_split_object=False,export_apply=True,export_cameras=False,export_lights=False)
