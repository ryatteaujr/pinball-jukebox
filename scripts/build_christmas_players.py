"""Run in Blender background mode after build_christmas_score.py."""
import sys
import bpy
import json
import math
from mathutils import Vector, Matrix
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
score = json.loads((ROOT/'assets/christmas-score.json').read_text())
FPS = 24


def material(name, hexcolor, metal=0):
    rgb = [int(hexcolor[i:i+2],16)/255 for i in (0,2,4)]
    color = [((v+.055)/1.055)**2.4 if v>.04045 else v/12.92 for v in rgb]+[1]
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = color
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = color
    shader.inputs['Metallic'].default_value = metal
    shader.inputs['Roughness'].default_value = .29
    return mat


def finish(name, mat):
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(mat)
    return obj


def box(name, loc, dims, mat, bevel=.012):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc)
    obj = finish(name,mat)
    obj.dimensions = dims
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if bevel:
        mod = obj.modifiers.new('Rounded edges','BEVEL')
        mod.width, mod.segments = bevel, 3
        obj.modifiers.new('Panel normals','WEIGHTED_NORMAL')
    return obj


def rod(name, a, b, radius, mat):
    delta = Vector(b)-Vector(a)
    bpy.ops.mesh.primitive_cylinder_add(vertices=12,radius=radius,depth=delta.length,location=(Vector(a)+Vector(b))/2)
    obj = finish(name,mat)
    obj.rotation_euler = delta.to_track_quat('Z','Y').to_euler()
    return obj


def carved(name, profile, depth, mat):
    # Closed Bezier outline in the x/z plane with a solid, rounded rim.
    curve = bpy.data.curves.new(name,'CURVE')
    curve.dimensions='2D'
    curve.fill_mode='BOTH'
    curve.extrude=depth/2
    curve.bevel_depth=.016
    spline=curve.splines.new('BEZIER')
    spline.bezier_points.add(len(profile)-1)
    for p,(x,z) in zip(spline.bezier_points,profile):
        p.co=(x,z,0)
        p.handle_left_type=p.handle_right_type='AUTO'
    spline.use_cyclic_u=True
    obj=bpy.data.objects.new(name,curve)
    bpy.context.collection.objects.link(obj)
    obj.rotation_euler.x=math.pi/2
    obj.data.materials.append(mat)
    return obj


def keyboard():
    keys={}
    pitches=range(21,109)
    natural=[n for n in pitches if n%12 in (0,2,4,5,7,9,11)]
    width=1.42/len(natural)
    for n in pitches:
        white=n in natural
        x=(sum(k<n for k in natural)-(len(natural)-1)/2-(0 if white else .5))*width
        z=.69 if white else .718
        obj=box('Piano key '+str(n),(x,-.48 if white else -.54,z),
                (width*(.94 if white else .57),.27 if white else .14,.035),ivory if white else black,.003)
        keys[n]=obj
    box('Piano keybed',(0,-.53,.64),(1.52,.48,.08),black)
    box('Piano case',(0,-.75,.77),(1.55,.40,.30),black,.035)
    box('Gilded lid edge',(0,-.75,.922),(1.56,.42,.016),gold,.006)
    box('Ebony lid',(0,-.75,.951),(1.59,.45,.046),black)
    for x in (-.65,.65):
        for y in (-.43,-.85):
            rod('Piano leg',(x,y,.035),(x*.97,y,.62),.048,black)
    box('Padded bench',(0,.02,.52),(.68,.37,.10),wine,.04)
    for x in (-.25,.25):
        for y in (-.12,.15):
            rod('Bench leg',(x,y,.02),(x,y,.48),.032,black)
    return keys


