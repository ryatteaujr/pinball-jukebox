import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
registerHooks({resolve(name,ctx,next){
  if(name==='three' || name.startsWith('three/addons/')){
    const path=name==='three'?'vendor/three.module.js':name.replace('three/addons/','vendor/jsm/');
    return {url:new URL('../'+path,import.meta.url).href,shortCircuit:true};
  }
  return next(name,ctx);
}});
const T=await import('three');
const {GLTFLoader}=await import('../vendor/jsm/loaders/GLTFLoader.js');
const {createPerformanceMotion}=await import('../motion.js');
const {closePerformanceLoop,returnStroke,popcornCameraDistance}=await import('../popcorn-stage.js');
const {SONGS}=await import('../audio.js');
const duration=SONGS.find(song=>song.id==='popcorn').fallbackDuration;
const data=file=>readFileSync(new URL('../assets/'+file,import.meta.url));
const cues=JSON.parse(data('motion-cues.json'));
const vec=()=>new T.Vector3();
const gls=await Promise.all(['marble-machine-v07','optimus-performer-v03'].map(name=>
  new GLTFLoader().parseAsync(Uint8Array.from(data(name+'.glb')).buffer,'')));
const [machine,robot]=gls.map(g=>g.scene);
const platter=new T.Group(),stage=new T.Group(),lever=new T.Group(),tip=new T.Group(),shaft=new T.Group();
const bounds=new T.Box3().setFromObject(machine).expandByObject(robot);
const center=bounds.getCenter(vec()),scale=3.45/bounds.getSize(vec()).y;
stage.add(machine,robot);platter.add(stage,lever);lever.add(tip,shaft);
stage.scale.set(-scale,scale,scale);
stage.position.set(center.x*scale,-bounds.min.y*scale+.03,-center.z*scale);
lever.position.set(-.92,1.66,.67);
const mixers=gls.map(g=>{
  const mixer=new T.AnimationMixer(g.scene);
  for(const clip of g.animations)mixer.clipAction(closePerformanceLoop(clip)).play();
  mixer.setTime(.875);
  return {mixer,duration:g.animations[0].duration};
});
const rig=createPerformanceMotion(T,machine,robot,cues,lever,tip,shaft,platter);
platter.scale.setScalar(.9);platter.position.y=.117;
function pose(time){
  rig.restorePose();
  for(const {mixer,duration} of mixers){
    const length=duration+returnStroke;
    let t=(.875+time*length/(8*cues.beats.popcorn[0]))%length;
    if(t>duration)t=duration+returnStroke*T.MathUtils.smoothstep(t,duration,length);
    mixer.setTime(t);
  }
  rig.update({time,dt:0,active:true,songId:'popcorn'});
  machine.updateWorldMatrix(true,true);robot.updateWorldMatrix(true,true);
}
// Bound each rigid metal shell in its own bone coordinates, then project
// directly into machine coordinates (the jukebox stage is reflected).
const shells=new Map();
const grippingVertices=[];
robot.traverse(mesh=>{
  if(!mesh.isSkinnedMesh)return;
  const {skinIndex,skinWeight,position}=mesh.geometry.attributes;
  for(let i=0;i<position.count;i++){
    const index=skinIndex.getX(i),bone=mesh.skeleton.bones[index];
    if(/^(handR|finger_.*R)$/.test(bone.name))grippingVertices.push({mesh,i});
    if(skinWeight.getX(i)<.999 || !/^(upper_arm|forearm|hand|finger_|upper_leg|pelvis|foot)/.test(bone.name))continue;
    if(!shells.has(bone))shells.set(bone,new T.Box3());
    shells.get(bone).expandByPoint(vec().fromBufferAttribute(position,i).applyMatrix4(mesh.bindMatrix).applyMatrix4(mesh.skeleton.boneInverses[index]));
  }
});
const obstacles=['Right_side_flywheel__dished_face','Right_side_flywheel__metal_rim','Front_instrument_deck',
  'Blue_xylophone_bar_13','Front_bar_13__near_wooden_mount','Upper_diagonal_frame_x+065','Tall_frame_post_x+065_y-033',
  'Upper_actuator_arm_13','Lower_mechanism_cabinet','Lower_belt_pulley__mounting_cheek','Right_lower_belt_pulley',
  'Crank pedestal upright','Crank pedestal bearing','Demo__crank_handle','Demo__crank_axle_extension','Demo__crank_radial_arm'].map(name=>{
    const mesh=machine.getObjectByName(name);assert(mesh,name);mesh.geometry.computeBoundingBox();return mesh;
  });
