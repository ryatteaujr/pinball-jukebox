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
const {bodiceRadii}=await import('../golden-bob-asset.js');
const bytes=asset('entertainer-brooms.glb');
const cast=await loadBroomEnsemble(()=>new GLTFLoader().parseAsync(
  bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),''));
const solo=cast.group.getObjectByName('Swing dancer robot');
const castRoot=solo.parent;
let rig;
solo.traverse(node=>{if(node.name.startsWith('Robot_Performer_Rig'))rig=node;});
assert(rig,'Missing dancer root rig');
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
const contact=(time,side)=>{
  const index=Math.min(motion.frames.length-1,Math.floor(time*motion.fps));
  return motion.frames[index][columns['contact'+side]];
};
const position=(node)=>node.getWorldPosition(new Vector3());
const ranges={};
const first={};
for(const [name,joint] of Object.entries(joints)){
  ranges[name]=0;first[name]=joint.quaternion.clone();
}
const start=motion.interval[0],dt=1/60;
let handHigh=0,bothHandHigh=0,hipsClose=Infinity,rootTravel=0;
let bothAir=0,longestAir=0,footLifts=0,priorContact=[0,0];
let minBody=Infinity,minShoe=Infinity,contactDrift=0;
let worstBody,worstShoe,worstContact,longestAirAt;
const anchors={L:null,R:null};
const since={L:null,R:null};
const priorState={L:0,R:0};
const elevations={};
const metricsAt=[1.7,2.5,3.0,3.2,4.7,7.3,7.55,7.85,8.75,14.3,16.2,16.45];
const visibleMeshes=[];
solo.traverse(node=>{if(node.isMesh && node.visible)visibleMeshes.push(node);});
const torsoSpace=solo.getObjectByName('Golden Bob aligned '+joints.torso_ctrl.name);
assert(torsoSpace,'Missing aligned bodice frame');
let handBodyDepth=0,legBodyDepth=0,worstHandBody,worstLegBody;
const petalHinges=Array.from({length:8},(_,i)=>solo.getObjectByName('Golden Bob skirt hinge '+i));
assert(petalHinges.every(Boolean),'Missing petal hinge');
let petalCrossFrames=0,worstPetalCross;
for(let frame=0;frame<=Math.round(motion.phraseSeconds*60);frame++){
  const t=Math.min(motion.phraseSeconds,frame*dt);
  cast.at(start+t);cast.group.updateMatrixWorld(true);
  const head=position(joints.head),pelvis=position(joints.pelvis_ctrl);
  const hands=[position(joints.handL),position(joints.handR)];
  const feet=[position(joints.footL),position(joints.footR)];
  handHigh+=(hands.some(hand=>hand.y>head.y)?dt:0);
  bothHandHigh+=(hands.every(hand=>hand.y>head.y)?dt:0);
  if(t>=6.7 && t<=8.4)hipsClose=Math.min(hipsClose,hands[0].distanceTo(hands[1]));
  rootTravel=Math.max(rootTravel,Math.hypot(solo.position.x,solo.position.z-1.70));
  const contacts=['L','R'].map(side=>contact(t,side));
  const deckFootY=castRoot.localToWorld(new Vector3(0,.11,0)).y;
  for(let i=0;i<2;i++){
    if(!contacts[i] && priorContact[i])footLifts++;
    priorContact[i]=contacts[i];
  }
  if(contacts.every(state=>!state)){
    bothAir+=dt;
    if(bothAir>longestAir){longestAir=bothAir;longestAirAt=[t-bothAir,t];}
  }
  else bothAir=0;
  for(const [i,side] of ['L','R'].entries()){
    if(contacts[i]){
      if(contacts[i]!==priorState[side]){anchors[side]=null;since[side]=null;}
      if(since[side]===null)since[side]=t;
      if(t>=since[side]+.05 && contact(t+.035,side)){
        if(!anchors[side])anchors[side]=feet[i].clone();
        else{
        const drift=Math.hypot(feet[i].x-anchors[side].x,feet[i].z-anchors[side].z);
        if(drift>contactDrift){contactDrift=drift;worstContact={t,side,drift,
          foot:feet[i].toArray(),anchor:anchors[side].toArray(),deckFootY};}
        }
      }
    }else{anchors[side]=null;since[side]=null;}
    priorState[side]=contacts[i];
  }
  for(const [name,joint] of Object.entries(joints)){
    ranges[name]=Math.max(ranges[name],joint.quaternion.angleTo(first[name]));
  }
  for(const target of metricsAt){
    if(Math.abs(t-target)<dt/2){
      elevations[target]={footL:feet[0].y,footR:feet[1].y,pelvis:pelvis.y,
        head:head.y,hands:hands.map(hand=>hand.y),rootY:rig.position.y,deckFootY,
        contact:[contact(t,'L'),contact(t,'R')]};
    }
  }
  if(frame%2===0){
    const sample=new Vector3();
    let petalCross=false;
    for(const mesh of visibleMeshes){
      const handPart=/Golden Bob (porcelain palm|forearm)/.test(mesh.name);
      const legPart=/Golden Bob (porcelain thigh|porcelain shin)/.test(mesh.name);
      if(!handPart && !legPart)continue;
      const count=mesh.geometry.attributes.position.count;
      for(let i=0;i<count;i++){
        mesh.getVertexPosition(i,sample);mesh.localToWorld(sample);
        if(legPart && i%4===0){
          for(let panel=0;panel<8;panel++){
            const point=petalHinges[panel].worldToLocal(sample.clone());
            if(point.y>.003 || point.y<-.395)continue;
            let v=Math.max(0,Math.min(1,-point.y/.335));
            for(let n=0;n<2;n++){
              const r=.132+.175*(1-Math.exp(-5*v))/(1-Math.exp(-5));
              const width=.42+.07*Math.max(0,Math.min(1,(v-.08)/.22));
              const lateral=Math.asin(Math.max(-1,Math.min(1,point.x/r)))/width;
              const y=-.32*v-.025*v**5*(1-lateral*lateral);
              const slope=-.32-.125*v**4*(1-lateral*lateral);
              v=Math.max(0,Math.min(1,v-(y-point.y)/slope));
            }
            const r=.132+.175*(1-Math.exp(-5*v))/(1-Math.exp(-5));
            const theta=Math.asin(Math.max(-1,Math.min(1,point.x/r)));
            const width=.42+.07*Math.max(0,Math.min(1,(v-.08)/.22));
            if(Math.abs(theta)>width+.02)continue;
            const surface=r*Math.cos(theta)-.132;
            if(Math.abs(point.z-surface)<.006){
              petalCross=true;worstPetalCross={t,mesh:mesh.name,panel,
                distance:point.z-surface};
            }
          }
        }
        torsoSpace.worldToLocal(sample);
        if(sample.y<.25 || sample.y>.62)continue;
        const [rx,front,back]=bodiceRadii(sample.y);
        const radius=Math.hypot(sample.x,sample.z);
        const dx=radius>.0001?sample.x/radius:1,dz=radius>.0001?sample.z/radius:0;
        const rz=dz>=0?front+.012:back;
        const depth=1/Math.hypot(dx/rx,dz/rz)-radius;
        if(handPart && depth>handBodyDepth){handBodyDepth=depth;
          worstHandBody={t,mesh:mesh.name,vertex:i,depth};}
        if(legPart && depth>legBodyDepth){legBodyDepth=depth;
          worstLegBody={t,mesh:mesh.name,vertex:i,depth};}
      }
    }
    if(petalCross)petalCrossFrames++;
  }
  {
    const sample=new Vector3();
    for(const mesh of visibleMeshes){
      const shoe=/Golden Bob (Mary Jane shoe|dark shoe sole|low block heel|instep strap|strap button)/.test(mesh.name);
      if(frame%6!==0 && !shoe)continue;
      mesh.skeleton?.update();
      const count=mesh.geometry.attributes.position.count;
      for(let i=0;i<count;i++){
        mesh.getVertexPosition(i,sample);mesh.localToWorld(sample);
        castRoot.worldToLocal(sample);
        if(sample.y<minBody){minBody=sample.y;worstBody={t,mesh:mesh.name,vertex:i,
          bone:mesh.parent?.name,
          point:sample.toArray()};}
        if(shoe && sample.y<minShoe){minShoe=sample.y;worstShoe={t,mesh:mesh.name,
          vertex:i,point:sample.toArray()};}
      }
    }
  }
}
const angles=Object.fromEntries(Object.entries(ranges).map(([name,value])=>
  [name,+(value*180/Math.PI).toFixed(1)]));
