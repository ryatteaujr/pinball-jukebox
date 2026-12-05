"""Build the two B2 dance rigs from Ron's aligned turnaround images and the trio score.

blender -b --python scripts/build_dancing_dogs.py -- path/to/Jukebox_Dog_3D_Reference_Pack.zip
Ring measurements are in the supplied 768px front and right-facing profile views.
"""
import json
import math
import sys

import zipfile
from pathlib import Path

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
SCORE = json.loads((ROOT / 'assets/christmas-score.json').read_text())
FPS = 24
BEAT = 60 / 160
PI = math.pi
VIEW_NAMES = ('Front', 'Profile_Nose_Right', 'Back', 'Profile_Nose_Left')

# Each row is (image y, left, right, far back, foremost). Model the limbs
# separately so a shuffle can uncover the fur behind each paw.
LOUIE = {
    'body': [(277,309,466,306,440),(305,283,490,274,458),(355,254,516,251,481),
             (408,251,516,249,495),(457,250,514,240,500),(507,253,511,236,485),
             (550,257,510,249,462),(586,276,494,271,442),(612,332,435,308,413),(617,377,387,348,361)],
    'head': [(142,374,390,376,405),(149,331,430,347,444),(168,298,465,324,474),
             (192,287,478,309,494),(216,284,479,295,515),(244,280,483,282,538),
             (263,279,485,281,547),(289,277,486,289,535),(313,279,486,303,508),
             (330,293,470,322,477),(346,316,449,344,453),(354,352,419,373,427),(356,381,389,396,406)],
    'ear': [(137,305,324,370,396),(143,289,344,354,408),(152,277,347,343,412),
            (165,267,337,337,408),(181,265,320,337,399),(196,273,302,342,387),(199,281,292,353,371)],
    'arm': [(344,277,295,345,378),(361,254,311,326,407),(385,233,315,322,433),
            (408,225,309,334,452),(434,234,304,370,467),(459,247,313,404,483),
            (484,249,319,428,490),(501,253,316,443,488),(518,264,297,456,476),(521,276,285,461,467)],
    'foot': [(506,284,319,319,370),(535,257,340,286,390),(576,252,351,274,400),
             (606,258,344,286,399),(633,271,331,298,389),(660,277,332,304,384),
             (681,272,334,307,400),(697,261,339,315,417),(709,257,338,319,419),
             (718,264,333,324,413),(720,278,323,337,400)]
}
YORKIE = {
    'body': [(329,362,413,319,390),(358,334,432,305,400),(386,322,444,298,420),
             (423,323,443,296,428),(459,331,438,293,425),(497,325,447,288,416),
             (534,318,451,281,407),(562,307,460,276,404),(589,318,454,288,403),
             (606,340,432,313,391),(611,377,390,344,358)],
    'head': [(207,376,390,343,361),(213,350,414,324,381),(225,327,438,310,401),
             (247,311,453,300,424),(268,306,458,297,449),(281,310,455,299,478),
             (293,313,453,303,482),(308,320,448,310,465),(325,328,438,320,440),
             (340,340,428,330,411),(354,358,412,346,392),(360,379,394,363,377)],
    'ear': [(172,293,296,337,340),(178,290,302,332,344),(193,290,321,328,351),
            (213,292,337,324,359),(239,293,346,318,364),(257,298,339,316,361),
            (266,310,330,324,350),(268,319,323,335,340)],
    'arm': [(369,332,344,363,382),(382,318,351,354,400),(404,303,345,365,435),
            (423,291,337,381,455),(449,278,324,418,478),(472,271,314,450,499),
            (487,270,307,466,505),(497,277,298,477,498),(499,285,290,486,490)],
    'foot': [(530,322,345,316,374),(549,310,361,304,387),(576,301,368,301,400),
             (600,300,362,307,407),(625,303,354,314,395),(650,308,350,321,381),
             (676,310,346,321,372),(694,306,346,321,388),(709,298,348,327,402),
             (718,302,345,334,400),(720,309,340,343,392)],
    'tail': [(478,371,394,287,310),(505,361,408,275,305),(536,361,410,263,304),
             (567,370,407,262,293),(596,377,397,268,280),(604,387,390,274,277)]
}


