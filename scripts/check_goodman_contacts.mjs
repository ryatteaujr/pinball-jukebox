import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';

registerHooks({resolve(name,context,next){
  if(name==='three')return {url:new URL('../vendor/three.module.js',import.meta.url).href,shortCircuit:true};
  if(name==='three/addons/utils/SkeletonUtils.js')return {url:new URL('../vendor/jsm/utils/SkeletonUtils.js',import.meta.url).href,shortCircuit:true};
  return next(name,context);
}});
const {GLTFLoader}=await import('../vendor/jsm/loaders/GLTFLoader.js');
const {loadBroomEnsemble}=await import('../broom-ensemble.js');
const asset=name=>readFileSync(new URL('../assets/'+name,import.meta.url));
const timing=asset('goodman-sync.json');
const danceMotion=asset('swing-dancer-motion.json');
const danceMotionData=JSON.parse(danceMotion);
const {knots,smashes}=JSON.parse(timing);
globalThis.fetch=async url=>new Response(String(url).includes('swing-dancer-motion.json')?danceMotion:timing);
globalThis.document={createElement:()=>({getContext:()=>({
  createRadialGradient:()=>({addColorStop(){}}),fillRect(){}
})})};
const bytes=asset('entertainer-brooms.glb');
const cast=await loadBroomEnsemble(()=>new GLTFLoader().parseAsync(
  bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),''));
const solo=cast.group.getObjectByName('Swing dancer robot');
assert(solo,'Featured swing robot must load with the broom ensemble');
for(const name of ['Golden Bob porcelain face','Golden Bob swinging skirt',
  'Golden Bob bob silhouette','Golden Bob red bodice','Golden Bob ivory collar']){
  assert(solo.getObjectByName(name),`Missing turnaround-inspired detail: ${name}`);
}
assert.equal(solo.getObjectByName('Golden Bob red bodice').geometry.type,'BufferGeometry',
  'The fitted bodice must use an asymmetric shaped shell');
for(let i=0;i<8;i++)assert(solo.getObjectByName('Golden Bob skirt hinge '+i),
  'Missing independent skirt petal '+i);
for(const side of ['L','R']){
  assert(solo.getObjectByName('Golden Bob Mary Jane shoe '+side),'Missing Mary Jane shoe '+side);
  for(let finger=0;finger<5;finger++){
    assert(solo.getObjectByName('Golden Bob finger root '+side+finger),
      `Missing articulated finger ${side}${finger}`);
  }
}
cast.at(danceMotionData.interval[0]+8.75);
assert(solo.getObjectByName('Golden Bob skirt hinge 1').rotation.x<-.8,
  'The skirt must lift over the high kick');
cast.at(danceMotionData.interval[0]+16.45);
for(const i of [2,6])assert(solo.getObjectByName('Golden Bob skirt hinge '+i).rotation.x<-.75,
  `The side petals must lift during the split jump: ${i} ${solo.getObjectByName('Golden Bob skirt hinge '+i).rotation.x}`);