assert(handHigh>=3,'Hands do not reach above the head for enough of the phrase');
assert(rootTravel<.4,'Dancer leaves the centre mark during the phrase');
assert(longestAir<=.45,'Airborne stretch is too long');
assert(footLifts>=45,'Too few foot lift events');
assert(minBody>=0,`A sampled mesh vertex penetrates the deck: ${minBody.toFixed(4)} at ${JSON.stringify(worstBody)}`);
assert(minShoe>=0,`A shoe penetrates the deck at 60 fps: ${minShoe.toFixed(4)} at ${JSON.stringify(worstShoe)}`);
assert(contactDrift<.01,'A planted foot slides more than 0.01 units');
assert(handBodyDepth<.001,`A hand or forearm intersects the bodice: ${JSON.stringify(worstHandBody)}`);
assert(legBodyDepth<.001,'A thigh or shin intersects the bodice');
assert.equal(petalCrossFrames,0,'A leg surface crosses a skirt petal');
assert(elevations[4.7].footL>elevations[4.7].pelvis,'First kick stays below the pelvis');
assert(elevations[8.75].footR>elevations[8.75].head,'First high kick stays below the head');
assert(elevations[14.3].footL>elevations[14.3].head,
  `Second high kick stays below the head: ${JSON.stringify(elevations[14.3])}`);
for(const name of ['handL','handR','forearmL','forearmR','finger_indexL',
  'finger_indexR','finger_middleL','finger_middleR','head']){
  assert(angles[name]>=25,`${name} has too little independent rotation`);
}
console.log(JSON.stringify({angles,handHigh:+handHigh.toFixed(2),bothHandHigh:+bothHandHigh.toFixed(2),
  hipsClose:+hipsClose.toFixed(3),rootTravel:+rootTravel.toFixed(3),
  longestAir:+longestAir.toFixed(3),footLifts,minBody:+minBody.toFixed(3),
  minShoe:+minShoe.toFixed(3),worstShoe,
  handBodyDepth:+handBodyDepth.toFixed(3),legBodyDepth:+legBodyDepth.toFixed(3),
  worstHandBody,worstLegBody,
  petalCrossFrames,worstPetalCross,
  contactDrift:+contactDrift.toFixed(3),worstContact,worstBody,longestAirAt,elevations},null,2));
