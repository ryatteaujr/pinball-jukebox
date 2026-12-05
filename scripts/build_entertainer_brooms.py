"""Build the five STOMP-inspired broom performers for A2. Run in background Blender."""
import bisect
from functools import lru_cache
import json
import math
import random
import struct
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[1]
FPS = 24
score = json.loads((ROOT/'scripts/broom-cues.json').read_text())
BEATS, NOTES = score['beats'], score['attacks']
SMASHES = [round(t*FPS)/FPS for t in score['smashes']]
END = math.ceil(score['duration'] * FPS)
PI = math.pi


def smooth(x):
    x = min(1, max(0, x))
    return x*x*(3-2*x)


def window(b, start, end, ramp=2):
    return smooth((b-start)/ramp)*smooth((end-b)/ramp)


def beat_at(t):
    i = min(max(0,bisect.bisect_right(BEATS,t)-1),len(BEATS)-2)
    return i + max(0,min(1,(t-BEATS[i])/(BEATS[i+1]-BEATS[i])))


# Each pass trades neighboring floor marks. Alternating the pairs gradually
# carries an outside performer all the way across the stage. The two partners
# travel on opposite arcs so their bodies and brooms have separate lanes.
PASS_TIMES = [(1,5),(6.5,11),(13,17.5),(19,24),(26,31),(33,38),
              (40,45),(47,52),(54,60),(77,81),(82,86),(87,91),
              (92,97),(99,104),(106,111),(113,118),(120,126)]
PASSES = [(beat_at(start),beat_at(end)) for start,end in PASS_TIMES]
FLOOR_MARKS = [(-2.12,.43),(-1.06,-.16),(0,.68),(1.06,-.16),(2.12,.43)]


@lru_cache(maxsize=100000)
def stage_path(beat, player):
    slot=player
    x,y=FLOOR_MARKS[slot]
    turn=travel=0.
    for number,(start,end) in enumerate(PASSES):
        if beat < start: break
        destination=slot+(1 if (slot-number)%2==0 else -1)
        if not 0 <= destination < 5: continue
        x0,y0=FLOOR_MARKS[slot]
        x1,y1=FLOOR_MARKS[destination]
        if beat < end:
            u=smooth((beat-start)/(end-start))
            arc=math.sin(PI*u)
            direction=destination-slot
            x=x0+(x1-x0)*u
            y=y0+(y1-y0)*u+direction*.80*arc
            turn=direction*.98*arc
            travel=arc
            break
        slot=destination
        x,y=x1,y1

    gather=smooth((beat-beat_at(60))/(beat_at(67.55)-beat_at(60)))
    gather*=1-smooth((beat-beat_at(72.1))/(beat_at(76.8)-beat_at(72.1)))
    finish=smooth((beat-beat_at(126))/(beat_at(133.5)-beat_at(126)))
    # Settle into a shallow, centered chevron before anyone starts the windup.
    # Release the formation fully before the first pair crosses again.
    x=x*(1.12-.35*gather)
    y=y*1.19*(1-gather)+(.07+.105*abs(x))*gather
    x=x*(1-finish)+(slot-2)*1.13*finish
    y=y*(1-finish)+(.18+.055*abs(slot-2))*finish
    yaw=(turn-.09*x)*(1-gather)*(1-finish)
    return x,y,yaw,travel


def clear_brush_path(base, basis, beat, player, front_toe):
    # Keep the whole wooden block on its performer's side of a pass. Leave a
    # toe-length of extra space toward neighboring dancers' foot plants.
    x,y,yaw,_=stage_path(beat,player)
    to_local=Matrix.Rotation(-yaw,3,'Z')
    neighbors=[]
    for partner in range(5):
        if partner==player: continue
        px,py,_,_=stage_path(beat,partner)
        offset=to_local@Vector((px-x,py-y,0))
        distance=offset.length
        normal=offset/distance
        extent=.335*abs(normal.dot(basis.col[0]))+.10*abs(normal.dot(basis.col[1]))
        limit=min(.5*distance-.05,distance-.58)-extent
        neighbors.append((normal,limit))
    # The near edge of the brush must also clear the dancer's own toes.
    # Fade this constraint out overhead; it acts on the horizontal sweep only.
    block_depth=.335*abs(basis.col[0].y)+.10*abs(basis.col[1].y)
    shoe_limit=front_toe-block_depth-.055
    floor_weight=smooth((.65-base.z)/.23)
    front_limit=shoe_limit+(1-floor_weight)*5
    for _ in range(8):
        for normal,limit in neighbors:
            excess=normal.dot(base)-limit
            if excess>0: base-=normal*excess
        base.y=min(base.y,front_limit)
    return base