assert(solo.scale.x<.85,'Featured robot must be petite beside the broom dancers');
const {beamDuration,padCloseTime}=await import('../swing-transporter.js');
const {Vector3}=await import('three');
const left=cast.group.getObjectByName('Left transporter pad');
const right=cast.group.getObjectByName('Right transporter pad');
const stage=cast.group.getObjectByName('Broom ensemble stage');
const bodice=solo.getObjectByName('Golden Bob red bodice');
const solidBodice=bodice.material;
const begin=danceMotionData.entry[0]-beamDuration,depart=danceMotionData.exit[1];
for(const [pad,other,beamStart] of [[left,right,begin],[right,left,depart]]){
  let previous=0,intermediate=false;
  for(let step=0;step<=15;step++){
    cast.at(beamStart-1.2+step*.08);
    assert(!other.visible && pad.scale.x>=previous && pad.scale.x<=1);
    assert.equal(pad.scale.x,pad.scale.z);
    assert.equal(pad.visible,pad.scale.x>0);
    if(pad.scale.x>0 && pad.scale.x<1)intermediate=true;
    previous=pad.scale.x;
  }
  assert(intermediate && Math.abs(previous-1)<1e-8,'Pad must grow before the beam');
  const edge=pad.children[0],vertices=edge.geometry.attributes.position;
  for(const t of [.28,.62,.88]){
    cast.at(beamStart+t*beamDuration);
    assert(pad.visible && !other.visible && pad.scale.x===1);
    assert(solo.visible && solo.position.x===pad.position.x && solo.position.z===pad.position.z);
    assert.notEqual(bodice.material,solidBodice);
    for(let i=0;i<vertices.count;i++){
      const p=stage.worldToLocal(edge.localToWorld(new Vector3().fromBufferAttribute(vertices,i)));
      assert(Math.hypot(p.x,p.z)<2.10,'Full circle must fit inside the enamel deck');
    }
    for(const side of ['L','R']){
      let contact=Infinity;
      solo.traverseVisible(mesh=>{
        if(!mesh.isMesh || !mesh.name.endsWith(' '+side) ||
            !/shoe|block heel|instep strap|strap button/.test(mesh.name))return;
        const points=mesh.geometry.attributes.position;
        for(let i=0;i<points.count;i++){
          const p=pad.worldToLocal(mesh.localToWorld(new Vector3().fromBufferAttribute(points,i)));
          assert(Math.hypot(p.x,p.z)<=edge.geometry.parameters.radius,'Both shoes must fit over the pad');
          contact=Math.min(contact,p.y);
        }
      });
      assert(Math.abs(contact)<.001,'Each shoe must rest on the transporter');
    }
  }
  previous=1;
  for(const progress of [.05,.25,.5,.75,.95,1.01]){
    cast.at(beamStart+beamDuration+progress*padCloseTime);
    assert(!other.visible && pad.scale.x<previous && pad.scale.x>=0);
    assert.equal(pad.visible,pad.scale.x>0);
    assert.equal(solo.visible,pad===left);
    assert.equal(bodice.material,solidBodice);
    previous=pad.scale.x;
  }
  assert.equal(previous,0);
}
const glints=cast.group.getObjectByName('Transporter optical glints');
for(const [start,pad] of [[depart,right],[begin,left],[depart,right]]){
  cast.at(start+.8);
  assert(pad.visible && glints.visible);
  assert(Math.sign(glints.geometry.attributes.position.getX(0))===Math.sign(pad.position.x),
    'Seeking between beams must reposition the glints');
}
cast.at(begin-2);
assert(!solo.visible && !left.visible && !right.visible && !glints.visible);
let minimumDancerSpacing=Infinity;
for(let time=danceMotionData.interval[0];time<=danceMotionData.interval[1];time+=.5){
  cast.at(time);
  assert(solo.visible,'Swing robot missing during her feature at '+time);
  const neighbors=Array.from({length:5},(_,i)=>cast.group.getObjectByName('Broom_player_'+(i+1)));
  for(const robot of neighbors){
    const spacing=Math.hypot(robot.position.x-solo.position.x,robot.position.z-solo.position.z);
    minimumDancerSpacing=Math.min(minimumDancerSpacing,spacing);
    assert(spacing>.60,`Swing robot overlaps ${robot.name} at ${time}: ${spacing.toFixed(3)} units; solo (${solo.position.x.toFixed(2)}, ${solo.position.z.toFixed(2)}) vs broom (${robot.position.x.toFixed(2)}, ${robot.position.z.toFixed(2)})`);
  }
}
console.log('Minimum featured dancer spacing:',minimumDancerSpacing.toFixed(3),'scene units');
cast.at(depart+beamDuration+padCloseTime+.1);assert(!solo.visible,'Swing robot must leave before the final broom hit');
cast.at(danceMotionData.interval[0]+.5);
const stockFace=[];
solo.traverse(node=>{if(node.isSkinnedMesh && node.material?.name==='Jukebox Face')stockFace.push(node);});
assert.equal(stockFace.length,1,'Source robot rig should remain available for the dance');
assert(!stockFace[0].visible,'Stock face panel should be replaced by the porcelain face');
assert(Math.abs(solo.rotation.y)<.4,'Dancer should start the solo facing the viewer');
const brushes=Array.from({length:5},(_,i)=>{
  const robot=cast.group.getObjectByName('Broom_player_'+(i+1));
  return robot.children.find(node=>node.name.startsWith('Brush_carrier'));
});
for(const reference of [4.66,5.69,6.21,7.74,10.57,...smashes]){
  assert(knots.some(([t,mask])=>Math.abs(reference-t)<.006 && mask===31),
    'Expected a unison hit near '+reference);
}
let contacts=0;
const finalPose=smashes[1]+.095;
for(const [time,mask] of knots){
  if(time>finalPose)break;
  if(!mask)continue;
  const players=brushes.filter((_,i)=>mask&(1<<i));
  cast.at(time-.016);
  assert(players.every(brush=>brush.position.y>.015),'Brush already grounded before '+time);
  for(const offset of [0,.094]){
    cast.at(time+offset);
    assert(players.every(brush=>Math.abs(brush.position.y)<.001),'Lost floor contact at '+(time+offset));
  }
  contacts+=players.length;
}
function heights(time){
  cast.at(time);
  return brushes.map(brush=>brush.position.y);
}
const opening=heights(6.18);
heights(459);
assert.deepEqual(heights(6.18),opening,'Seeking must reproduce the same pose');
assert(Math.abs(heights(.4)[0]-heights(1.2)[0])>.04,'Opening preparation is stationary');
for(const smash of smashes.slice(0,1)){
  const samples=Array.from({length:18},(_,i)=>Math.max(...heights(smash+.11+i/30)));
  assert(Math.max(...samples)>.1,'No rebound after '+smash);
}
const held=heights(128);
assert.deepEqual(heights(125.71),held,'Final broom tableau must hold through the song ending');
console.log('Verified '+contacts+' individual brush landings and the held final slam.');