const min={},when={};
function record(k,d,t){if(!(k in min)||d<min[k]){min[k]=d;when[k]=t;}}
function gap(a,b){return Math.max(...['x','y','z'].map(k=>Math.max(a.min[k]-b.max[k],b.min[k]-a.max[k])))}
let maxCrankGap=0;
let maxLeverGap=0,holds=0,maxBootRadius=0;
const crankHandle=machine.getObjectByName('Demo__crank_handle');
const gripRadius=crankHandle.geometry.boundingBox.max.x;
const fps=60;
const camera=new T.PerspectiveCamera(35,1.85,.1,100);
const distance=popcornCameraDistance(camera,.15,1.46,6.85);
camera.position.set(Math.sin(-.8)*Math.cos(.15)*distance,1.46+Math.sin(.15)*distance,Math.cos(-.8)*Math.cos(.15)*distance);
const ray=new T.Raycaster();
let visible=0,sightlines=0;
const blockers=[];
machine.traverseVisible(o=>{if(o.isMesh)blockers.push(o);});
function unobstructed(point){
  ray.set(camera.position,point.clone().sub(camera.position).normalize());
  ray.far=camera.position.distanceTo(point)-.01;
  return ray.intersectObjects(blockers,false).length===0;
}
const hip=robot.getObjectByName('pelvis_ctrl');
const aperture=new T.Box3();