def phrase_pose(time, keys):
    # Envelope, handle tilt from vertical, height of grip, and knee bend.
    if time <= keys[0][0]: return keys[0][1:]
    for before,after in zip(keys,keys[1:]):
        if time <= after[0]:
            w = smooth((time-before[0])/(after[0]-before[0]))
            return tuple(a+(b-a)*w for a,b in zip(before[1:],after[1:]))
    return keys[-1][1:]


def slam_pose(t):
    # In the first break the brush goes overhead and whips forward into a low hold.
    hit = min(range(3),key=lambda i:abs(t-SMASHES[i]))
    dt = t-SMASHES[hit]
    overhead = hit == 0
    final = hit == 2
    impact_angle = .19 if final else .85
    impact_bend = .065 if final else .39
    grip = .14 + math.cos(impact_angle)*1.10
    hold = score['duration'] if final else (2.4 if overhead else .12)
    keys = [(-1.5,0,.24,1.34,.09),(-.83,1,1.55 if overhead else .64,1.48,.10),
            (-.37,1,2.96 if overhead else .78,1.55,.045),
            (-.24,1,2.90 if overhead else .78,1.54,.055),
            (0,1,impact_angle,grip,impact_bend),
            (hold,1,impact_angle,grip,impact_bend),
            (hold+.65,0,.24,1.33,.09)]
    return phrase_pose(dt,keys)


def stroke_pose(dt,strength):
    # Lift long enough to read the windup, then drive the flat head down in
    # three frames. A small rebound distinguishes the blow from a sweeping pass.
    angle=.48+.15*strength
    floor_grip=.14+1.10*math.cos(angle)
    return phrase_pose(dt,[
        (-.37,0,.25,1.30,.10),(-.16,1,.68+.38*strength,1.50,.065),
        (-.12,1,.68+.38*strength,1.50,.065),(0,1,angle,floor_grip,.18+.09*strength),
        (.035,1,angle,floor_grip,.18+.09*strength),(.14,1,angle,floor_grip+.10,.15),
        (.32,0,.25,1.30,.10)])


def material(name, color, metal=0, rough=.43):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    node = mat.node_tree.nodes.get('Principled BSDF')
    node.inputs['Base Color'].default_value = mat.diffuse_color
    node.inputs['Metallic'].default_value = metal
    node.inputs['Roughness'].default_value = rough
    return mat


def empty(name, parent=None):
    ob = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(ob)
    ob.parent = parent
    ob.empty_display_size = .045
    return ob


def key(ob, path, val, frame):
    setattr(ob,path,val)
    ob.keyframe_insert(data_path=path,frame=frame)


def cylinder(name, parent, z, radius, length, mat):
    bpy.ops.mesh.primitive_cylinder_add(vertices=24,radius=radius,depth=length)
    ob=bpy.context.object
    ob.name=name
    ob.parent=parent
    ob.location=(0,0,z)
    ob.data.materials.append(mat)
    for face in ob.data.polygons:
        face.use_smooth=len(face.vertices)==4
    return ob


def make_broom():
    head=empty('Brush carrier')
    bpy.ops.mesh.primitive_cube_add(size=1)
    block=bpy.context.object
    block.name='Beech push-broom block'
    block.dimensions=(.59,.132,.064)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    block.parent=head
    block.location.z=.112
    block.data.materials.append(wood)
    bevel=block.modifiers.new('Worn corners','BEVEL')
    bevel.width=.016
    bevel.segments=3
    # Each flared bundle tapers separately. Their uneven ends stay above the floor.
    rng=random.Random(16)
    verts,faces,colors=[],[],[]
    for row in range(4):
        for col in range(28):
            x=(col-13.5)*.0204
            y=(row-1.5)*.031
            base=len(verts)
            shade=rng.randrange(len(fibre))
            for z,spread,rx,ry in [(.087,1,.008,.012),(.004+rng.uniform(0,.005),1.12,.012,.019)]:
                for k in range(6):
                    a=math.tau*k/6
                    verts.append((spread*x+rx*math.cos(a),spread*y+ry*math.sin(a),z))
            for k in range(6):
                n=(k+1)%6
                faces.append((base+k,base+6+k,base+6+n,base+n));colors.append(shade)
            faces.append(tuple(base+6+k for k in reversed(range(6))));colors.append(shade)
    mesh=bpy.data.meshes.new('Flagged broom fibres');mesh.from_pydata(verts,[],faces);mesh.update()
    fibres=bpy.data.objects.new('Tampico brush tufts',mesh)
    bpy.context.collection.objects.link(fibres);fibres.parent=head
    for mat in fibre:mesh.materials.append(mat)
    for poly,index in zip(mesh.polygons,colors):poly.material_index=index
    shaft=empty('Handle pivot',head);shaft.location.z=.14
    cylinder('Ash handle',shaft,.845,.024,1.69,wood)
    cylinder('Ferrule',shaft,.052,.033,.104,brass)
    cylinder('Dark handle cap',shaft,1.68,.027,.035,rubber)
    return head,shaft


