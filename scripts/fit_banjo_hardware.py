"""Build the beater carriage, crank levers and articulated heel cables."""
import math
import bpy
from mathutils import Matrix, Vector

def fit_hardware(scene,actor,arm):
    # Work in the dancer's frame, including when fitting an already animated pose.
    objects=scene.objects
    def empty(name,parent,loc):
        obj=bpy.data.objects.new(name,None)
        scene.collection.objects.link(obj)
        obj.parent=parent
        obj.location=loc
        obj.empty_display_size=.045
        return obj

    iron=bpy.data.materials['Gunmetal frame']
    nickel=bpy.data.materials['Bright nickel hardware']
    brass=bpy.data.materials['Brushed cymbal brass']
    def part(name,loc,mat):
        o=bpy.context.object;o.name=name;o.parent=actor;o.location=loc
        o.data.materials.append(mat)
        return o
    def bar(name,start,end,r,mat,sides=24):
        a,b=Vector(start),Vector(end)
        bpy.ops.mesh.primitive_cylinder_add(vertices=sides,radius=r,depth=(b-a).length)
        o=part(name,(a+b)*.5,mat)
        o.rotation_euler=(b-a).to_track_quat('Z','Y').to_euler()
        return o
    def plate(name,loc,size,mat):
        bpy.ops.mesh.primitive_cube_add(size=1)
        o=part(name,loc,mat)
        # This block is sized in the harness coordinate system.
        o.scale=size
        mod=o.modifiers.new('Machined edges','BEVEL');mod.width=.055;mod.segments=3
        o.modifiers.new('Face normals','WEIGHTED_NORMAL')
        return o
    # Foot-driven beater carriage: rails start at the existing pack crossbar,
    # pass below the shell, then carry both bearings on an outboard shelf.
    for x in (.17,.32):
        bar('Harness carriage stay',(x*.75,.275,1.04),(x,.56,1.13),.026,iron)
    plate('Beater carriage deck',(.253,.49,1.135),(.32,.33,.057),iron)
    plate('Nickel carriage lip',(.258,.49,1.163),(.318,.331,.014),nickel)
    for y in (.437,.583):
        plate('Pedestal bearing support',(.35,y,1.242),(.088,.045,.168),iron)
        bar('Bronze bearing',(.35,y-.029,1.34),(.35,y+.029,1.34),.050,brass)
        for x in (.319,.381):
            bar('Footplate bolt',(x,y,1.170),(x,y,1.183),.013,nickel,6)
    bar('Beater through axle',(.35,.384,1.34),(.35,.637,1.34),.025,nickel)
    bar('Axle end nut',(.35,.634,1.34),(.35,.648,1.34),.034,iron,6)
    # A collet on the moving axle traps the mallet shaft; it turns with it.
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20,ring_count=12,radius=.042)
    collet=bpy.context.object;collet.name='Mallet shaft collet'
    collet.parent=objects['Bass drum beater axle'];collet.location=(0,0,.018)
    collet.data.materials.append(brass)


    # The first run follows the heel behind the calf. Both return runs end on
    # crank pins rigidly fastened to the moving axle, below the drum shell.
    axle=objects['Bass drum beater axle']
    for side,sign in [('L',-1),('R',1)]:
        old=objects.get('Boot pull cable' if side=='L' else 'Boot pull cable.001')
        if old:bpy.data.objects.remove(old,do_unlink=True)
        shoe=empty('Boot hinge '+side,None,(0,0,0))
        follow=shoe.constraints.new('COPY_TRANSFORMS')
        follow.target=arm;follow.subtarget='foot.'+side
        heel=empty('Heel cable eye '+side,shoe,(0,-.107,-.11))
        guide=empty('Rear cable fairlead '+side,actor,(sign*.31,.40,.77))
        bar('Fairlead brace '+side,(sign*.19,.28,1.01),guide.location,.016,iron)
        pin=empty('Moving cable pin '+side,axle,(-.115 if side=='L' else .102,sign*.045,-.095))
        crank=bar('Beater pull lever '+side,(0,pin.location.y,0),pin.location,.016,brass)
        crank.parent=axle
        for point,radius in [(heel,.017),(guide,.026),(pin,.022)]:
            bpy.ops.mesh.primitive_uv_sphere_add(segments=12,ring_count=8,radius=radius)
            eye=bpy.context.object;eye.name=point.name+' terminal';eye.parent=point
            eye.location=(0,0,0);eye.data.materials.append(brass)
        for name,start,end in [('Boot pull cable '+side,heel,guide),('Crank cable '+side,guide,pin)]:
            bpy.ops.mesh.primitive_cylinder_add(vertices=10,radius=.0065,depth=1)
            cable=bpy.context.object;cable.name=name;cable.parent=actor
            cable.data.transform(Matrix.Translation((0,.5,0))@Matrix.Rotation(-math.pi/2,4,'X'))
            cable.data.materials.append(iron)
            loc=cable.constraints.new('COPY_LOCATION');loc.target=start
            track=cable.constraints.new('STRETCH_TO');track.target=end
            track.rest_length=1.;track.volume='NO_VOLUME'
