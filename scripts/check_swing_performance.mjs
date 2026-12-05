import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';

registerHooks({resolve(name,context,next){
  if(name==='three')return {url:new URL('../vendor/three.module.js',import.meta.url).href,shortCircuit:true};
  if(name==='three/addons/utils/SkeletonUtils.js')return {url:new URL('../vendor/jsm/utils/SkeletonUtils.js',import.meta.url).href,shortCircuit:true};
  return next(name,context);
}});
const {GLTFLoader}=await import('../vendor/jsm/loaders/GLTFLoader.js');
const {Quaternion,Vector3}=await import('three');
const asset=name=>readFileSync(new URL('../assets/'+name,import.meta.url));
const motion=JSON.parse(asset('swing-dancer-motion.json'));
const timing=asset('goodman-sync.json');
globalThis.fetch=async url=>new Response(String(url).includes('swing-dancer-motion.json')?
  JSON.stringify(motion):timing);
globalThis.document={createElement:()=>({getContext:()=>({
  createRadialGradient:()=>({addColorStop(){}}),fillRect(){}
})})};
const {loadBroomEnsemble}=await import('../broom-ensemble.js');
const bytes=asset('entertainer-brooms.glb');
const cast=await loadBroomEnsemble(()=>new GLTFLoader().parseAsync(
  bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),''));
const solo=cast.group.getObjectByName('Swing dancer robot');
const castRoot=solo.parent;
const bone=name=>{
  let result;
  solo.traverse(node=>{if(node.isBone && node.name.startsWith(name) && !result)result=node;});
  assert(result,'Missing '+name);
  return result;
};
const joints=Object.fromEntries(['handL','handR','footL','footR','head','pelvis_ctrl',
  'torso_ctrl','neck','forearmL','forearmR','shinL','shinR','finger_indexL',
  'finger_indexR','finger_middleL','finger_middleR'].map(name=>[name,bone(name)]));
const columns=Object.fromEntries(motion.poseColumns.map((name,i)=>[name,i]));
const position=(node)=>node.getWorldPosition(new Vector3());

const speeds=[],grips=[];
cast.at(motion.interval[0]);
const {Box3}=await import('three');
const crown=new Box3().setFromObject(solo.getObjectByName('Golden Bob bob silhouette')).max.y;
const height=crown-castRoot.localToWorld(new Vector3(0,.002,0)).y;
let last,peakBalance=0;
for(let i=0;i<motion.frames.length;i++){
  const t=motion.frames[i][0];
  cast.at(motion.interval[0]+t);
  const head=joints.head.getWorldQuaternion(new Quaternion());
  const relative=joints.torso_ctrl.getWorldQuaternion(new Quaternion()).invert().multiply(head);
  if(last && !(t>5.99&&t<6.43 || t>12.49&&t<13.33))speeds.push(relative.angleTo(last)*motion.fps*180/Math.PI);
  last=relative;
  const planted=['L','R'].filter(s=>motion.frames[i][columns['contact'+s]]);
  if(planted.length===1){
    const hip=position(joints.pelvis_ctrl),ankle=position(joints['foot'+planted[0]]);
    peakBalance=Math.max(peakBalance,Math.hypot(hip.x-ankle.x,hip.z-ankle.z)/height);
  }
  if(i===198){
    const stance=position(joints.footL).distanceTo(position(joints.footR))/height;
    assert(stance>.40 && stance<.50,'Straddle width: '+stance);
  }
  if(i===60 || i===203){
    for(const side of planted){
      if(motion.frames[i][columns['contact'+side]]!==1)continue;
      const name='Golden Bob dark shoe sole toe '+side;
      const shoe=solo.getObjectByName(name);
      let low=10;
      for(let v=0;v<shoe.geometry.attributes.position.count;v++){
        low=Math.min(low,castRoot.worldToLocal(shoe.localToWorld(shoe.getVertexPosition(v,new Vector3()))).y);
      }
      assert(Math.abs(low-.002)<.002,'Support toe should meet the stage');
      assert(Math.abs(new Vector3(0,0,1).applyQuaternion(shoe.parent.getWorldQuaternion(new Quaternion())).y)<.01,'Support toe should be level');
    }
  }

  for(const [side,index] of [['L',6],['R',2]]){
    if(motion.frames[i][columns['grip'+side]]<.999)continue;
    const rim=solo.getObjectByName('Golden Bob skirt hinge '+index).localToWorld(new Vector3(0,-.345,.175));
    const palm=position(solo.getObjectByName('Golden Bob porcelain palm '+side));
    grips.push(rim.distanceTo(palm));
  }
}
speeds.sort((a,b)=>a-b);grips.sort((a,b)=>a-b);
console.log({medianSpeed:speeds[speeds.length>>1],maxSpeed:speeds.at(-1),peakBalance,
  medianGripGap:grips[grips.length>>1],maxGripGap:grips.at(-1)});

assert(speeds[speeds.length>>1]<40 && speeds.at(-1)<120,'Excess head rotation outside spin spots');
assert(peakBalance<.10,'Support foot too far from pelvis');
assert(grips.at(-1)<.008,'Gripping palm must follow the moving side hem');

cast.at(motion.interval[1]);
const landingYaw=solo.rotation.y;
for(let frame=1;frame<=18;frame++){
  cast.at(motion.interval[1]+frame/60);
  assert(Math.abs(solo.rotation.y-landingYaw)<.01,'Unexpected rotation during the walk-off');
}
