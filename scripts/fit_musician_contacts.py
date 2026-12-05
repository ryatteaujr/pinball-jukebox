"""Bake musician poses in instrument space, targeting the ends of the skinned digits."""
from array import array
from bisect import bisect_right
import math
import bpy
from mathutils import Vector, Matrix, Quaternion

V = Vector
IDENTITY = Quaternion()
DIGITS = ('thumb', 'index', 'middle', 'ring')
ZERO = V((0,0,0))
FRONT = V((0,-1,0))
UP = V((0,0,1))
RIGHT = V((1,0,0))


def unit(x):
    return min(1.,max(0.,x))


def ease(x):
    x=unit(x)
    return x*x*(3-2*x)


def two_links(start, target, pole, length, distal):
    axis=target-start
    distance=min(length+distal-.000001,max(abs(length-distal)+.000001,axis.length))
    axis.normalize()
    bend=(pole-axis*pole.dot(axis)).normalized()
    along=(length*length+distance*distance-distal*distal)/(2*distance)
    return start+axis*along+bend*math.sqrt(max(0.,length*length-along*along)),start+axis*distance


def fit_digits(arm, space):
    transform=space@arm.matrix_world
    inv=transform.inverted()
    meshes=[m for m in bpy.context.scene.objects if m.type=='MESH' and m.find_armature()==arm]
    # The four visible mechanical digits fan out across the depth of the rest
    # hand. The imported rig instead grouped them across the palm thickness.
    shapes={}
    weights=[]
    for side in 'LR':
        origin=transform@arm.data.bones['hand.'+side].head_local
        groups=[[] for _ in DIGITS]
        for mesh in meshes:
            matrix=space@mesh.matrix_world
            relevant={g.index for g in mesh.vertex_groups if g.name.endswith('.'+side) and
                      (g.name.startswith('finger_') or g.name.startswith('hand.'))}
            for vertex in mesh.data.vertices:
                if not vertex.groups or max(vertex.groups,key=lambda g:g.weight).group not in relevant:continue
                point=matrix@vertex.co-origin
                f=unit((-point.z-.075)/.105)
                lanes=[a+(b-a)*f for a,b in zip((-.098,-.071,-.036,-.005),(-.139,-.094,-.047,-.005))]
                index=min(range(4),key=lambda i:abs(point.y-lanes[i]))
                groups[index].append(point)
                weights.append((mesh,vertex.index,side,index,point,[g.group for g in vertex.groups]))
        for i,pts in enumerate(groups):
            lowest=min(p.z for p in pts)
            pad=[p for p in pts if p.z<lowest+.003]
            center=sum(pad,ZERO.copy())/len(pad)
            tip=min(pad,key=lambda p:(p-center).length)
            z=(-.066,-.079,-.088,-.087)[i]
            knuckle=V((tip.x*.75,(-.098,-.071,-.036,-.005)[i],z))
            joint=knuckle.lerp(tip,.51)
            shapes[side,i]=(origin+knuckle,origin+joint,origin+tip)
    bpy.context.view_layer.objects.active=arm
    bpy.ops.object.mode_set(mode='EDIT')
    bones=arm.data.edit_bones
    for (side,i),(base,mid,pad) in shapes.items():
        name='finger_'+DIGITS[i]
        first=bones.get(name+'.'+side) or bones.new(name+'.'+side)
        first.use_connect=False;first.parent=bones['hand.'+side]
        first.head=inv@base;first.tail=inv@mid
        end=bones.get(name+'_pad.'+side) or bones.new(name+'_pad.'+side)
        end.parent=first;end.head=inv@mid;end.tail=inv@pad;end.use_connect=True
    bpy.ops.object.mode_set(mode='OBJECT')
    for mesh,vid,side,i,p,old in weights:
        name='finger_'+DIGITS[i]
        base,mid,_=shapes[side,i]
        wrist=transform@arm.data.bones['hand.'+side].head_local
        z=p.z+wrist.z
        proximal=unit((base.z+.005-z)/.010)
        distal=unit((mid.z+.005-z)/.010)
        for idx in old:mesh.vertex_groups[idx].remove([vid])
        for bone,w in [('hand.'+side,1-proximal),(name+'.'+side,proximal*(1-distal)),
                       (name+'_pad.'+side,proximal*distal)]:
            if w>0:
                group=mesh.vertex_groups.get(bone) or mesh.vertex_groups.new(name=bone)
                group.add([vid],w,'REPLACE')