// The entire handle has constant distance from a vertical plane parallel to
// its axis. If every skinned chest, neck and head vertex is behind that plane
// by more than the shaft radius, the triangles between them also clear it.
let supportFoot;
solo.traverse(node=>{if(node.isBone&&node.name.startsWith('footR'))supportFoot=node;});
assert(supportFoot,'Swing dancer needs a rigged supporting foot');
cast.at(danceMotionData.interval[0]+7.55);cast.group.updateMatrixWorld(true);
const plantedA=supportFoot.getWorldPosition(new Vector3());
cast.at(danceMotionData.interval[0]+7.60);cast.group.updateMatrixWorld(true);
const plantedB=supportFoot.getWorldPosition(new Vector3());
const footDrift=plantedA.distanceTo(plantedB);
assert(footDrift<.10,'Swing dancer supporting foot drifts '+footDrift.toFixed(3)+' scene units');
const danceFeet=[];
solo.traverse(node=>{if(node.isBone && /^foot[LR]/.test(node.name))danceFeet.push(node);});
assert.equal(danceFeet.length,2,'Both dancer feet must be rigged');
const danceArms=[];
solo.traverse(node=>{if(node.isBone && /^(upper_arm|forearm)[LR]/.test(node.name))danceArms.push(node);});
assert.equal(danceArms.length,4,'Both dancer arms must remain independently rigged');
const snapshot=time=>{
  cast.at(time);cast.group.updateMatrixWorld(true);
  return {feet:danceFeet.map(foot=>foot.getWorldPosition(new Vector3())),
    arms:danceArms.map(arm=>arm.quaternion.clone()),yaw:solo.rotation.y};
};
let largestBoundaryStep=0;
let largestBoundaryAt=0;
for(const offset of [0,.5,2,3.07,6,8.7,11.72,12.5,14.3,16.25,danceMotionData.phraseSeconds]){
  const before=snapshot(danceMotionData.interval[0]+offset-.002);
  const after=snapshot(danceMotionData.interval[0]+offset+.002);
  for(let i=0;i<danceFeet.length;i++){
    const step=before.feet[i].distanceTo(after.feet[i]);
    if(step>largestBoundaryStep){largestBoundaryStep=step;largestBoundaryAt=offset;}
    assert(step<.15,`Dancer foot ${danceFeet[i].name} pops ${step.toFixed(3)} units at phrase time ${offset}`);
  }
  const yawStep=Math.abs(Math.atan2(Math.sin(after.yaw-before.yaw),Math.cos(after.yaw-before.yaw)));
  assert(yawStep<.20,`Dancer snaps ${yawStep.toFixed(3)} radians at phrase time ${offset}`);
  if(offset===0 || offset===danceMotionData.phraseSeconds){
    for(let i=0;i<danceArms.length;i++){
      const step=before.arms[i].angleTo(after.arms[i]);
      assert(step<.1,`Dancer arm ${danceArms[i].name} snaps ${step.toFixed(3)} radians at phrase boundary ${offset}`);
    }
  }
}
console.log('Largest sampled dancer foot step at contact and loop boundaries:',largestBoundaryStep.toFixed(3),'scene units at',largestBoundaryAt,'s');
cast.at(danceMotionData.interval[0]+16.45);
let soloRig;
solo.traverse(node=>{if(node.name.startsWith('Robot_Performer_Rig'))soloRig=node;});
assert(soloRig.position.y>.15,'The reference split leap must leave the stage floor: '+soloRig.position.y);
const bodies=brushes.map(brush=>{
  const robot=brush.parent, meshes=[];
  const part=prefix=>robot.getObjectByProperty('name',prefix) ||
    robot.getObjectsByProperty('isObject3D',true).find(node=>node.name.startsWith(prefix));
  robot.traverse(mesh=>{
    if(!mesh.isSkinnedMesh)return;
    const indices=[],attributes=mesh.geometry.attributes;
    for(let i=0;i<attributes.position.count;i++){
      const joint=mesh.skeleton.bones[attributes.skinIndex.getX(i)];
      if(/^(torso_ctrl|neck|head|pelvis_ctrl)/.test(joint.name))indices.push(i);
    }
    if(indices.length)meshes.push({mesh,indices});
  });
  return {meshes,base:part('Handle_pivot'),tip:part('Dark_handle_cap'),
    centers:['torso_ctrl','neck','head'].map(part),wrists:['handL','handR'].map(part)};
});
const base=new Vector3(),point=base.clone(),normal=base.clone();
const signedGap=p=>point.subVectors(base,p).dot(normal);
let axisClearance=Infinity,skinClearance=Infinity,wristClearance=Infinity;
const sweep=Array.from({length:65},(_,i)=>smashes[0]-.45+i*.007);
for(const time of [0,1,4.6613,6.2113,191.27,...sweep]){
  cast.at(time);
  cast.group.updateMatrixWorld(true);
  for(const body of bodies){
    body.base.getWorldPosition(base);
    body.tip.getWorldPosition(point).sub(base);
    normal.set(-point.z,0,point.x).normalize();
    if(signedGap(body.centers[1].getWorldPosition(point))<0)normal.negate();
    for(const joint of body.centers){
      axisClearance=Math.min(axisClearance,signedGap(joint.getWorldPosition(point)));
    }
    let nearest=Infinity;
    for(const {mesh,indices} of body.meshes){
      for(const i of indices){
        mesh.localToWorld(mesh.getVertexPosition(i,point));
        nearest=Math.min(nearest,signedGap(point));
      }
    }
    skinClearance=Math.min(skinClearance,nearest-.024);
    for(const wrist of body.wrists){
      wristClearance=Math.min(wristClearance,nearest-signedGap(wrist.getWorldPosition(point)));
    }
  }
}
assert(axisClearance>=.264,'Shaft crossed the body centerline clearance');
assert(skinClearance>.025,'Shaft surface too close to the shell');
assert(wristClearance>.025,'Wrist entered the body envelope');
console.log('Minimum sampled clearance in scene units:',{
  shaftToBodyCenter:axisClearance,shaftSurfaceToShell:skinClearance,wristToShell:wristClearance
});