def strings(role):
    guitar=role=='guitar'
    profile=[(0,-.52),(.25,-.44),(.32,-.24),(.19,.025),(.24,.23),(.16,.39),
             (0,.47),(-.16,.39),(-.24,.23),(-.19,.025),(-.32,-.24),(-.25,-.44)]
    if guitar:
        profile=[(x*.74,z*.72) for x,z in profile]
    board=carved('Cherry guitar' if guitar else 'Carved maple double bass',profile,.13 if guitar else .22,wine if guitar else maple)
    base=Vector((.19,-.29,1.29) if guitar else (.26,-.36,.71))
    angle=-1.13 if guitar else -.40
    orient=Matrix.Rotation(angle,3,'Y')
    def world(x,y,z):
        return base+orient@Vector((x,y,z))
    board.location=base
    board.rotation_euler=(orient@Matrix.Rotation(math.pi/2,3,'X')).to_euler()
    front=-.093 if guitar else -.139
    neck=.93 if guitar else 1.34
    def panel(name,x,y,z,w,d,h,mat):
        obj=box(name,world(x,y,z),(w,d,h),mat,.006)
        obj.rotation_euler.y=angle
    panel('Dark fingerboard',0,front,.53 if guitar else .76,.09,.047,.69 if guitar else 1.02,black)
    panel('Tuning head',0,front,neck,.13,.07,.20,maple)
    panel('Bridge',0,front,-.15,.20,.035,.055,gold)
    if guitar:
        panel('Cream pickup',0,front,.04,.16,.035,.084,ivory)
        for i in range(1,18):
            z=-.15+1.08*2**(-i/12)
            rod('Nickel fret',world(-.045,front-.028,z),world(.045,front-.028,z),.003,nickel)
    else:
        rod('End pin',world(0,0,-.46),(.36,-.36,.01),.014,nickel)
        for sign in (-1,1):
            rod('Sound hole',world(sign*.18,front,-.17),world(sign*.14,front,.085),.012,black)
        panel('Tailpiece',0,front,-.31,.075,.045,.25,black)
    for i in range(6 if guitar else 4):
        x=(i-(2.5 if guitar else 1.5))*.013
        rod('String',world(x,front-.034,-.16),world(x,front-.034,neck+.04),.002,nickel)
        side=1 if i%2 else -1
        z=neck-.055+(i//2)*.053
        rod('Tuning machine',world(0,front,z),world(.095*side,front,z),.013,nickel)


def keyloc(obj,pos,frame):
    obj.location=pos
    obj.keyframe_insert(data_path='location',frame=frame)


roles=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else ['piano','bass','guitar']
if not set(roles)<=set(('piano','bass','guitar')):raise ValueError('Unknown trio instrument')
for role in roles:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    scene.render.fps=FPS
    scene.frame_start=0
    scene.frame_end=math.ceil(score['duration']*FPS)
    bpy.ops.import_scene.gltf(filepath=str(ROOT/'assets/optimus-performer-v03.glb'))
    arm=next(o for o in scene.objects if o.type=='ARMATURE')
    arm.animation_data_clear()
    for bone in arm.pose.bones:
        bone.matrix_basis=Matrix.Identity(4)
    arm.location=(0,0,-.40 if role=='piano' else 0)
    black=material('Polished ebony','211C20')
    gold=material('Brass trim','D3A254',.60)
    wine=material('Cherry lacquer','BB2638')
    ivory=material('Ivory','FFF1D2')
    nickel=material('Nickel','CFCCC4',.62)
    maple=material('Amber maple','B46830')
    for name,color,metal in [('Body','741A30',.29),('Head','C2BBB1',.65),('Face','242726',.36),
                             ('Secondary_Body','978E82',.65),('Hands','B3AB9B',.48),('Lights','FFD39A',.15)]:
        mat=next((m for m in bpy.data.materials if m.name==name),None)
        if mat:
            mat.user_remap(material('Cabinet '+name,color,metal))
    if role=='piano':
        keys=keyboard()
    else:
        strings(role)
    if role=='piano':
        for time,pitches,length,_ in score['parts'][role]:
            frame=round(time*FPS)
            for note in pitches:
                key=keys[note]
                rest=.69 if note%12 in (0,2,4,5,7,9,11) else .718
                release=max(frame+2,round((time+length)*FPS))
                for f,depth in [(frame-1,0),(frame,-.018),(release-1,-.018),(release,0)]:
                    keyloc(key,(key.location.x,key.location.y,rest+depth),max(0,f))
    sys.path.insert(0,str(Path(__file__).resolve().parent))
    from fit_musician_contacts import player, fit_bench
    bpy.context.view_layer.update()
    player(arm,scene,role,score['parts'][role],keys=keys if role=='piano' else None)
    if role=='piano':
        fit_bench(arm,scene)
    head=arm.pose.bones['head']
    head.rotation_mode='XYZ'
    for frame in range(0,scene.frame_end+1,3):
        phase=2*math.pi*(frame/FPS-.12)/(.375*2)
        head.rotation_euler.x=.055*math.sin(phase)
        head.keyframe_insert(data_path='rotation_euler',frame=frame)
    src=ROOT/'models'
    src.mkdir(exist_ok=True)
    scene.frame_set(0)
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(src/('christmas-'+role+'.blend')),compress=True)
    bpy.ops.export_scene.gltf(filepath=str(ROOT/'assets'/('christmas-'+role+'.glb')),
        export_format='GLB',export_animation_mode='SCENE',export_force_sampling=True,
        export_anim_scene_split_object=False,export_frame_range=True,export_apply=True,
        export_cameras=False,export_lights=False)
