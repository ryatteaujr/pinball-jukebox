import {buildCrankDrive} from './popcorn-drive.js';
import {makeLanePlayer} from './note-lanes.js?v=machine-song1';
import {imperialEntry} from './cinematic-tour.js';
import {deckTop} from './popcorn-stage.js';
// Procedural web performance layered over the two independent Blender GLBs.
// Cues are derived locally from the four supplied MP3s by scripts/build_motion_cues.py.

export function createPerformanceMotion(THREE, machine, robot, cueData, lever, leverTip, leverShaft, platter, machineSong='popcorn') {
  const rotors=[];
  const parts=machine.children;
  function addRotor(name, center, axis, speed, match) {
    const members=parts.filter(o=>match(o.name));
    if(!members.length)throw new Error(`Missing rotor parts: ${name}`);
    const pivot=new THREE.Group();
    pivot.name=`Live ${name} axle`;
    pivot.position.set(...center);
    machine.add(pivot);
    machine.updateMatrixWorld(true);
    for(const member of members)pivot.attach(member);
    rotors.push({name,pivot,axis,speed,members:members.map(o=>o.name)});
  }

  addRotor('front drive gear',[-.62,1.51,.54],'z',1.35,
    n=>n.startsWith('Front-left_exposed_drive_gear__'));
  addRotor('front reduction gear A',[-.46,1.13,.57],'z',-2.45,
    n=>n==='Front_small_reduction_gear_A');
  addRotor('front reduction gear B',[-.27,1.28,.57],'z',3.15,
    n=>n==='Front_small_reduction_gear_B');
  addRotor('rear-left drive wheel',[-.48,2.10,-.20],'z',-1.05,
    n=>n.startsWith('Tall_rear-left_drive_wheel__')||n==='Rear-left_wheel__inner_timing_track');
  addRotor('right flywheel and blue rim',[.75,1.60,-.11],'x',1.55,
    n=>n.startsWith('Right_side_flywheel__')||n==='Right_flywheel__hub_belt_pulley');
  addRotor('right lower belt pulley',[.91,1.12,.26],'x',2.15,
    n=>n==='Right_lower_belt_pulley');
  const timingPaint=new THREE.MeshStandardMaterial({color:0xe9bb68,roughness:.52});
  for(const [index,x] of [[1,.05],[2,.34]]) {
    addRotor(`pattern drum ${index}`,[x,2.05,-.15],'x',.56,
      n=>n.startsWith(`Pattern_drum_${index}__`));
    // A brass index on both faces and across the rim makes a complete
    // revolution legible against the repeating pin rows.
    const drum=rotors.at(-1).pivot;
    const indexMark=new THREE.Mesh(new THREE.BoxGeometry(.165,.011,.044),timingPaint);
    indexMark.name='Song wheel timing mark';indexMark.position.y=.744;drum.add(indexMark);
    for(const side of [-1,1]){
      const stripe=new THREE.Mesh(new THREE.BoxGeometry(.006,.18,.045),timingPaint);
      stripe.position.set(side*.082,.65,0);drum.add(stripe);
    }
  }

  // The exported v07 blockout has only eight short hanging striker proxies
  // above thirteen bars. Replace their web visibility with thirteen hinged,
  // per-bar hammers; the source GLB remains untouched and independently editable.
  const sourceStrikers=parts.filter(o=>/^Upper_hanging_striker_\d+$/.test(o.name));
  for(const striker of sourceStrikers)striker.visible=false;
  const strikerMaterial=sourceStrikers[0]?.material?.clone() ||
    new THREE.MeshStandardMaterial({color:0xc8945a,roughness:.65});
  const headMaterial=new THREE.MeshStandardMaterial({color:0xa67642,roughness:.55});
  const hammers=[];
  const target=new THREE.Vector3(0,-.3533,.214);
  const length=target.length();
  const rodGeometry=new THREE.CylinderGeometry(.010,.012,length,10);
  const headGeometry=new THREE.SphereGeometry(.026,12,8);
  for(let index=0;index<13;index++) {
    const bar=machine.getObjectByName(`Blue_xylophone_bar_${String(index+1).padStart(2,'0')}`);
    if(!bar)throw new Error(`Missing blue note bar ${index+1}`);
    const pivot=new THREE.Group();
    pivot.name=`Live hammer ${String(index+1).padStart(2,'0')}`;
    pivot.position.set(bar.position.x,2.14,.49);
    machine.add(pivot);
    const rod=new THREE.Mesh(rodGeometry,strikerMaterial);
    rod.name=`Hammer ${index+1} rod`;
    rod.position.copy(target).multiplyScalar(.5);
    rod.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),target.clone().normalize());
    rod.castShadow=true;pivot.add(rod);
    const head=new THREE.Mesh(headGeometry,headMaterial);
    head.name=`Hammer ${index+1} tip`;
    head.position.copy(target);head.castShadow=true;pivot.add(head);
    const originalMaterial=bar.material;
    bar.material=originalMaterial.clone();
    bar.material.emissive=new THREE.Color('#3c9db3');
    bar.material.emissiveIntensity=0;
    hammers.push({pivot,bar,baseY:bar.position.y});
  }

  const poseBones={
    thighL:robot.getObjectByName('upper_legL'),
    thighR:robot.getObjectByName('upper_legR'),
    shinR:robot.getObjectByName('shinR'),
    footL:robot.getObjectByName('footL'),
    footR:robot.getObjectByName('footR'),
    torso:robot.getObjectByName('torso_ctrl'),
    head:robot.getObjectByName('head'),
    upperArmR:robot.getObjectByName('upper_armR'),
    forearmR:robot.getObjectByName('forearmR'),
    handR:robot.getObjectByName('handR'),
    indexR:robot.getObjectByName('finger_indexR'),
    middleR:robot.getObjectByName('finger_middleR'),
    thumbR:robot.getObjectByName('finger_thumbR'),
    upperArmL:robot.getObjectByName('upper_armL'),
    forearmL:robot.getObjectByName('forearmL'),
    handL:robot.getObjectByName('handL'),
    indexL:robot.getObjectByName('finger_indexL'),
    middleL:robot.getObjectByName('finger_middleL'),
    thumbL:robot.getObjectByName('finger_thumbL')
  };
  if(Object.values(poseBones).some(b=>!b))throw new Error('Robot leg or upper-body bones missing');
  // Read the actual boot soles once. The ankle joint sits above and behind
  // the shoe and is a poor pivot for a heel tap or a contact shadow.
  // SkinnedMesh.updateMatrixWorld also updates its inverse bind transform
  // after the shared Blender scene has been scaled into the cabinet.
  platter.updateWorldMatrix(true,false);
  platter.updateMatrixWorld(true);
  const soles=[poseBones.footL,poseBones.footR].map(bone=>{
    const points=[];
    robot.traverse(mesh=>{
      if(!mesh.isSkinnedMesh)return;
      const {skinIndex,skinWeight}=mesh.geometry.attributes;
      const joint=mesh.skeleton.bones.indexOf(bone);
      for(let i=0;i<skinIndex.count;i++){
        if(skinIndex.getX(i)===joint && skinWeight.getX(i)>.8)
          points.push(mesh.localToWorld(mesh.getVertexPosition(i,new THREE.Vector3())));
      }
    });
    const box=new THREE.Box3().setFromPoints(points);
    const bottom=points.filter(p=>p.y<=box.min.y+.15*(box.max.y-box.min.y));
    const center=new THREE.Box3().setFromPoints(bottom).getCenter(new THREE.Vector3());
    const ankle=bone.getWorldPosition(new THREE.Vector3());
    const forward=center.clone().sub(ankle);forward.y=0;forward.normalize();
    const nearFloor=bottom.filter(p=>p.y<box.min.y+.006);
    const toe=nearFloor.reduce((a,b)=>a.dot(forward)>b.dot(forward)?a:b);
    const distances=bottom.map(p=>p.dot(forward));
    const heel=Math.min(...distances),length=Math.max(...distances)-heel;
    const pads=[];
    bottom.forEach((p,i)=>{
      const slot=Math.min(7,Math.floor(8*(distances[i]-heel)/length));
      if(!pads[slot]||p.y<pads[slot].y)pads[slot]=p;
    });
    // Construct the hinge in bone space to respect the mirrored stage transform.
    const up=bone.worldToLocal(ankle.clone().add(new THREE.Vector3(0,1,0))).normalize();
    const ahead=bone.worldToLocal(ankle.clone().add(forward)).normalize();
    const axis=up.cross(ahead).normalize();
    return {bone,center:bone.worldToLocal(center),toe:bone.worldToLocal(toe.clone()),axis,
      pads:pads.filter(Boolean).map(p=>bone.worldToLocal(p.clone()))};
  });
  const offsets=[];
  const armRestore=[];
  let driveTime=0;
  function restorePose() {
    for(let i=armRestore.length-1;i>=0;i--){
      const [bone,quaternion]=armRestore[i];bone.quaternion.copy(quaternion);
    }
    armRestore.length=0;
    for(const [bone,kind,axis,amount] of offsets)bone[kind][axis]-=amount;
    offsets.length=0;
  }
  function offset(bone,axis,amount,kind='rotation') {
    bone[kind][axis]+=amount;
    offsets.push([bone,kind,axis,amount]);
  }
  const lanePlayer=makeLanePlayer(machine,hammers,cueData.songs,machineSong);
  const smooth=x=>{const t=Math.max(0,Math.min(1,x));return t*t*(3-2*t)};
  const vector=()=>new THREE.Vector3();
  function aimJoint(joint,child,targetWorld,weight) {
    joint.parent.updateMatrixWorld(true);
    const jointParent=joint.position.clone();
    const childParent=joint.parent.worldToLocal(child.getWorldPosition(vector()));
    const targetParent=joint.parent.worldToLocal(targetWorld.clone());
    const from=childParent.sub(jointParent).normalize();
    const to=targetParent.sub(jointParent).normalize();
    if(from.lengthSq()<.5||to.lengthSq()<.5)return;
    const delta=new THREE.Quaternion().setFromUnitVectors(from,to);
    const desired=joint.quaternion.clone().premultiply(delta);
    joint.quaternion.slerp(desired,weight);
    joint.updateMatrixWorld(true);
  }
  function reachArm(shoulder,elbow,hand,targetWorld,weight,bend) {
    if(weight<=0)return;
    armRestore.push([shoulder,shoulder.quaternion.clone()],[elbow,elbow.quaternion.clone()]);
    robot.updateMatrixWorld(true);
    const s=robot.worldToLocal(shoulder.getWorldPosition(vector()));
    const e=robot.worldToLocal(elbow.getWorldPosition(vector()));
    const h=robot.worldToLocal(hand.getWorldPosition(vector()));
    const target=robot.worldToLocal(targetWorld.clone());
    const upperLength=s.distanceTo(e),lowerLength=e.distanceTo(h);
    const direction=target.clone().sub(s);
    const distance=Math.max(.001,direction.length());
    direction.normalize();
    const reach=Math.min(distance,upperLength+lowerLength-.006);
    const along=(upperLength*upperLength-lowerLength*lowerLength+reach*reach)/(2*reach);
    const height=Math.sqrt(Math.max(0,upperLength*upperLength-along*along));
    const pole=bend.clone().addScaledVector(direction,-bend.dot(direction));
    if(pole.lengthSq()<.02)pole.set(0,0,1).addScaledVector(direction,-direction.z);
    pole.normalize();
    const elbowTarget=s.clone().addScaledVector(direction,along).addScaledVector(pole,height);
    aimJoint(shoulder,elbow,robot.localToWorld(elbowTarget),weight);
    aimJoint(elbow,hand,targetWorld,weight);
  }
  const drive=buildCrankDrive(machine);
  const {handle}=drive;
  machine.getObjectByName('Demo__BREAKDOWN_pivot').visible=false;
  robot.position.x+=.27;
  robot.position.z-=.18;

  // Across the right palm runs the shaft (local Z); the curled fingers reach
  // down over the grip. Work below the mirrored stage to retain handedness.
  const palmRotation=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(
    new THREE.Vector3(0,.94,.34117444),new THREE.Vector3(0,-.34117444,.94),new THREE.Vector3(1,0,0)));
  palmRotation.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),-.35));
  const palmContact=new THREE.Vector3(-.0951,.1256,.0077);
  function turnCrank(angle) {
    drive.turn(angle);
    const grip=machine.worldToLocal(handle.getWorldPosition(vector()));
    const {upperArmR,forearmR,handR,indexR,middleR,thumbR}=poseBones;
    handR.updateWorldMatrix(true,false);
    const machineInverse=machine.matrixWorld.clone().invert();
    const handScale=vector().setFromMatrixScale(machineInverse.clone().multiply(handR.matrixWorld));
    const wrist=grip.clone().sub(palmContact.clone().multiply(handScale).applyQuaternion(palmRotation));
    reachArm(upperArmR,forearmR,handR,machine.localToWorld(wrist),1,new THREE.Vector3(.86,.05,-.32));
    const parentInMachine=machineInverse.multiply(handR.parent.matrixWorld);
    const parentRotation=new THREE.Quaternion().setFromRotationMatrix(parentInMachine.extractRotation(parentInMachine));
    armRestore.push([handR,handR.quaternion.clone()]);
    handR.quaternion.copy(parentRotation.invert().multiply(palmRotation));
    for(const [digit,curl] of [[indexR,1.2],[middleR,1.2],[thumbR,-.78]])
      offset(digit,'x',curl-digit.rotation.x);
  }
  // Read the neutral joint orientations from the skin, independently of
  // the loop frame on which the mixer happened to load the performer.
  let skin;
  robot.traverse(o=>{if(o.isSkinnedMesh && o.skeleton.bones.includes(poseBones.head))skin=o;});
  function neutral(bone){
    const rest=skin.skeleton.boneInverses[skin.skeleton.bones.indexOf(bone)].clone().invert();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(rest));
  }
  const neutralTorso=neutral(poseBones.torso),neutralHead=neutral(poseBones.head);
  function orientBody(bone,rest,pitch,yaw){
    bone.parent.updateWorldMatrix(true,false);
    const relative=machine.matrixWorld.clone().invert().multiply(bone.parent.matrixWorld);
    const parent=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(relative));
    const aim=new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch,yaw,0,'YXZ'));
    armRestore.push([bone,bone.quaternion.clone()]);
    bone.quaternion.copy(parent.invert().multiply(aim).multiply(rest));
  }
  let technoState={songId:null,entry:null,reach:0,pull:0,handToGrip:null};
  function updateTechnoLever(songId,time,phraseAngle) {
    const entry=songId==='imperial' ? imperialEntry : cueData.electronicEntry?.[songId];
    lever.rotation.z=0;
    if(entry===undefined && songId!==machineSong) {
      leverShaft.scale.y=1;
      leverShaft.position.set(.03,.33,0);
      leverTip.position.set(.06,.67,0);
      technoState={songId,entry:null,reach:0,pull:0,handToGrip:null};
      return;
    }
    const reachStart=entry-1.35,gripTime=entry-.18;
    const pull=entry===undefined?0:smooth((time-entry)/.58);
    const hinged=songId===machineSong;
    if(hinged)lever.rotation.z=.81*pull+.06*Math.pow((1+Math.cos(phraseAngle))/2,18);
    const stretch=hinged?1:1-.58*pull;
    leverShaft.scale.y=stretch;
    leverShaft.position.set(.03*stretch,.33*stretch,0);
    leverTip.position.set(.06*stretch,.67*stretch,0);
    lever.updateMatrixWorld(true);
    const reach=hinged?1:time<gripTime?smooth((time-reachStart)/(gripTime-reachStart)):
      time<entry+.64?1:1-smooth((time-entry-.64)/.32);
    const knob=leverTip.getWorldPosition(vector());
    const gripPoint=lever.localToWorld(leverTip.position.clone().add(new THREE.Vector3(0,-.06,-.07)));
    if(hinged){
      // Leave room from the wrist to the palm. Approach the near face of
      // the ball from the shoulder so the fingers can close around it.
      const near=poseBones.upperArmL.getWorldPosition(vector()).sub(knob).normalize();
      gripPoint.copy(knob).addScaledVector(near,.12*platter.scale.x);
    }
    if(reach>0){
      const {upperArmL,forearmL,handL}=poseBones;
      reachArm(upperArmL,forearmL,handL,gripPoint,reach,
        hinged?new THREE.Vector3(.05,-.86,.28):new THREE.Vector3(-1,0,0));
      if(hinged){
        armRestore.push([poseBones.handL,poseBones.handL.quaternion.clone()]);
        aimJoint(poseBones.handL,poseBones.middleL,knob,reach);
      }
    }
    const grip=hinged?1:smooth((time-entry+.48)/.30)*(1-smooth((time-entry-.64)/.22));
    for(const [bone,target] of [[poseBones.indexL,1.0],[poseBones.middleL,1.0],[poseBones.thumbL,-.65]])
      offset(bone,'x',(target-bone.rotation.x)*grip);
    const handToGrip=poseBones.handL.getWorldPosition(vector()).distanceTo(gripPoint);
    technoState={songId,entry,reach,pull,grip,handToGrip};
  }
  function update({dt,active,time,songId,runoff=0}) {
    const popcorn=songId===machineSong;
    if(active&&!popcorn)driveTime+=dt;
    const [beat,origin]=cueData.beats?.[songId]||[.5,0];
    const phase=2*Math.PI*(time-origin)/beat;
    const shaftTime=popcorn?time-origin:driveTime;
    const crankAngle=shaftTime*Math.PI/beat;
    const phraseAngle=crankAngle/4;
    for(const rotor of rotors){
      let angle=shaftTime*rotor.speed;
      if(popcorn){
        if(rotor.name.startsWith('pattern drum'))angle=phraseAngle;
        else if(rotor.name==='right flywheel and blue rim')angle=3*phraseAngle;
        else angle=crankAngle*(rotor.speed/2.15);
      }
      rotor.pivot.rotation[rotor.axis]=angle;
    }
    lanePlayer.update(songId,time,runoff);
    // The clutch pull cues the first swing of the display.
    const entry=cueData.electronicEntry?.[songId];
    const elapsed=entry===undefined ? 0 : Math.max(0,time-entry-.58);
    const displayAngle=2*Math.PI*elapsed/18;
    platter.rotation.y=popcorn?.6*Math.sin(displayAngle):displayAngle;
    platter.updateWorldMatrix(true,false);

    // Bring both legs inward while keeping the robot's machine-side foot down.
    // The source rig animation is reapplied first; these small offsets do not
    // overwrite its hand targets or crank performance.
    if(!popcorn){
      offset(poseBones.thighL,'x',-.12);
      offset(poseBones.thighR,'x',.12);
      offset(poseBones.footL,'x',.12);
      offset(poseBones.footR,'x',-.12);
    }
    if(active||popcorn) {
      const lift=(1-Math.cos(phase))*.5;
      // The outer foot taps at each beat; the head and torso echo that rhythm.
      if(popcorn){
        const {bone,toe,axis}=soles[1];
        const before=toe.clone().multiply(bone.scale).applyQuaternion(bone.quaternion);
        armRestore.push([bone,bone.quaternion.clone()]);
        bone.rotateOnAxis(axis,.16*lift);
        const after=toe.clone().multiply(bone.scale).applyQuaternion(bone.quaternion);
        for(const k of ['x','y','z'])offset(bone,k,before[k]-after[k],'position');
      }else{
        offset(poseBones.shinR,'z',.18*lift);
        offset(poseBones.footR,'y',-.022*lift,'position');
        offset(poseBones.footR,'y',.12*lift);
      }
      if(popcorn){
        const glance=Math.pow((1+Math.cos(phraseAngle))/2,4);
        orientBody(poseBones.torso,neutralTorso,.05236*Math.cos(crankAngle),0);
        orientBody(poseBones.head,neutralHead,-.09*(1-glance),-.95+1.24*glance);
      }else{
        offset(poseBones.head,'x',.035*Math.cos(phase));
        offset(poseBones.head,'z',.045*Math.sin(phase*.5));
        offset(poseBones.torso,'z',.012*Math.sin(phase*.5));
      }
    }
    if(popcorn){
      // Find the supporting patch as the curved sole rolls from heel to toe.
      for(const {bone,pads} of soles){
        let lowest=Infinity;
        for(const pad of pads)lowest=Math.min(lowest,platter.worldToLocal(bone.localToWorld(pad.clone())).y);
        const ankle=platter.worldToLocal(bone.getWorldPosition(vector()));
        ankle.y+=deckTop-lowest;
        const placed=bone.parent.worldToLocal(platter.localToWorld(ankle));
        for(const k of ['x','y','z'])offset(bone,k,placed[k]-bone.position[k],'position');
      }
    }
    if(popcorn)turnCrank(crankAngle);
    updateTechnoLever(songId,time,phraseAngle);
  }
  return {rotors,hammers,lanes:lanePlayer.lanes,poseBones,soles,restorePose,update,sourceStrikers,platter,
    get technoState(){return technoState}};
}
