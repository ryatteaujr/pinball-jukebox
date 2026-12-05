import * as THREE from 'three';
import {clone as cloneSkeleton} from 'three/addons/utils/SkeletonUtils.js';
import {limbSolver} from './broom-strokes.js';
import {dressGoldenBob,bodiceRadii} from './golden-bob-asset.js?v=golden-bob9';

import {createTransporter,landingMark,exitMark,beamDuration} from './swing-transporter.js?v=paired-pads2';

const UP=new THREE.Vector3(0,1,0);
const X=new THREE.Vector3(1,0,0);
const Z=new THREE.Vector3(0,0,1);
const CONTACT_FADE=.006;

function find(actor,name){
  let result;
  const prefix=name.replaceAll('.','');
  actor.traverse(node=>{if(!result && node.name.startsWith(prefix))result=node;});
  if(!result)throw new Error('Missing swing dancer joint '+name);
  return result;
}

function smooth(time,start,end){
  return THREE.MathUtils.smoothstep(time,start,end);
}

function sample(motion,indices,time){
  const frame=Math.min(motion.frames.length-1,Math.max(0,time*motion.fps+1e-7));
  const i=Math.min(motion.frames.length-2,Math.floor(frame));
  const u=frame-i,a=motion.frames[i],b=motion.frames[i+1];
  const pose={};
  for(const [name,j] of Object.entries(indices)){
    pose[name]=name==='contactL'||name==='contactR'?a[j]:THREE.MathUtils.lerp(a[j],b[j],u);
  }
  return pose;
}