def coat_views(archive, dog, directory):
    result = []
    for view in VIEW_NAMES:
        name = f'{dog}_{view}.png'
        path = directory / name
        path.write_bytes(archive.read(f'modeling/{dog}/{name}'))
        img = bpy.data.images.load(str(path))
        w, h = img.size
        # Read the source bytes as display colors, independent of Blender's
        # default input transform, then write them to the sRGB coat attribute.
        img.colorspace_settings.name='Non-Color'
        rgba = np.empty(w*h*4, dtype=np.float32)
        img.pixels.foreach_get(rgba)
        rgba = rgba.reshape(h,w,4)[::-1].copy()
        good = rgba[:,:,3] > .70
        # Extend edge colors into the transparent margins of each scan line.
        # This also handles tiny gaps in the source fur silhouette.
        for y in np.flatnonzero(good.any(axis=1)):
            xs = np.flatnonzero(good[y])
            xx = np.arange(w)
            left = xs[np.maximum(0, np.searchsorted(xs,xx,side='right')-1)]
            right = xs[np.minimum(len(xs)-1, np.searchsorted(xs,xx))]
            rgba[y] = rgba[y,np.where(xx-left < right-xx,left,right)]
        ys = np.flatnonzero(good.any(axis=1))
        rgba[:ys[0]] = rgba[ys[0]]
        rgba[ys[-1]+1:] = rgba[ys[-1]]
        result.append(rgba[:,:,:3])
        bpy.data.images.remove(img)
    return result


def smooth_profile(rows, values, samples):
    """Round the loft through each measured ring without overshooting a paw tip."""
    delta=np.diff(values)/np.diff(rows)
    tangents=np.zeros(len(values))
    tangents[0],tangents[-1]=delta[0],delta[-1]
    a,b=delta[:-1],delta[1:]
    same=a*b>0
    tangents[1:-1][same]=2*a[same]*b[same]/(a[same]+b[same])
    i=np.clip(np.searchsorted(rows,samples,side='right')-1,0,len(rows)-2)
    span=rows[i+1]-rows[i]
    t=(samples-rows[i])/span
    blend=t*t*(3-2*t)
    return ((1-blend)*values[i]+blend*values[i+1]
            +span*(t*(1-t)**2*tangents[i]-t*t*(1-t)*tangents[i+1]))