for(let frame=0;frame<=Math.ceil(duration*fps);frame++){
  const time=frame/fps;pose(time);
  const inverse=machine.matrixWorld.clone().invert();
  const inMachine=o=>new T.Matrix4().multiplyMatrices(inverse,o.matrixWorld);
  const boxes=obstacles.map(m=>m.geometry.boundingBox.clone().applyMatrix4(inMachine(m)));
  for(const [bone,local] of shells){
    const box=local.clone().applyMatrix4(inMachine(bone));
    if(/^foot/.test(bone.name)){
      const shoe=local.clone().applyMatrix4(platter.matrixWorld.clone().invert().multiply(bone.matrixWorld));
      maxBootRadius=Math.max(maxBootRadius,Math.hypot(Math.max(-shoe.min.x,shoe.max.x),Math.max(-shoe.min.z,shoe.max.z)));
    }
    const left=bone.name.endsWith('L')&&/^(upper_arm|forearm|hand|finger_)/.test(bone.name);
    if(/^(upper_arm|forearm|hand)[LR]$/.test(bone.name))record('arm bones outside x=.96',inMachine(bone).elements[12]-.96,time);
    if(left)record('frame',box.min.x-.775,time);
    obstacles.forEach((m,i)=>{
      let key;
      if(left && !m.name.startsWith('Demo')) key=m.name.startsWith('Right_side')?'left arm / wheel':'left arm / deck and hardware';
      if(bone.name==='upper_legL'&&m.name==='Right_lower_belt_pulley')key='thigh / pulley';
      if(/^(pelvis|upper_leg)/.test(bone.name)&&m.name.startsWith('Demo'))key='hips and thighs / crank';
      if(left && m.name.startsWith('Demo'))key='clutch arm / crank';
      if(bone.name==='forearmR'&&m.name.startsWith('Demo'))key='right forearm / crank';
      if(key){
        // A rotating arm sweeps a large machine-aligned box. Also test
        // the separating axes of each part in its own local frame.
        const partToBone=bone.matrixWorld.clone().invert().multiply(m.matrixWorld);
        const boneToPart=partToBone.clone().invert();
        const boneScale=Math.min(...vec().setFromMatrixScale(inMachine(bone)).toArray());
        const clearance=Math.max(gap(box,boxes[i]),
          gap(local,m.geometry.boundingBox.clone().applyMatrix4(partToBone))*boneScale,
          gap(m.geometry.boundingBox,local.clone().applyMatrix4(boneToPart))*Math.min(...vec().setFromMatrixScale(inMachine(m)).toArray()));
        record(key,clearance,time);

      }
    });
  }
  const gripCenter=crankHandle.getWorldPosition(vec());
  aperture.expandByPoint(machine.worldToLocal(gripCenter.clone()));
  assert(Math.abs(rig.platter.rotation.y)<=.600001);
  if(frame%6===0){
    sightlines++;
    const face=rig.poseBones.head.getWorldPosition(vec());
    const chest=rig.poseBones.torso.localToWorld(new T.Vector3(-.145,.413,-.004));
    const body=hip.getWorldPosition(vec());
    const wheelCenter=machine.localToWorld(new T.Vector3(.195,2.05,-.15));
    if(body.distanceTo(camera.position)<wheelCenter.distanceTo(camera.position) && unobstructed(face) && unobstructed(chest))visible++;
  }
  // Check the metal fingers themselves against the cylindrical surface.
  if(frame%121===0){
    const center=machine.worldToLocal(gripCenter.clone());
    const point=vec();
    let radius=Infinity;
    for(const {mesh,i} of grippingVertices){
      machine.worldToLocal(mesh.localToWorld(mesh.getVertexPosition(i,point))).sub(center);
      if(Math.abs(point.x)<.10)radius=Math.min(radius,Math.hypot(point.y,point.z));
    }
    assert(Math.abs(radius-gripRadius)<.004,'finger surface at '+time+' s: '+radius);
  }
  const palm=rig.poseBones.handR.localToWorld(new T.Vector3(-.0951,.1256,.0077));
  maxCrankGap=Math.max(maxCrankGap,palm.distanceTo(gripCenter));
  if(rig.technoState.reach===1){holds++;maxLeverGap=Math.max(maxLeverGap,rig.technoState.handToGrip);}
}
const [beat,origin]=cues.beats.popcorn;
const turns=()=>[crankHandle.parent.rotation.x,...rig.rotors.filter(r=>r.name.includes('flywheel')||r.name.startsWith('pattern drum')).map(r=>r.pivot.rotation[r.axis])];
pose(origin);const start=turns();
for(let i=0;i<5;i++){
  pose(origin+i*2*beat);
  assert(machine.worldToLocal(crankHandle.getWorldPosition(vec())).distanceTo(new T.Vector3(1.65,1.19,.38))<.00001);
}
const revolution=turns().map((angle,i)=>(angle-start[i])/(2*Math.PI));
for(const [i,n] of [4,3,1,1].entries())assert(Math.abs(revolution[i]-n)<1e-5);
const travel=aperture.getSize(vec()).toArray();
assert(Math.min(travel[1],travel[2])>.379);
assert(visible/sightlines>=.8,'front-view visibility '+visible+'/'+sightlines);
console.log({min,when,maxLeverGap,maxCrankGap,holds,maxBootRadius,travel,revolution,visible,sightlines});
for(const [k,d] of Object.entries(min))assert(d>.01,k+' clearance '+d);
assert(maxCrankGap<.001,'hand follows crank grip');
assert(holds===Math.ceil(duration*fps)+1 && maxLeverGap<.001,'red lever contact');
assert(maxBootRadius<2.10,'boot over deck edge');