export function makeSwingDancer(cast,motion){
  const source=cast.getObjectByName('Broom_player_3');
  if(!source)throw new Error('Middle broom robot is missing');
  const actor=cloneSkeleton(source);
  actor.name='Swing dancer robot';
  const restYaw=actor.rotation.y;
  for(const child of [...actor.children])if(child.name.startsWith('Brush_carrier'))actor.remove(child);
  cast.add(actor);
  const indices=Object.fromEntries(motion.poseColumns.map((name,index)=>[name,index]));
  const names=['Robot_Performer_Rig','pelvis_ctrl','torso_ctrl','neck','head',
    'upper_arm.L','upper_arm.R','forearm.L','forearm.R','hand.L','hand.R',
    'finger_index.L','finger_index.R','finger_middle.L','finger_middle.R',
    'finger_thumb.L','finger_thumb.R',
    'upper_leg.L','upper_leg.R','shin.L','shin.R','foot.L','foot.R'];
  const joints=Object.fromEntries(names.map(name=>[name,find(actor,name)]));
  for(const side of ['L','R']){
    const shoulder=joints['upper_arm.'+side];
    shoulder.position.z*=.58;
    shoulder.position.y-=.025;
  }
  actor.scale.setScalar(.78);
  const skirt=dressGoldenBob(actor,joints);
  const rest=new Map(Object.values(joints).map(bone=>[bone,bone.quaternion.clone()]));
  const rig=joints.Robot_Performer_Rig,rigRestY=rig.position.y;
  actor.updateMatrixWorld(true);
  const feet={};
  for(const side of ['L','R']){
    const foot=joints['foot.'+side];
    feet[side]={foot,rest:actor.worldToLocal(foot.getWorldPosition(new THREE.Vector3())),
      restRotation:foot.getWorldQuaternion(new THREE.Quaternion()),
      basePosition:foot.position.clone(),
      solver:limbSolver(joints['upper_leg.'+side],joints['shin.'+side],foot),segments:[],
      footwear:[]};
    foot.traverse(node=>{
      if(node.isMesh && /Golden Bob (Mary Jane shoe|dark shoe sole|low block heel|instep strap|strap button)/.test(node.name)){
        feet[side].footwear.push(node);
      }
    });
  }
  // Measure ankle height from the finished shoe at each support angle.
  for(const side of ['L','R']){
    const foot=feet[side],space=skirt.toes[side].parent;
    foot.supportHeight={};
    const ankle=cast.worldToLocal(foot.foot.getWorldPosition(new THREE.Vector3()));
    for(const state of [1,2]){
      const tilt=state===1?.40:0;
      space.rotateX(tilt);
      skirt.toes[side].rotation.x=-tilt;
      actor.updateMatrixWorld(true);
      let lowest=Infinity;
      for(const mesh of foot.footwear){
        const point=new THREE.Vector3();
        for(let i=0;i<mesh.geometry.attributes.position.count;i++){
          mesh.getVertexPosition(i,point);
          lowest=Math.min(lowest,cast.worldToLocal(mesh.localToWorld(point)).y);
        }
      }
      foot.supportHeight[state]=ankle.y-lowest+.002;
      space.rotateX(-tilt);
    }
    skirt.toes[side].rotation.x=0;
  }
  const torsoSpace=actor.getObjectByName('Golden Bob aligned '+joints.torso_ctrl.name);
  const armSolvers={};
  for(const side of ['L','R']){
    armSolvers[side]={
      hand:joints['hand.'+side],
      palm:actor.getObjectByName('Golden Bob porcelain palm '+side),
      solver:limbSolver(joints['upper_arm.'+side],joints['forearm.'+side],joints['hand.'+side])
    };
  }
  const parentQ=new THREE.Quaternion(),axis=new THREE.Vector3(),delta=new THREE.Quaternion();
  const actorQ=new THREE.Quaternion(),forward=new THREE.Vector3(),outward=new THREE.Vector3();
  function turn(bone,changes){
    bone.parent.getWorldQuaternion(parentQ).invert();
    bone.quaternion.copy(rest.get(bone));
    for(const [worldAxis,angle] of changes){
      if(Math.abs(angle)<1e-7)continue;
      axis.copy(worldAxis).applyQuaternion(parentQ).normalize();
      delta.setFromAxisAngle(axis,angle);
      bone.quaternion.premultiply(delta);
    }
  }
  function reset(){
    for(const [bone,rotation] of rest)bone.quaternion.copy(rotation);
    for(const side of ['L','R'])feet[side].foot.position.copy(feet[side].basePosition);
  }
  const beamStart=motion.entry[0]-beamDuration;
  function walkPose(time,entering){
    const pose=sample(motion,indices,entering?0:motion.phraseSeconds);
    const phase=(time-(entering?motion.entry[0]:motion.exit[0]))/.56*Math.PI*2;
    const stride=Math.sin(phase)*(entering?1:1-smooth(time,motion.exit[1]-.32,motion.exit[1]));
    const mark=entering?landingMark:exitMark;
    const travel=entering?1-smooth(time,...motion.entry):smooth(time,...motion.exit);
    pose.x=mark.x*travel;
    pose.z=(mark.z-1.70)*travel;
    // Preserve the unwrapped landing heading as she steps off to the right.
    // Interpolating four pi back to zero would add two spins to the exit.
    pose.rootY=.04+.025*Math.abs(stride);
    pose.legSwingL=-.5*stride;pose.legSwingR=.5*stride;
    pose.kneeL=.18+.45*Math.max(0,stride);
    pose.kneeR=.18+.45*Math.max(0,-stride);
    pose.armSwingL=.32*stride;pose.armSwingR=-.32*stride;
    pose.armOutL=-.25;pose.armOutR=.25;
    pose.elbowL=.55;pose.elbowR=-.55;
    pose.contactL=pose.contactR=0;
    return pose;
  }
  function blendPose(from,to,weight){
    const result={};
    for(const name of Object.keys(indices)){
      result[name]=name==='contactL'||name==='contactR'?from[name]:
        THREE.MathUtils.lerp(from[name],to[name],weight);
    }
    return result;
  }
  function applyPose(time,p){
    reset();
    actor.position.set(p.x,-.031,1.70+p.z);
    actor.rotation.set(0,restYaw+p.yaw,0);
    rig.position.y=p.rootY+.02;
    skirt.express(p);
    skirt.rotation.y=p.skirtLag;
    for(const toe of Object.values(skirt.toes))toe.rotation.x=0;
    skirt.petals.forEach((hinge,i)=>{
      const angle=p['petal'+i];
      hinge.rotation.x=-angle;
    });
    actor.updateMatrixWorld(true);
    actor.getWorldQuaternion(actorQ);
    forward.copy(X).applyQuaternion(actorQ);
    outward.copy(Z).applyQuaternion(actorQ);
    turn(joints.pelvis_ctrl,[[outward,p.pelvisRoll],[UP,p.pelvisYaw]]);
    actor.updateMatrixWorld(true);
    turn(joints.torso_ctrl,[[outward,p.torsoRoll],[UP,p.torsoYaw],[forward,p.torsoPitch]]);
    actor.updateMatrixWorld(true);
    turn(joints.neck,[[UP,-p.torsoYaw-p.pelvisYaw],[forward,p.neckPitch-p.torsoPitch],[outward,p.neckRoll-p.torsoRoll-p.pelvisRoll]]);
    actor.updateMatrixWorld(true);
    turn(joints.head,[[UP,p.headYaw],[forward,p.headPitch]]);
    actor.updateMatrixWorld(true);
    for(const side of ['L','R']){
      turn(joints['upper_arm.'+side],[[forward,p['armSwing'+side]],[outward,p['armOut'+side]]]);
      turn(joints['upper_leg.'+side],[[forward,p['legSwing'+side]],
        [outward,p['legOut'+side]],[UP,p['legTwist'+side]]]);
    }
    actor.updateMatrixWorld(true);
    for(const side of ['L','R']){
      turn(joints['forearm.'+side],[[outward,p['elbow'+side]]]);
      turn(joints['shin.'+side],[[forward,p['knee'+side]]]);
    }
    actor.updateMatrixWorld(true);
    for(const side of ['L','R']){
      turn(joints['hand.'+side],[[forward,p['wristPitch'+side]],
        [outward,p['wristRoll'+side]]]);
      turn(joints['foot.'+side],[[forward,p['anklePitch'+side]]]);
    }
    actor.updateMatrixWorld(true);
    for(const side of ['L','R']){
      for(const finger of ['finger_index.','finger_middle.','finger_thumb.']){
        turn(joints[finger+side],[[forward,p['fingerCurl'+side]*.4]]);
      }
      const spread=p['fingerSpread'+side];
      for(const finger of skirt.fingers[side]){
        const thumb=finger.index===4;
        finger.root.rotation.z=thumb?(side==='L'?-1:1)*(.55+spread*.4):
          (finger.index-1.5)*spread*.34;
        finger.hinges[0].rotation.x=-p['fingerCurl'+side]*.35;
        finger.hinges[1].rotation.x=-p['fingerCurl'+side]*.25;
      }
    }
    actor.updateMatrixWorld(true);
  }

  // Record each contact's stage position from its keyed landing pose. The
  // solver holds either foot independently through ball and flat contacts.
  for(const side of ['L','R']){
    const foot=feet[side],column=indices['contact'+side];
    let previous=0;
    for(let i=0;i<motion.frames.length;i++){
      const state=motion.frames[i][column];
      if(state && !previous){
        const localTime=motion.frames[i][indices.time];
        applyPose(motion.interval[0]+localTime,sample(motion,indices,localTime));
        const anchor=cast.worldToLocal(foot.foot.getWorldPosition(new THREE.Vector3()));
        const hip=cast.worldToLocal(joints.pelvis_ctrl.getWorldPosition(new THREE.Vector3()));
        // Keep a planted ankle near the centre of mass throughout its stance.
        const dx=anchor.x-hip.x,dz=anchor.z-hip.z;
        const straddle=localTime>=3.25 && localTime<3.46;
        const span=straddle ? .365 : .085;
        const scale=Math.min(1,span/Math.max(.001,Math.hypot(dx,dz)));
        anchor.x=hip.x+(straddle ? Math.sign(dx)*span : dx*scale);anchor.z=hip.z+dz*scale;
        anchor.y=foot.supportHeight[state];
        foot.segments.push({start:localTime,end:motion.phraseSeconds,anchor});
      }else if(!state && previous){
        foot.segments.at(-1).end=motion.frames[i][indices.time];
      }
      previous=state;
    }
  }
  function pinFoot(foot,time,state,yaw,strength=1){
    const segment=foot.segments.find(item=>time>=item.start-1e-6 &&
      (time<item.end-1e-6 || (item.end>=motion.phraseSeconds-1e-4 && time<=item.end+1e-6)));
    if(!segment)return;
    const last=segment.end>=motion.phraseSeconds-1e-4;
    const weight=strength*(last?1:1-smooth(time,segment.end-CONTACT_FADE,segment.end));
    if(weight<.001)return;
    const goal=cast.localToWorld(segment.anchor.clone());
    let ball=state===1 ? 1 : 0;
    for(const landing of [3.26,12.07,16.73]){
      if(time>=landing && time<landing+.05)ball=1-smooth(time,landing,landing+.05);
    }
    const ankleHeight=THREE.MathUtils.lerp(foot.supportHeight[2],foot.supportHeight[1],ball);
    goal.y=cast.localToWorld(new THREE.Vector3(0,ankleHeight,0)).y;
    const side=foot===feet.L?'L':'R';
    const bones=[joints['upper_leg.'+side],joints['shin.'+side],foot.foot];
    const natural=bones.map(bone=>bone.quaternion.clone());
    const orientation=new THREE.Quaternion().setFromAxisAngle(UP,yaw)
      .multiply(foot.restRotation);
    if(ball){
      orientation.premultiply(new THREE.Quaternion().setFromAxisAngle(forward,.40*ball));
    }
    skirt.toes[side].rotation.x=-.40*ball*weight;
    foot.solver.capture();
    // The shared two-bone solver uses the current world matrices. Refresh them
    // between passes so the second joint aims from the newly moved first joint.
    for(let pass=0;pass<3;pass++){
      foot.solver.place(goal,orientation);
      actor.updateMatrixWorld(true);
    }
    bones.forEach((bone,i)=>bone.quaternion.slerpQuaternions(natural[i],bone.quaternion.clone(),weight));
    actor.updateMatrixWorld(true);
    // Correct the few centimetres the two-bone reach clamp can leave behind
    // on an extended kick. The ankle stays fixed in the deck plane while the
    // shin follows its solved orientation.
    const current=foot.foot.getWorldPosition(new THREE.Vector3());
    const offset=goal.clone().sub(current);offset.multiplyScalar(weight);
    const targetLocal=foot.foot.parent.worldToLocal(current.clone().add(offset));
    const currentLocal=foot.foot.parent.worldToLocal(current);
    foot.foot.position.add(targetLocal.sub(currentLocal));
    actor.updateMatrixWorld(true);
  }
  function gripHem(pose){
    for(const [side,index] of [['L',6],['R',2]]){
      const flick=side==='R' && pose.time<2.3 ? pose.gripL : 0;
      const weight=Math.max(flick,pose['grip'+side]);
      if(!weight)continue;
      const {hand,palm,solver}=armSolvers[side];
      const target=skirt.petals[index].localToWorld(new THREE.Vector3(0,-.345,.175));
      if(flick){
        const shoulder=torsoSpace.worldToLocal(joints['upper_arm.R'].getWorldPosition(new THREE.Vector3()));
        shoulder.x+=Math.sign(shoulder.x)*.15;shoulder.y+=.025;shoulder.z+=.15;
        target.copy(torsoSpace.localToWorld(shoulder));
      }
      const rotation=hand.getWorldQuaternion(new THREE.Quaternion());
      const wrist=hand.getWorldPosition(new THREE.Vector3());
      const palmOffset=palm.getWorldPosition(new THREE.Vector3()).sub(wrist);
      const goal=wrist.clone().lerp(target.sub(palmOffset),weight);
      solver.capture();
      for(let pass=0;pass<3;pass++){
        solver.place(goal,rotation);actor.updateMatrixWorld(true);
      }
    }
  }
  function chestRadius(y,direction){
    const [rx,front,back]=bodiceRadii(y);
    const rz=(direction.y>=0?front+.012:back);
    return 1/Math.hypot(direction.x/rx,direction.y/rz);
  }
  function keepHandsOnShell(){
    actor.updateMatrixWorld(true);
    for(const side of ['L','R']){
      const {hand,palm,solver}=armSolvers[side];
      const palmWorld=palm.getWorldPosition(new THREE.Vector3());
      const local=torsoSpace.worldToLocal(palmWorld.clone());
      if(local.y<.175 || local.y>.695)continue;
      const radius=Math.hypot(local.x,local.z);
      const direction=radius>.001?new THREE.Vector2(local.x/radius,local.z/radius):
        new THREE.Vector2(side==='L'?-1:1,0);
      const required=chestRadius(THREE.MathUtils.clamp(local.y,.25,.62),direction)+.09;
      if(radius>=required)continue;
      const cleared=torsoSpace.localToWorld(new THREE.Vector3(
        direction.x*required,local.y,direction.y*required));
      const goal=hand.getWorldPosition(new THREE.Vector3()).add(cleared.sub(palmWorld));
      const orientation=hand.getWorldQuaternion(new THREE.Quaternion());
      solver.capture();
      for(let pass=0;pass<3;pass++){
        solver.place(goal,orientation);actor.updateMatrixWorld(true);
      }
    }
  }
  const shoeToStage=new THREE.Matrix4(),stageInverse=new THREE.Matrix4();
  const shoePoint=new THREE.Vector3(),worldLift=new THREE.Vector3();
  const worldOrigin=new THREE.Vector3(),parentPoint=new THREE.Vector3();
  function keepShoesAboveDeck(plant){
    cast.updateMatrixWorld(true);
    stageInverse.copy(cast.matrixWorld).invert();
    for(const side of ['L','R']){
      const foot=feet[side];let lowest=Infinity;
      for(const mesh of foot.footwear){
        shoeToStage.multiplyMatrices(stageInverse,mesh.matrixWorld);
        const count=mesh.geometry.attributes.position.count;
        for(let i=0;i<count;i++){
          mesh.getVertexPosition(i,shoePoint);
          shoePoint.applyMatrix4(shoeToStage);
          lowest=Math.min(lowest,shoePoint.y);
        }
      }
      if(lowest>=.002 && !plant)continue;
      worldLift.copy(cast.localToWorld(new THREE.Vector3(0,(.002-lowest)*(lowest>.002?plant:1),0)))
        .sub(cast.localToWorld(new THREE.Vector3(0,0,0)));
      foot.foot.getWorldPosition(worldOrigin);
      parentPoint.copy(worldOrigin).add(worldLift);
      foot.foot.parent.worldToLocal(parentPoint);
      foot.foot.parent.worldToLocal(worldOrigin);
      foot.foot.position.add(parentPoint.sub(worldOrigin));
      actor.updateMatrixWorld(true);
    }
  }
  const transporter=createTransporter(cast,actor,beamStart,motion.exit[1]);
  return {actor,at(time){
    actor.visible=time>beamStart && time<motion.exit[1]+beamDuration;
    if(!actor.visible){transporter(time);return;}
    if(time<motion.interval[0]){
      const walk=walkPose(Math.max(time,motion.entry[0]),true);
      const weight=smooth(time,motion.interval[0]-.28,motion.interval[0]);
      const start=sample(motion,indices,0);
      applyPose(time,blendPose(walk,start,weight));
      if(weight>0){
        pinFoot(feet.L,0,start.contactL,start.yaw,weight);
        pinFoot(feet.R,0,start.contactR,start.yaw,weight);
      }
    }else if(time>motion.interval[1]){
      const walk=walkPose(Math.min(time,motion.exit[1]),false);
      const weight=smooth(time,motion.interval[1],motion.interval[1]+.28);
      const end=sample(motion,indices,motion.phraseSeconds);
      applyPose(time,blendPose(end,walk,weight));
      if(weight<1){
        pinFoot(feet.L,motion.phraseSeconds,end.contactL,end.yaw,1-weight);
        pinFoot(feet.R,motion.phraseSeconds,end.contactR,end.yaw,1-weight);
      }
    }
    else{
      const localTime=time-motion.interval[0];
      const pose=sample(motion,indices,localTime);
      applyPose(time,pose);
      pinFoot(feet.L,localTime,pose.contactL,pose.yaw);
      pinFoot(feet.R,localTime,pose.contactR,pose.yaw);
      gripHem(pose);
    }
    keepHandsOnShell();
    const plant=Math.max(1-smooth(time,motion.entry[0],motion.entry[0]+.20),
      smooth(time,motion.exit[1]-.32,motion.exit[1]));
    keepShoesAboveDeck(plant);
    transporter(time);
  }};
}
