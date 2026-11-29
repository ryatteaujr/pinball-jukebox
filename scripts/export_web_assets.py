"""Export local editable Blender models as independent browser GLBs."""
from pathlib import Path
import bpy

root = Path(__file__).resolve().parents[1]
source = root.parent / "Wintergatan-Robot-Performer" / "Robot-Marble-Machine-Demo-Optimus-v05.blend"
out = root / "assets"
out.mkdir(exist_ok=True)

bpy.ops.wm.open_mainfile(filepath=str(source))
scene = bpy.context.scene
scene.frame_set(75)
bpy.context.view_layer.update()

# glTF does not carry Blender curve bevels. Convert only the demo's six
# removable grip-pad curves in memory; the source .blend remains untouched.
for pad in tuple(bpy.data.collections["13_Demo_Robot_Grip_Pads"].all_objects):
    pad.hide_viewport = False
    pad.hide_render = False
    bpy.ops.object.select_all(action="DESELECT")
    pad.select_set(True)
    bpy.context.view_layer.objects.active = pad
    bpy.ops.object.convert(target="MESH")
    converted = bpy.context.object
    converted.animation_data_clear()
    converted.hide_viewport = False
    converted.hide_render = False


def export(label, objects, filename):
    bpy.ops.object.select_all(action="DESELECT")
    selected = set(objects)
    for obj in selected:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = next((o for o in selected if o.type == "ARMATURE"),
                                                 next(iter(selected)))
    target = out / filename
    bpy.ops.export_scene.gltf(filepath=str(target), export_format="GLB",
                              use_selection=True, export_animations=True,
                              export_animation_mode="SCENE", export_force_sampling=True,
                              export_cameras=False, export_lights=False,
                              export_yup=True)
    assert target.exists() and target.stat().st_size > 100_000
    print("EXPORTED", label, len(selected), target, target.stat().st_size, flush=True)


robot = tuple(bpy.data.collections["Robot_Performer_Asset"].all_objects)
machine = []
for index in range(1, 9):
    prefix = f"{index:02d}_"
    coll = next(c for c in bpy.data.collections if c.name.startswith(prefix))
    machine.extend(o for o in coll.all_objects if o.type in {"MESH", "EMPTY", "CURVE"})
machine.extend(o for o in bpy.data.collections["10_Demo_Animated_Controls"].all_objects
               if o.type in {"MESH", "EMPTY", "CURVE"})
machine.extend(o for o in bpy.data.collections["13_Demo_Robot_Grip_Pads"].all_objects
               if o.type in {"MESH", "EMPTY", "CURVE"})
export("machine", machine, "marble-machine-v07.glb")
export("robot", robot, "optimus-performer-v03.glb")