def make_skin(dog, spec, scale, views):
    verts, faces, colors, influences = [], [], [], {}
    def assign(bone, indices, weights):
        influences.setdefault(bone, []).extend(zip(indices, weights))
    def section(part, side=None):
        table = np.array(spec[part], dtype=float)
        if side == 'R':
            table[:,1:3] = 768-table[:,[2,1]]
            if part == 'ear' and dog == 'Yorkie':
                table[:,0] -= 3
        # Higher tessellation on the face preserves eyes, nose and coat markings.
        step, count = (1.6,256) if part == 'head' else (2.8,100) if part=='body' else (2.2,88)
        v = np.linspace(table[0,0],table[-1,0], math.ceil((table[-1,0]-table[0,0])/step)+1)
        limits = [smooth_profile(table[:,0],table[:,i],v)[:,None] for i in range(1,5)]
        l,r,b,f = limits
        theta = np.arange(count)*2*PI/count
        sn,cs = np.sin(theta),np.cos(theta)
        x = (r+l)/2+(r-l)/2*sn
        depth = (f+b)/2+(f-b)/2*cs
        y = np.broadcast_to(v[:,None],x.shape)
        if part=='head':
            def bulge(cx,cy,rx,ry):
                return np.exp(-((x-cx)/rx)**2-((y-cy)/ry)**2)
            if dog=='Louie':
                sculpt = 12*bulge(378,241,24,18)
                sculpt += 14*(bulge(343,277,23,29)+bulge(411,277,23,29))
                sculpt -= 9*(bulge(331,220,18,13)+bulge(432,225,18,13))
            else:
                sculpt = 14*bulge(385,293,19,16)+7*bulge(385,307,34,23)
            depth += sculpt*np.clip(cs,0,1)**3
        ix = np.rint(x).astype(int)
        iy = np.rint(y).astype(int)
        ip = np.rint(depth).astype(int)
        front_x = ix.copy()
        if part=='body':
            # The main coat under the detached forelegs uses adjoining chest fur.
            mid = 384
            visible = (np.interp(y,[340,390,515,525,552],[.78,.42,.36,.44,1])
                       if dog=='Louie' else np.interp(y,[365,412,498,525],[.88,.66,.68,1]))
            front_x = np.rint(mid+(ix-mid)*visible).astype(int)
        front = views[0][iy,front_x]
        back = views[2][iy,768-ix]
        profile_x = ip.copy()
        if part=='body':
            # Reconstruct flanks obscured by the forepaws in both profiles.
            cover = np.clip((y-345)/35,0,1)*np.clip((550-y)/30,0,1)
            edge = 318 if dog=='Louie' else 346
            profile_x = np.rint(ip-cover*np.maximum(ip-edge,0)*.86).astype(int)
        side_coat = np.where((sn>0)[None,:,None],views[1][iy,profile_x],views[3][iy,768-profile_x])
        if part=='arm':
            # Inside of the limb is normally hidden in the reference profile.
            inner = (sn>0) if side=='L' else (sn<0)
            side_coat[:,inner] = front[:,inner]
        # Keep the face head-on over its central arc, then feather into profile.
        fw = np.clip((cs-.22)/.44,0,1)
        bw = np.clip((-cs-.22)/.44,0,1)
        fw = fw*fw*(3-2*fw)
        bw = bw*bw*(3-2*bw)
        rgb = front*fw[None,:,None]+back*bw[None,:,None]+side_coat*(1-fw-bw)[None,:,None]
        coords = np.stack(((x-384)*scale,(384-depth)*scale,(720-y)*scale),axis=-1)
        offset = len(verts)
        verts.extend(coords.reshape(-1,3).tolist())
        colors.extend(rgb.reshape(-1,3))
        for row in range(len(v)-1):
            a = offset+row*count
            for j in range(count):
                k = (j+1)%count
                faces.append((a+j,a+count+j,a+count+k,a+k))
        faces.append(tuple(offset+j for j in range(count)))
        base = offset+(len(v)-1)*count
        faces.append(tuple(base+j for j in reversed(range(count))))
        ids = np.arange(offset,len(verts))
        bone = {'body':'Chest','head':'Head','tail':'Tail'}.get(part,part.title()+'.'+str(side))
        if part=='foot':
            # A planted foot stays still. Its upper thigh follows the shifting pelvis.
            leg = np.clip((y.ravel()-548)/91,0,1)
            leg = leg*leg*(3-2*leg)
            assign(bone,ids,leg)
            assign('Chest',ids,1-leg)
        else:
            assign(bone,ids,np.ones(len(ids)))
    for part in spec:
        if part in ('ear','foot','arm'):
            for side in ('L','R'):
                section(part,side)
        else:
            section(part)
    mesh=bpy.data.meshes.new(dog+' coat')
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    obj=bpy.data.objects.new(dog+' | painted coat',mesh)
    bpy.context.collection.objects.link(obj)
    color=mesh.color_attributes.new(name='Turnaround coat',type='BYTE_COLOR',domain='POINT')
    rgba=np.ones((len(colors),4),dtype=np.float32)
    rgba[:,:3]=np.asarray(colors)
    color.data.foreach_set('color_srgb',rgba.ravel())
    mesh.color_attributes.active_color=color
    mesh.polygons.foreach_set('use_smooth',np.ones(len(mesh.polygons),dtype=bool))
    mat=bpy.data.materials.new(dog+' | reference coat')
    mat.use_nodes=True
    bs=mat.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Roughness'].default_value=.94
    bs.inputs['Specular IOR Level'].default_value=.13
    paint=mat.node_tree.nodes.new('ShaderNodeVertexColor')
    paint.layer_name=color.name
    mat.node_tree.links.new(paint.outputs['Color'],bs.inputs['Base Color'])
    mesh.materials.append(mat)
    for bone,items in influences.items():
        group=obj.vertex_groups.new(name=bone)
        # Batch rigid vertices; quantize the short thigh blending region.
        by_weight={}
        for i,weight in items:
            weight=round(float(weight)*128)/128
            if weight:
                by_weight.setdefault(weight,[]).append(int(i))
        for weight,indices in by_weight.items():
            group.add(indices,weight,'REPLACE')
    return obj