def tree_copy(root):
    """Separate pose and object transforms, sharing the skin and broom geometry."""
    copies={}
    for ob in [root,*root.children_recursive]:
        new=ob.copy();bpy.context.collection.objects.link(new)
        copies[ob]=new
    for ob,new in copies.items():
        new.parent=copies.get(ob.parent)
        for mod in new.modifiers:
            if mod.type=='ARMATURE':mod.object=copies[mod.object]
    return copies


def pin(bone,target):
    con=bone.constraints.new('IK')
    con.target=target;con.chain_count=2;con.use_stretch=False
    return con


def orientation(bone,target):
    c=bone.constraints.new('COPY_ROTATION')
    c.target=target;c.owner_space='WORLD';c.target_space='WORLD'


def motion(actor,arm,brush,shaft,index):
    sign=1 if index%2==0 else -1
    voice='even' if index%2==0 else 'odd'
    strokes=[(round(t*FPS),strength) for t,part,strength in score['strokes'] if part in ('all',voice)]
    stroke_frames=[frame for frame,_ in strokes]
    bpy.context.view_layer.update()
    hands,feet={},{}
    for side,side_sign in [('L',-1),('R',1)]:
        hand=empty('Wrist target '+side,actor);hands[side]=hand
        pin(arm.pose.bones['forearm.'+side],hand)
        palm=arm.pose.bones['hand.'+side]
        orientation(palm,hand)
        hand.rotation_euler=(Matrix.Rotation(-.86,3,'X') @ arm.matrix_world.to_3x3() @ palm.bone.matrix_local.to_3x3()).to_euler()
        for digit in ['thumb','index','middle']:
            finger=arm.pose.bones['finger_'+digit+'.'+side]
            finger.rotation_mode='XYZ';finger.rotation_euler.x=-.62 if digit=='thumb' else .81
        foot=empty('Floor target '+side);feet[side]=foot
        c=pin(arm.pose.bones['shin.'+side],foot)
        guide=empty('Knee guide '+side,actor);guide.location=(side_sign*.25,-1.4,.58)
        c.pole_target=guide;c.pole_angle=math.radians(90 if side=='L' else -90)
        ankle=arm.pose.bones['foot.'+side]
        orientation(ankle,foot)
    # Save neutral orientations before moving the group around the stage.
    foot_basis={s:arm.matrix_world.to_3x3()@arm.data.bones['foot.'+s].matrix_local.to_3x3() for s in feet}
    def plant(b,side_sign):
        x,y,yaw,_=stage_path(b,index)
        dx=side_sign*.213
        dy=-.052 if side_sign==sign else .060
        return Vector((x+dx*math.cos(yaw)-dy*math.sin(yaw),y+dx*math.sin(yaw)+dy*math.cos(yaw),.111)),yaw

    frames=set(range(0,round((SMASHES[-1]+1)*FPS),2))
    for hit in SMASHES:
        frames.update(range(round((hit-1.5)*FPS),round((hit+1)*FPS)))
    for frame in stroke_frames:
        frames.update(range(max(0,frame-9),frame+8))
    for f in sorted(frames | {END}):
        t=f/FPS
        b=beat_at(t)
        mix,angle,grip_height,bend=slam_pose(t)
        ensemble_mix=mix
        stroke_index=bisect.bisect_left(stroke_frames,f-7)
        if not mix and stroke_index<len(strokes):
            frame,strength=strokes[stroke_index]
            if f>=frame-9:
                mix,angle,grip_height,bend=stroke_pose((f-frame)/FPS,strength)
        closing=smooth((t-(SMASHES[-1]-.35))/.35)
        energy=1-closing
        # Unison sweeps alternate with staggered answers and a lifted-knee passage.
        answer=(window(t,16,30)+window(t,76,96))*index*.5
        count=b-answer
        swing=math.sin(PI*count)
        stomp=window(t,46,62)+window(t,106,130)
        low=window(t,29,46)+window(t,93,107)
        knock=window(t,15,31)+window(t,63,82)+window(t,128,139)
        n=bisect.bisect_right(NOTES,t)
        age=t-NOTES[n-1] if n else 1
        attack=math.exp(-age/.085)*energy
        x,y,yaw,travel=stage_path(b,index)
        key(actor,'location',(x,y,0),f);key(actor,'rotation_euler',(0,0,yaw),f)
        sway=.082*swing*energy*(1-mix)
        drop=.075+.040*(1-math.cos(2*PI*count))+.11*low+.065*stomp+.065*travel
        drop=(drop*energy+.025*closing)*(1-mix)+bend*mix
        key(arm,'location',(sway,-.022*low-.12*mix*bend,-drop),f)
        torso=arm.pose.bones['torso_ctrl']
        torso.rotation_mode='XYZ'
        wanted=Matrix.Rotation((.12+.21*low+.06*attack)*energy*(1-mix)+bend*.95*mix,3,'X') @ Matrix.Rotation(-.09*swing*energy*(1-mix),3,'Z')
        rest=arm.matrix_local.to_3x3() @ torso.bone.matrix_local.to_3x3()
        key(torso,'rotation_euler',(rest.inverted()@wanted@rest).to_euler(),f)
        head=arm.pose.bones['head'];head.rotation_mode='XYZ'
        key(head,'rotation_euler',(.06*attack,.08*swing*energy,.025*swing*energy),f)

        upper_left=sign>0
        tilt=sign*(-.36+.23*swing+.12*knock)*energy+sign*.045*closing
        back=(.26+.10*low+.16*math.cos(PI*count))*energy+.055*closing
        direction=Vector((tilt,back,1)).normalized()
        brush_lift=(.012+.035*knock)*swing**2*energy+.14*stomp*max(0,swing)**2*energy
        # Floor strokes sit in front of the toes. On the final accent the head
        # plants and the hands hold the pole upright as the recording rings out.
        midpoint=Vector((sway+.10*swing*energy+sign*.19*closing,-.355-.07*low,0))
        mid_dist=1.23-.12*low-.17*brush_lift
        bx=midpoint.x-direction.x*mid_dist;by=midpoint.y-direction.y*mid_dist
        strike_yaw=-sign*.21*(1-ensemble_mix)
        yaw_brush=.18*swing*energy*(1-mix)+strike_yaw*mix
        # Turn the wooden block with the overhead arc, then level the bristles
        # before contact. Both grip targets follow the resulting rigid handle.
        pitch_block=-max(0,angle-.85)*mix
        key(brush,'rotation_euler',(pitch_block,0,yaw_brush),f)
        basis=brush.rotation_euler.to_matrix()
        socket=basis@Vector((0,0,.14))
        strike_dir=Matrix.Rotation(strike_yaw,3,'Z')@Vector((0,math.sin(angle),math.cos(angle)))
        strike_origin=Vector((0,-.31,grip_height))-strike_dir*1.10-socket
        base=Vector((bx,by,brush_lift)).lerp(strike_origin,mix)
        base.z=max(0,base.z)
        # After the 34.395 s accent the fourth dancer lifts the returning
        # brush over the passing partner's foot before the next sweep.
        if index==3:
            base.z+=.27*window(t,34.45,34.82,.12)
        direction=direction.lerp(strike_dir,mix).normalized()
        mid_dist=mid_dist*(1-mix)+1.10*mix
        # Steer the brush around the other dancers while keeping the middle
        # of the two-handed grip anchored and the pole rigid.
        grip_center=base+socket+direction*mid_dist
        # Work in the same frame as the planted shoes. Include the toe as well
        # as the ankle while a swinging foot turns to enter the next lane.
        front_toe=0.
        to_local=Matrix.Rotation(-yaw,3,'Z')
        for side,side_sign in [('L',-1),('R',1)]:
            step=math.floor(b)
            frac=b-step
            moving=(step%2==0)==(side_sign==-1)
            if moving:
                a,ra=plant(step-.5,side_sign);dest,rb=plant(step+1.5,side_sign)
                pos=a.lerp(dest,smooth(frac));lift=math.sin(PI*frac)**2*energy*(1-ensemble_mix)
                pos.y-=lift*(.035+.12*stomp);pos.z+=lift*(.041+.22*stomp+.075*travel)
                turn=ra+(rb-ra)*smooth(frac)
            else:
                pos,turn=plant(step+.5,side_sign)
            key(feet[side],'location',pos,f)
            key(feet[side],'rotation_euler',(Matrix.Rotation(turn,3,'Z')@foot_basis[side]).to_euler(),f)
            toe=pos+Matrix.Rotation(turn,3,'Z')@Vector((0,-.245,0))
            toe_local=to_local@(toe-Vector((x,y,0)))
            front_toe=min(front_toe,toe_local.y)
        base=clear_brush_path(base,basis,b,index,front_toe)
        toward_grip=grip_center-(base+socket)
        direction=toward_grip.normalized()
        mid_dist=min(toward_grip.length,1.44)
        key(brush,'location',base,f)
        local_dir=basis.inverted()@direction
        # Use the shortest local tilt to avoid twisting the pole as the
        # bristle block turns with the overhead swing.
        key(shaft,'rotation_euler',Vector((0,0,1)).rotation_difference(local_dir).to_euler(),f)
        origin=base+socket
        for side,side_sign in [('L',-1),('R',1)]:
            high=(side=='L')==upper_left
            grip=origin+direction*(mid_dist+(.19 if high else -.19))
            # The skin's curled fingers sit off the bone center. Seat the pole
            # in the visible palm, using the offset measured on the posed mesh.
            palm_offset=(.0753,.0969,.0364) if side=='L' else (.0524,.1126,.0500)
            key(hands[side],'location',grip+Vector(palm_offset),f)



bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene;scene.render.fps=FPS;scene.frame_start=0;scene.frame_end=END
bpy.ops.import_scene.gltf(filepath=str(ROOT/'assets/optimus-performer-v03.glb'))
arm=next(o for o in scene.objects if o.type=='ARMATURE')
for ob in list(scene.objects):
    if ob!=arm and ob.parent is None:bpy.data.objects.remove(ob,do_unlink=True)
arm.animation_data_clear()
for bone in arm.pose.bones:bone.matrix_basis=Matrix.Identity(4)
arm.location=(0,0,0)
for name,rgb,metal in [('Body',(.25,.023,.043),.42),('Head',(.58,.56,.49),.67),
    ('Face',(.026,.034,.034),.40),('Secondary_Body',(.31,.29,.25),.54),
    ('Hands',(.56,.52,.43),.52),('Lights',(1,.67,.3),.16)]:
    mat=bpy.data.materials.get(name)
    if mat:mat.user_remap(material('Jukebox '+name,rgb,metal))
wood=material('Oiled beech',(.51,.235,.063))
brass=material('Bronze ferrules',(.54,.31,.093),.64)
rubber=material('End caps',(.027,.032,.033))
fibre=[material('Brush fibre '+str(i),rgb) for i,rgb in enumerate([(.23,.104,.032),(.40,.23,.088),(.32,.165,.050)])]
base=empty('Broom player 1');arm.parent=base
brush,shaft=make_broom();brush.parent=base
cast=[(base,arm,brush,shaft)]
for i in range(1,5):
    dup=tree_copy(base)
    dup[base].name='Broom player '+str(i+1)
    cast.append(tuple(dup[o] for o in (base,arm,brush,shaft)))
