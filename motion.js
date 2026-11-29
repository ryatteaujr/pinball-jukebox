import {makeLanePlayer} from './note-lanes.js?v=return-1';
// Procedural web performance layered over the two independent Blender GLBs.
// Cues are derived locally from the four supplied MP3s by scripts/build_motion_cues.py.

export function createPerformanceMotion(THREE, machine, robot, cueData, lever, leverTip, leverShaft, platter) {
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
  for(const [index,x] of [[1,.05],[2,.34]]) {
    addRotor(`pattern drum ${index}`,[x,2.05,-.15],'x',.56,
      n=>n.startsWith(`Pattern_drum_${index}__`));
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
    upperArmL:robot.getObjectByName('upper_armL'),
    forearmL:robot.getObjectByName('forearmL'),
    handL:robot.getObjectByName('handL'),
    indexL:robot.getObjectByName('finger_indexL'),
    middleL:robot.getObjectByName('finger_middleL'),
    thumbL:robot.getObjectByName('finger_thumbL')
  };
  if(Object.values(poseBones).some(b=>!b))throw new Error('Robot leg or upper-body bones missing');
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
  const lanePlayer=makeLanePlayer(machine,hammers,cueData.songs);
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
  function reachWithLeftHand(targetWorld,weight) {
    if(weight<=0)return;
    const {upperArmL:shoulder,forearmL:elbow,handL:hand}=poseBones;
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
    // The left elbow bends outward from the torso, never across its center.
    const pole=new THREE.Vector3(-1,0,0).addScaledVector(direction,direction.x);
    if(pole.lengthSq()<.02)pole.set(0,0,1).addScaledVector(direction,-direction.z);
    pole.normalize();
    const elbowTarget=s.clone().addScaledVector(direction,along).addScaledVector(pole,height);
    aimJoint(shoulder,elbow,robot.localToWorld(elbowTarget),weight);
    aimJoint(elbow,hand,targetWorld,weight);
  }
  let technoState={songId:null,entry:null,reach:0,pull:0,handToGrip:null};
  function updateTechnoLever(songId,time) {
    const entry=cueData.electronicEntry?.[songId];
    if(entry===undefined) {
      leverShaft.scale.y=1;
      leverShaft.position.set(.03,.33,0);
      leverTip.position.set(.06,.67,0);
      technoState={songId,entry:null,reach:0,pull:0,handToGrip:null};
      return;
    }
    const reachStart=entry-1.35,gripTime=entry-.18;
    const pull=smooth((time-entry)/.58);
    const stretch=1-.58*pull;
    leverShaft.scale.y=stretch;
    leverShaft.position.set(.03*stretch,.33*stretch,0);
    leverTip.position.set(.06*stretch,.67*stretch,0);
    lever.updateMatrixWorld(true);
    const reach=time<gripTime?smooth((time-reachStart)/(gripTime-reachStart)):
      time<entry+.64?1:1-smooth((time-entry-.64)/.32);
    const gripPoint=lever.localToWorld(leverTip.position.clone().add(new THREE.Vector3(0,-.06,-.07)));
    if(reach>0)reachWithLeftHand(gripPoint,reach);
    const grip=smooth((time-entry+.48)/.30)*(1-smooth((time-entry-.64)/.22));
    for(const [bone,target] of [[poseBones.indexL,1.0],[poseBones.middleL,1.0],[poseBones.thumbL,-.65]])
      offset(bone,'x',(target-bone.rotation.x)*grip);
    const handToGrip=poseBones.handL.getWorldPosition(vector()).distanceTo(gripPoint);
    technoState={songId,entry,reach,pull,grip,handToGrip};
  }
  function update({dt,active,time,songId,runoff=0}) {
    if(active)driveTime+=dt;
    for(const rotor of rotors)rotor.pivot.rotation[rotor.axis]=(driveTime*rotor.speed)%(2*Math.PI);
    lanePlayer.update(songId,time,runoff);
    // The completed lever pull starts a steady display turn on the audio clock.
    const entry=cueData.electronicEntry?.[songId];
    const elapsed=entry===undefined ? 0 : Math.max(0,time-entry-.58);
    platter.rotation.y=(elapsed%18)*Math.PI*2/18;
    platter.updateWorldMatrix(true,false);

    // Bring both legs inward while keeping the robot's machine-side foot down.
    // The source rig animation is reapplied first; these small offsets do not
    // overwrite its hand targets or crank performance.
    offset(poseBones.thighL,'x',-.12);
    offset(poseBones.thighR,'x',.12);
    offset(poseBones.footL,'x',.12);
    offset(poseBones.footR,'x',-.12);
    if(active) {
      const [beat,origin]=cueData.beats?.[songId]||[.5,0];
      const phase=2*Math.PI*(time-origin)/beat;
      const lift=(1-Math.cos(phase))*.5;
      // The outer foot taps at each beat; the head and torso echo that rhythm.
      offset(poseBones.shinR,'z',.18*lift);
      offset(poseBones.footR,'y',-.022*lift,'position');
      offset(poseBones.footR,'y',.12*lift);
      offset(poseBones.head,'x',.035*Math.cos(phase));
      offset(poseBones.head,'z',.045*Math.sin(phase*.5));
      offset(poseBones.torso,'z',.012*Math.sin(phase*.5));
    }
    updateTechnoLever(songId,time);
  }
  return {rotors,hammers,lanes:lanePlayer.lanes,poseBones,restorePose,update,sourceStrikers,platter,
    get technoState(){return technoState}};
}