def rig(dog, skin, scale):
    louie = dog=='Louie'
    arm=bpy.data.armatures.new(dog+' dance skeleton')
    rig=bpy.data.objects.new(dog+' | dance rig',arm)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active=rig
    bpy.ops.object.mode_set(mode='EDIT')
    def joint(name,x,depth,v,parent=None):
        bone=arm.edit_bones.new(name)
        pos=((x-384)*scale,(384-depth)*scale,(720-v)*scale)
        bone.head=pos
        bone.tail=(pos[0],pos[1]+25*scale,pos[2])
        if parent:
            bone.parent=arm.edit_bones[parent]
    joint('Chest',384,368,547)
    joint('Head',384,384,332 if louie else 347,'Chest')
    for side,sign in [('L',-1),('R',1)]:
        joint('Ear.'+side,384+sign*(61 if louie else 56),372 if louie else 342,158 if louie else 244,'Head')
        joint('Arm.'+side,384+sign*(86 if louie else 48),363 if louie else 382,364 if louie else 391,'Chest')
        joint('Foot.'+side,384+sign*(81 if louie else 52),352,678)
    if not louie:
        joint('Tail',385,290,502,'Chest')
    bpy.ops.object.mode_set(mode='OBJECT')
    skin.parent=rig
    skin.modifiers.new('Dance skeleton','ARMATURE').object=rig
    return rig


def smooth(x):
    x=max(0,min(1,x))
    return x*x*(3-2*x)


def nod(after, start):
    """A gentle down-and-up acknowledgement after the music stops."""
    return smooth((after-start)/.20)*(1-smooth((after-start-.20)/.23))


def baby_cha_cha(count, accent, scale, stance):
    """Two mirrored twelve-count phrases over the six bars of piano stabs."""
    def turn(at):
        # Start broadside on count four, show the back, then face the audience.
        return 2*PI*(smooth((at-2)/6.5)-smooth((at-14)/6.5))

    phrase=count%12
    mirror=1 if count<12 else -1
    angle=turn(count)
    rock=math.sin(PI*count)
    roll=math.sin(PI*count/2)
    raised=smooth((phrase-3.8)/1.15)*(1-smooth((phrase-7.7)/1.2))
    dip=smooth((phrase-8.35)/.8)*(1-smooth((phrase-9.6)/1.45))
    hips=33*rock
    down=9*math.cos(2*PI*count)+16*dip
    pose={
        'Chest': ((.07+.50*dip-.105*raised,.14*rock,angle+.24*roll),
                  (scale*hips*math.cos(angle),scale*hips*math.sin(angle),-scale*down)),
        'Head': ((.14*accent+.18*dip,-.10*rock,-.23*roll+.10*mirror*raised),None)
    }
    for side,sign in [('L',-1),('R',1)]:
        high=raised if sign==mirror else 0
        pump=sign*math.sin(PI*count-.4)
        low_pitch=-.74-.40*pump-.18*accent+.68*dip
        low_spread=-sign*(.48+.24*pump+.40*dip)
        # Fan the raised paw outside the ear so the silhouette reads head-on.
        pose['Arm.'+side]=((low_pitch*(1-high)+(-2.65-.09*pump)*high,
                            low_spread*(1-high)+sign*.65*high,
                            sign*((.14+.30*pump)*(1-high)-.11*high)),None)

        # A planted foot holds its heading and position. Only the airborne
        # paw travels around the pivot to meet the next supporting stance.
        step=math.floor(count)
        fraction=count-step
        swinging=(step%2==0)==(sign==-1)
        if swinging:
            departure,arrival=turn(step-.5),turn(step+1.5)
            foot_yaw=departure+(arrival-departure)*smooth(fraction)
            lift=math.sin(PI*fraction)**2
        else:
            foot_yaw=turn(step+.5)
            lift=0
        x,y=sign*stance.x,stance.y
        cs,sn=math.cos(foot_yaw),math.sin(foot_yaw)
        reach=20*lift
        pose['Foot.'+side]=((-.21*lift,-sign*.08*lift,foot_yaw),
                             (scale*(x*cs-(y-reach)*sn-x),
                              scale*(x*sn+(y-reach)*cs-y),scale*42*lift))
    return pose