class Rig:
    def __init__(self,arm,space):
        self.arm=arm
        matrix=space@arm.matrix_world
        self.rest={b.name:matrix@b.head_local for b in arm.data.bones}
        self.rotation={b.name:(matrix@b.matrix_local).to_quaternion() for b in arm.data.bones}
        self.delta={};self.keys={};self.previous={}
        self.origins={};self.max_error=0.
        for side in 'LR':
            for name in ('upper_arm','forearm','hand'):
                b=arm.pose.bones[name+'.'+side]
                for c in list(b.constraints):b.constraints.remove(c)

    def pose(self,name,parent,delta):
        parent_delta=self.delta.get(parent,IDENTITY)
        self.delta[name]=delta
        self.origins[name]=(self.origins[parent]+parent_delta@(self.rest[name]-self.rest[parent])
                            if parent in self.origins else self.rest[name])
        q=self.rotation[name].inverted()@parent_delta.inverted()@delta@self.rotation[name]
        if name in self.previous:q.make_compatible(self.previous[name])
        self.previous[name]=q
        self.keys.setdefault(name,array('f')).extend(q)

    def chain(self,names,parent,goal,pole):
        a,b,c=names
        root=self.origins[parent]+self.delta[parent]@(self.rest[a]-self.rest[parent])
        first=self.rest[b]-self.rest[a];second=self.rest[c]-self.rest[b]
        joint,tip=two_links(root,goal,pole,first.length,second.length)
        parent_delta=self.delta[parent]
        d=(parent_delta@first).rotation_difference(joint-root)@parent_delta
        self.pose(a,parent,d)
        self.pose(b,a,(d@second).rotation_difference(tip-joint)@d)
        return tip

    def digit(self,side,i,hand,goal,pole):
        a='finger_'+DIGITS[i]+'.'+side;b='finger_'+DIGITS[i]+'_pad.'+side
        c=b+' endpoint'
        if c not in self.rest:
            bone=self.arm.data.bones[b]
            self.rest[c]=self.rest[b]+self.rotation[b]@V((0,bone.length,0))
        return self.chain((a,b,c),hand,goal,pole)

    def finish(self):
        # One densely sampled action exports identically after pauses and seeks.
        from bpy_extras.anim_utils import action_get_channelbag_for_slot
        arm=self.arm
        for name,values in self.keys.items():
            bone=arm.pose.bones[name];bone.rotation_mode='QUATERNION'
            path=bone.path_from_id('rotation_quaternion')
            bone.keyframe_insert(data_path='rotation_quaternion',frame=0)
            bag=action_get_channelbag_for_slot(arm.animation_data.action,arm.animation_data.action_slot)
            for i in range(4):
                fc=bag.fcurves.find(path,index=i)
                fc.keyframe_points.clear()
                n=len(values)//4;fc.keyframe_points.add(n)
                pts=array('f',[0])*(2*n)
                pts[0::2]=array('f',range(n));pts[1::2]=values[i::4]
                fc.keyframe_points.foreach_set('co',pts)
                fc.update()


def hand_frame(length,width):
    z=-length.normalized()
    y=(width-z*z.dot(width)).normalized()
    return Matrix((y.cross(z),y,z)).transposed().to_quaternion()


def prepared(events,fps,side,role):
    rows=[]
    for time,pitches,length,*_ in events:
        if role=='piano' and ((min(pitches)<58)!=(side=='L')):continue
        rows.append((round(time*fps),tuple(pitches),max(1,round(length*fps))))
    return rows,[e[0] for e in rows]


def state(rows,frames,f,role,side):
    i=max(0,bisect_right(frames,f)-1);j=min(len(rows)-1,i+1)
    t,notes,d=rows[i];end=frames[j];gap=max(1,end-t)
    hold=min(d,max(0,gap-2)) if role=='piano' else 0
    if side=='L' and role!='piano':hold=max(0,gap-2)
    start=min(end-1,t+hold)
    u=ease((f-start)/max(1,end-start)) if j!=i else 0
    lift=math.sin(math.pi*unit((f-start)/max(1,end-start))) if start<f<end else 0
    if f<t:lift=unit((t-f)/3)
    if i==j and f>t+d:lift=unit((f-t-d)/3)
    return i,j,u,lift