exported=list(scene.objects)
for i,(actor,rig,br,handle) in enumerate(cast):
    motion(actor,rig,br,handle,i)
scene.frame_set(0)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'models/entertainer-brooms.blend'),compress=True)
bpy.ops.object.select_all(action='DESELECT')
for obj in exported:obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(ROOT/'assets/entertainer-brooms.glb'),export_format='GLB',
    use_selection=True,export_animation_mode='SCENE',export_anim_scene_split_object=False,
    export_force_sampling=True,export_frame_range=True,export_cameras=False,export_lights=False)

# Blender repeats identical geometry and keyframe data across the five skins.
# Keep the independent rigs and let equal buffer views reference the same bytes.
path=ROOT/'assets/entertainer-brooms.glb'
raw=path.read_bytes()
json_size=struct.unpack_from('<I',raw,12)[0]
doc=json.loads(raw[20:20+json_size])
binary=raw[28+json_size:]
packed=bytearray()
offsets={}
for view in doc['bufferViews']:
    start=view.get('byteOffset',0)
    data=binary[start:start+view['byteLength']]
    if data not in offsets:
        offsets[data]=len(packed)
        packed.extend(data)
        packed.extend(bytes(-len(packed)%4))
    view['byteOffset']=offsets[data]
doc['buffers'][0]['byteLength']=len(packed)
header=json.dumps(doc,separators=(',',':')).encode()
header+=b' '*(-len(header)%4)
path.write_bytes(struct.pack('<4sIII4s',b'glTF',2,28+len(header)+len(packed),len(header),b'JSON')
                 +header+struct.pack('<I4s',len(packed),b'BIN\0')+packed)