def animate(rig,dog,scale):
    louie=dog=='Louie'
    bones=rig.data.bones
    stance=(bones['Foot.R'].head_local-bones['Chest'].head_local)/scale
    score=SCORE['parts']['piano']
    start=score[0][0]
    end=max(e[0] for e in score)
    accented=[(t,gain) for t,pitches,_,gain in score if max(pitches)>=60]
    def key(name,frame,rot,loc=None):
        if name in feature_pose:
            target_rot,target_loc=feature_pose[name]
            rot=tuple(a+(b-a)*blend for a,b in zip(rot,target_rot))
            if loc is not None:
                loc=tuple(a+(b-a)*blend for a,b in zip(loc,target_loc))
        bone=rig.pose.bones[name]
        bone.rotation_mode='XYZ'
        bone.rotation_euler=rot
        bone.keyframe_insert(data_path='rotation_euler',frame=frame,group=name)
        if loc is not None:
            bone.location=loc
            bone.keyframe_insert(data_path='location',frame=frame,group=name)
    scene=bpy.context.scene
    scene.frame_start=0
    # Keep the final musical pose, then give the two dogs time to acknowledge
    # each other while the audio is silent.
    scene.frame_end=math.ceil((SCORE['duration']+2.35)*FPS)
    scene.render.fps=FPS
    for frame in range(scene.frame_end+1):
        t=frame/FPS
        beat=(t-start)/BEAT
        # Both hind paws touch down at each beat. Louie's upper-body
        # phrasing leads by one of the six reference poses.
        phase=PI*(beat-.5)
        swing=math.sin(phase+(PI/3 if louie else 0))
        weight=math.cos(phase)
        energy=smooth((t+.08)/.3)*(1-smooth((t-end)/.35))
        bridge=smooth((beat-54)/2)*(1-smooth((beat-78)/2))
        accent=max([0]+[gain*(1-(t-on)/.20)**2 for on,gain in accented if 0<=t-on<.20])
        # The bridge downbeat at 21.12s introduces the repeated four-note stabs.
        count=beat-14*4
        blend=smooth(count/.5)*smooth((24-count)/.7)
        feature_pose=baby_cha_cha(count,accent,scale,stance) if blend else {}
        bow=smooth((t-end+.05)/.22)*(1-smooth((t-end-.3)/.48))
        after=t-SCORE['duration']
        glance=smooth((after-.12)/.58)
        toward= -1 if louie else 1
        thanks=nod(after,.96 if louie else 1.34)
        sway=(23 if louie else 30)*weight*energy
        bounce=(10 if louie else 14)*(1-math.cos(2*phase))*.5*energy
        key('Chest',frame,(.055*accent-.08*bow+(.0 if louie else -.10),.095*weight*energy,
                           .09*swing*energy+toward*.18*glance),
            (sway*scale,0,(bounce-8*bow)*scale))
        key('Head',frame,(.105*accent+.19*bow+.27*thanks,.07*swing*energy,
            ((.26 if louie else .13)+.14*bridge)*swing*energy+toward*1.16*glance))
        for side,sign in [('L',-1),('R',1)]:
            lift=max(0,-sign*weight)**1.7*energy
            key('Foot.'+side,frame,(-lift*(.24 if louie else .33),-.09*sign*lift,sign*.12*lift),
                (sign*lift*scale*13,-lift*scale*((48 if louie else 56)+bridge*18),lift*scale*(43 if louie else 49)))
            key('Arm.'+side,frame,((-.24 if louie else -.85)+(.13 if louie else .26)*swing*energy
                -.18*accent-.20*bridge,sign*(.05+.09*weight*energy),sign*.07*swing*energy))
            key('Ear.'+side,frame,(.065*swing*energy,sign*.065*accent,.035*weight*energy))
        if not louie:
            key('Tail',frame,(-.08*accent,.20*math.sin(2*phase)*energy,.21*swing*energy))


def build(archive,directory,dog):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    spec, scale = (LOUIE,.93/583) if dog=='Louie' else (YORKIE,.73/550)
    skin=make_skin(dog,spec,scale,coat_views(archive,dog,directory))
    skeleton=rig(dog,skin,scale)
    animate(skeleton,dog,scale)
    bpy.context.scene.frame_set(0)
    skeleton.animation_data.action.name=dog+' | Linus and Lucy'
    bpy.context.preferences.filepaths.save_version=0
    name='christmas-'+dog.lower()
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'models'/(name+'.blend')),compress=True)
    bpy.ops.export_scene.gltf(filepath=str(ROOT/'assets'/(name+'.glb')),export_format='GLB',
        export_animation_mode='SCENE',export_anim_scene_split_object=False,export_frame_range=True,
        export_force_sampling=True,export_cameras=False,export_lights=False)


if __name__=='__main__':
    pack=Path(sys.argv[sys.argv.index('--')+1])
    temp=ROOT/'audit'/'dog-turnarounds'
    temp.mkdir(parents=True,exist_ok=True)
    with zipfile.ZipFile(pack) as archive:
        dogs=sys.argv[sys.argv.index('--')+2:] or ('Louie','Yorkie')
        for dog in dogs:
            if dog not in ('Louie','Yorkie'):
                raise ValueError(f'Unknown dog: {dog}')
            build(archive,Path(temp),dog)