def player(arm,scene,role,events,actor=None,keys=None):
    space=actor.matrix_world.inverted() if actor else Matrix.Identity(4)
    fit_digits(arm,space)
    rig=Rig(arm,space)
    sides={s:prepared(events,scene.render.fps,s,role) for s in 'LR'}
    piano=role=='piano'
    angle={'banjo':-1.04,'guitar':-1.13,'bass':-.40,'piano':0}[role]
    orient=Matrix.Rotation(angle,3,'Y')
    cross=orient@RIGHT;along=orient@UP
    fret_origin={'banjo':(.17,-.33,1.22),'guitar':(.19,-.29,1.29),'bass':(.26,-.36,.71),'piano':(0,0,0)}[role]
    base=V(fret_origin)
    def string_point(i,position):
        count={'banjo':5,'guitar':6,'bass':4}[role]
        depth={'guitar':-.127,'bass':-.173,'banjo':-.126+.005*(position+.221)/1.281}[role]
        return base+along*position+cross*((i-(count-1)/2)*.013)+V((0,depth,0))
    stops=[]
    if role in ('bass','banjo'):
        tuning=(28,33,38,43) if role=='bass' else (50,55,59,62)
        bridge,nut=(-.15,1.34) if role=='bass' else (-.105,1.06)
        last_fret=7
        for n,(_,pitches,*_) in enumerate(events):
            note=pitches[0]
            while note>tuning[-1]+19:note-=12
            while note<tuning[0]+1:note+=12
            options=[(s,note-open_note) for s,open_note in enumerate(tuning) if 1<=note-open_note<=20]
            string,fret=min(options,key=lambda v:.45*abs(v[1]-last_fret)+abs(v[1]-7))
            z=bridge+(nut-bridge)*2**(-(fret-.16)/12)
            plucked=4 if role=='banjo' and note==67 and n%8 in (0,3,5) else string
            if plucked==4 and stops:
                string,z=stops[-1][:2]
            stops.append((string,z,plucked))
            last_fret=fret
    def shape(side,n,notes):
        sign=-1 if side=='L' else 1
        if piano:
            digits={1:[1+n%2],2:[0,3],3:[0,1,3],4:[0,1,2,3]}[len(notes)]
            order=sorted(zip(digits,sorted(notes,reverse=side=='L')))
            contact={i:V((keys[k].location.x,-.489 if k%12 not in (0,2,4,5,7,9,11) else -.425,
                            (.718 if k%12 not in (0,2,4,5,7,9,11) else .69)+.0175-.018)) for i,k in order}
            palm=hand_frame(V((0,-.82,-.57)),RIGHT*sign)
            shifts=[t-palm@(rig.rest['finger_'+DIGITS[i]+'_pad.'+side]-rig.rest['hand.'+side]) for i,t in contact.items()]
            wrist=sum(shifts,ZERO.copy())/len(shifts)+V((0,.019,.033))
            pole=V((sign*.65,.1,-1));arch=UP
        else:
            fret=side=='L'
            if fret:
                idx=(n//2)%3+1
                length={'banjo':.59+.014*((notes[-1]-54)%15),'bass':.74+.017*(notes[0]%12),'guitar':.45+.013*(notes[-1]%12)}[role]
                string=(n//3)%6
                if stops:string,length,_=stops[n]
                hit=string_point(string,length)
                # Enter from the lower edge of the neck and curl back to the string.
                wrist=hit-cross*.143-FRONT*.024
                palm=hand_frame(cross*.96+FRONT*.30,along)
                arch=FRONT;pole=-cross*.88-RIGHT*.40+UP*-.12
            else:
                idx=(0,1,2,0,1,0,2,1)[n%8] if role=='banjo' else (1+n%2)
                string=stops[n][2] if stops else n%6
                length={'banjo':.038,'bass':.63,'guitar':.015}[role]
                hit=string_point(string,length)
                wrist=hit+cross*.10+FRONT*.081-along*.035
                palm=hand_frame(-cross*.76-FRONT*.63,along)
                arch=FRONT
                pole=(RIGHT*.75+UP*3+FRONT*2 if role=='banjo' else
                      RIGHT*1.25+UP*3+FRONT*2 if role=='guitar' else RIGHT*.83+UP*.32+FRONT*1.5)
            contact={idx:hit}
            if role=='guitar' and fret:
                # Compact three-note voicings on neighboring strings in standard tuning.
                strings=(1,2,3) if notes[0]==55 else (2,3,4)
                pitches=(40,45,50,55,59,64)
                voicing=sorted([(-.15+1.08*2**(-(note-pitches[string]-.16)/12),string)
                              for string,note in zip(strings,notes)])
                contact={k:string_point(string,z) for k,(z,string) in enumerate(voicing,1)}
                wrist=sum(contact.values(),ZERO.copy())/3-cross*.130-FRONT*.018
            elif role=='guitar':
                contact={1:string_point(0 if n%2==0 else 5,length)}
        return wrist,palm,contact,pole,arch
    shapes={s:[shape(s,n,e[1]) for n,e in enumerate(sides[s][0])] for s in 'LR'}
    for f in range(scene.frame_end+1):
        t=f/scene.render.fps;phase=math.tau*t/(.75 if piano or role!='banjo' else .77)
        hip=Quaternion(UP,.030*math.sin(phase*.5))@Quaternion(RIGHT,.018*math.sin(phase))
        rig.pose('pelvis_ctrl',None,hip)
        lean={'guitar':.16,'banjo':.28}.get(role,0)
        upper=hip@Quaternion(V((0,1,0)),.035*math.sin(phase+.5))@Quaternion(RIGHT,lean+.035*math.cos(phase))
        rig.pose('torso_ctrl','pelvis_ctrl',upper)
        for side in 'LR':
            if role!='banjo':
                leg='upper_leg.'+side;foot='foot.'+side
                ankle=rig.rest[foot].copy()
                ankle.z=.111
                ankle.y=(-.31 if side=='R' else -.23) if piano else .035*(1 if side=='R' else -1)
                ankle.x+=.018*(1 if side=='R' else -1)
                rig.chain((leg,'shin.'+side,foot),'pelvis_ctrl',ankle,FRONT)
                rig.pose(foot,'shin.'+side,IDENTITY)
            i,j,u,lift=state(*sides[side],f,role,side)
            a,b=shapes[side][i],shapes[side][j]
            wrist=a[0].lerp(b[0],u)+a[4]*(lift*(.033 if piano else .018))
            palm=a[1].slerp(b[1],u)@Quaternion(RIGHT,.045*lift+.020*math.sin(phase))
            hand='hand.'+side
            def target(form,k):
                if k in form[2]:return form[2][k]
                name='finger_'+DIGITS[k]+'_pad.'+side
                bone=arm.data.bones[name]
                endpoint=rig.rest[name]+rig.rotation[name]@V((0,bone.length,0))
                return form[0]+form[1]@((endpoint-rig.rest[hand])*.85)+form[4]*(.024 if piano else .016)
            if role=='guitar' and side=='R':
                age=f-sides[side][1][i]
                if 0<=age<=3:
                    # Rake across all six wires in three frames, reversing on the upstroke.
                    travel=(1 if i%2==0 else -1)*.065*age/3
                    u=0;lift=0
                    wrist=a[0]+cross*travel
            goals=[target(a,k).lerp(target(b,k),u)+a[4]*(lift*(.050 if piano else .028)) for k in range(4)]
            if role=='guitar' and side=='R':
                age=f-sides[side][1][i]
                if 0<=age<=3:
                    goals=[g+cross*travel for g in goals]
                elif age>3 and i!=j:
                    # Recover from the far edge before the next windup.
                    release=max(0,1-(age-3)/4)
                    sweep=cross*((1 if i%2==0 else -1)*.065*release)
                    wrist+=sweep
                    goals=[g+sweep for g in goals]
            # Keep each sounding pad inside its two phalanges' reach, including
            # the outside notes of an octave. The wrist settles into the overlap.
            active=[k for k in range(4) if (k in a[2] and u<.99) or (k in b[2] and u>.01)]
            shoulder=rig.origins['torso_ctrl']+upper@(rig.rest['upper_arm.'+side]-rig.rest['torso_ctrl'])
            reach=(rig.rest['forearm.'+side]-rig.rest['upper_arm.'+side]).length+(rig.rest[hand]-rig.rest['forearm.'+side]).length
            bounds=[(shoulder,reach-.001)]
            for k in active:
                knuckle=rig.rest['finger_'+DIGITS[k]+'.'+side]
                pad='finger_'+DIGITS[k]+'_pad.'+side
                reach=(rig.rest[pad]-knuckle).length+arm.data.bones[pad].length
                bounds.append((goals[k]-palm@(knuckle-rig.rest[hand]),reach-.002))
            for _ in range(8):
                for center,radius in bounds:
                    delta=wrist-center
                    if delta.length>radius:wrist=center+delta.normalized()*radius
            rig.chain(('upper_arm.'+side,'forearm.'+side,hand),'torso_ctrl',wrist,a[3])
            rig.pose(hand,'forearm.'+side,palm)
            for k in range(4):
                goal=goals[k]
                got=rig.digit(side,k,hand,goal,a[4])
                if f==sides[side][1][i] and k in a[2]:
                    rig.max_error=max(rig.max_error,(got-goal).length)
    rig.finish()
    print('PERFORMANCE',role,'maximum note-on pad error',round(rig.max_error,5),flush=True)

def fit_bench(arm,scene):
    scene.frame_set(0)
    seat=scene.objects['Padded bench']
    seat.location.y=.063;seat.dimensions.y=.29
    bpy.context.view_layer.update()
    low=2.
    for obj in scene.objects:
        if obj.type!='MESH' or obj.find_armature()!=arm:continue
        evaluated=obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
        matrix=evaluated.matrix_world
        for v in evaluated.data.vertices:
            p=matrix@v.co
            if abs(p.x)<.34 and abs(p.y-seat.location.y)<.145 and p.z>.26:
                low=min(low,p.z)
    seat.location.z=low-.051
    for leg in scene.objects:
        if leg.name.startswith('Bench leg'):
            if leg.location.y<0:
                leg.location.y=-.047
            height=seat.location.z-.05-.02
            leg.dimensions.z=height
            leg.location.z=.02+height/2
    print('Fitted bench top to pelvis at',round(low-.001,4),flush=True)
