import * as THREE from 'three';

const up=new THREE.Vector3(0,1,0);
const clamp=THREE.MathUtils.clamp;
const floorHold=.095;

// Last entry whose start time is at or before the audio clock.
export function cueAt(entries,time){
  let lo=0,hi=entries.length;
  while(lo<hi){
    const mid=(lo+hi)>>>1;
    if(entries[mid][0]<=time)lo=mid+1;
    else hi=mid;
  }
  return lo-1;
}

function strokeHeight(cues,time){
  const i=cueAt(cues,time);
  if(i===cues.length-1)return 0;
  const [hit,,height]=cues[i+1];
  if(i<0){
    // A quiet preparatory sweep during the lead-in, then a lift into the first drum.
    if(time<hit-.55)return .13+.08*Math.sin(time*3.7);
    const start=.13+.08*Math.sin((hit-.55)*3.7);
    if(time<hit-.12)return THREE.MathUtils.lerp(start,height,THREE.MathUtils.smoothstep(time,hit-.55,hit-.12));
    return height*clamp((hit-time)/.12,0,1);
  }
  const lift=cues[i][0]+floorHold;
  if(time<=lift)return 0;
  const available=hit-lift;
  // Fast doubles get wrist taps. Wider gaps allow the whole broom overhead.
  const peak=Math.min(height,available*(height>2?9:4.9));
  const drop=Math.min(height>2?.155:.084,available*.48);
  if(time<hit-drop)return peak*THREE.MathUtils.smoothstep(time,lift,hit-drop);
  // Finite speed into the floor makes the instant of contact distinct.
  const remaining=(hit-time)/drop;
  return peak*remaining*(2-remaining);
}

// Two rigid links preserve limb lengths while a foot plants or a palm grips.
export function limbSolver(root,middle,end){
  const origin=new THREE.Vector3(),joint=origin.clone(),tip=origin.clone(),target=origin.clone();
  const axis=origin.clone(),bend=origin.clone(),wantedJoint=origin.clone(),from=origin.clone(),to=origin.clone();
  const delta=new THREE.Quaternion(),parent=delta.clone(),world=delta.clone(),rotation=delta.clone();
  const bones=[root,middle,end],original=bones.map(()=>new THREE.Quaternion());
  function aim(bone,child,desired){
    bone.getWorldPosition(from);
    to.copy(desired).sub(from).normalize();
    child.getWorldPosition(tip);
    from.subVectors(tip,from).normalize();
    delta.setFromUnitVectors(from,to);
    bone.getWorldQuaternion(world).premultiply(delta);
    bone.parent.getWorldQuaternion(parent).invert();
    bone.quaternion.multiplyQuaternions(parent,world);
  }
  return {
    capture(){
      bones.forEach((n,i)=>original[i].copy(n.quaternion));
      end.getWorldPosition(target);end.getWorldQuaternion(rotation);
    },
    place(goal=target,orientation=rotation,pole=null){
      root.getWorldPosition(origin);middle.getWorldPosition(joint);end.getWorldPosition(tip);
      const first=origin.distanceTo(joint),second=joint.distanceTo(tip);
      axis.subVectors(goal,origin);
      const distance=clamp(axis.length(),Math.abs(first-second)+.00001,first+second-.00001);
      axis.normalize();
      if(pole)bend.copy(pole);
      else bend.subVectors(joint,origin);
      bend.addScaledVector(axis,-bend.dot(axis)).normalize();
      const along=(first*first+distance*distance-second*second)/(2*distance);
      wantedJoint.copy(origin).addScaledVector(axis,along)
        .addScaledVector(bend,Math.sqrt(Math.max(0,first*first-along*along)));
      aim(root,middle,wantedJoint);
      aim(middle,end,goal);
      end.parent.getWorldQuaternion(parent).invert();
      end.quaternion.multiplyQuaternions(parent,orientation);
    },
    restore(){bones.forEach((n,i)=>n.quaternion.copy(original[i]));}
  };
}

// The shaft swings in a vertical plane outside the chest, tangent to the
// player's front shoulder. Turn the original palm frames with the pole, then
// solve the elbows to reach those grips while leaving the torso in its pose.
function sideGrip(actor,brush,handle,arms,lead){
  const axis=new THREE.Vector3(),socket=axis.clone(),center=axis.clone(),anchor=axis.clone();
  const offset=axis.clone(),point=axis.clone(),pole=axis.clone(),direction=axis.clone();
  const turn=new THREE.Quaternion(),actorRotation=turn.clone(),worldTurn=turn.clone();
  const tilt=turn.clone(),shaftRotation=turn.clone(),inverse=turn.clone();

  const localPoint=(node,out)=>actor.worldToLocal(node.getWorldPosition(out));
  return ()=>{
    actor.getWorldQuaternion(actorRotation);
    localPoint(handle,socket);
    point.set(0,1,0);
    actor.worldToLocal(handle.localToWorld(point));
    axis.subVectors(point,socket).normalize();
    center.set(0,0,0);anchor.set(0,0,0);
    for(const arm of arms){
      localPoint(arm.hand,arm.goal);center.addScaledVector(arm.goal,.5);
      localPoint(arm.shoulder,arm.origin);anchor.addScaledVector(arm.origin,.5);
      arm.hand.getWorldQuaternion(arm.rotation);
    }
    const gripDistance=point.subVectors(center,socket).dot(axis);
    center.copy(socket).addScaledVector(axis,gripDistance);
    const high=THREE.MathUtils.smoothstep(brush.position.y,.60,1.35);
    const tangentAngle=lead*(2.37+.32*high);
    turn.setFromAxisAngle(up,tangentAngle-Math.atan2(axis.x,axis.z));
    axis.applyQuaternion(turn);
    // A steeper planted pole keeps the brush head inside the deck while
    // both grips stay outside the shoulder. The bristles remain flat.
    direction.copy(axis).lerp(up,.39*(1-THREE.MathUtils.smoothstep(brush.position.y,0,1))).normalize();
    tilt.setFromUnitVectors(axis,direction);
    turn.premultiply(tilt);
    anchor.x+=lead*(.17+.065*high);anchor.z+=.42-.035*high;
    anchor.y=socket.y+gripDistance*direction.y;
    offset.copy(anchor).sub(point.copy(center).applyQuaternion(turn));
    shaftRotation.multiplyQuaternions(brush.quaternion,handle.quaternion).premultiply(turn);
    // Turn the shaft at its socket, independently of the bristle block.
    brush.position.add(point.copy(socket).applyQuaternion(turn).add(offset).sub(socket));
    handle.quaternion.copy(brush.quaternion).invert().multiply(shaftRotation);
    worldTurn.copy(actorRotation).multiply(turn).multiply(inverse.copy(actorRotation).invert());
    for(const arm of arms){
      arm.goal.applyQuaternion(turn).add(offset);
      actor.localToWorld(arm.goal);
      arm.rotation.premultiply(worldTurn);
      pole.set(arm.side*.58,-.78,.12).applyQuaternion(actorRotation);
      arm.solver.place(arm.goal,arm.rotation,pole);
    }
  };
}

function dancer(actor,lead){
  const find=prefix=>{
    let node;
    actor.traverse(n=>{if(n.name.startsWith(prefix))node=n;});
    if(!node)throw new Error('Missing broom dancer part '+prefix);
    return node;
  };
  const rig=find('Robot_Performer_Rig'),brush=find('Brush_carrier');
  const nodes=[rig,brush,find('Handle_pivot'),find('torso_ctrl'),find('head')];
  const legs=[],arms=[];
  for(const side of ['L','R']){
    const shoulder=find('upper_arm'+side),elbow=find('forearm'+side),hand=find('hand'+side);
    nodes.push(shoulder,elbow,hand);
    arms.push({shoulder,hand,side:side==='L'?-1:1,goal:new THREE.Vector3(),origin:new THREE.Vector3(),
      rotation:new THREE.Quaternion(),solver:limbSolver(shoulder,elbow,hand)});
    legs.push(limbSolver(find('upper_leg'+side),find('shin'+side),find('foot'+side)));
  }
  const poseGrip=sideGrip(actor,brush,find('Handle_pivot'),arms,lead);
  const poses=[],yaw=new THREE.Quaternion(),walkShift=new THREE.Vector3();
  const originalPosition=new THREE.Vector3(),originalRotation=new THREE.Quaternion();
  let posed=false;
  return {
    sample(){
      poses.push({height:brush.position.y,
        positions:nodes.map(n=>n.position.clone()), rotations:nodes.map(n=>n.quaternion.clone())});
    },
    restore(){
      if(!posed)return;
      rig.position.copy(originalPosition);rig.quaternion.copy(originalRotation);
      legs.forEach(leg=>leg.restore());
    },
    strike(height,sweep){
      legs.forEach(leg=>leg.capture());
      originalPosition.copy(rig.position);originalRotation.copy(rig.quaternion);
      let k=1;
      while(k<poses.length-1 && height>poses[k].height)k++;
      const a=poses[k-1],b=poses[k];
      const mix=clamp((height-a.height)/(b.height-a.height),0,1);
      for(let i=0;i<nodes.length;i++){
        nodes[i].position.lerpVectors(a.positions[i],b.positions[i],mix);
        nodes[i].quaternion.slerpQuaternions(a.rotations[i],b.rotations[i],mix);
      }
      poseGrip();
      // Move both hands and the rigid handle together through the lateral sweep.
      yaw.setFromAxisAngle(up,sweep-actor.rotation.y);
      walkShift.subVectors(originalPosition,rig.position);walkShift.y=0;
      for(const node of [rig,brush]){
        node.position.applyQuaternion(yaw).add(walkShift);
        node.quaternion.premultiply(yaw);
      }
      legs.forEach(leg=>leg.place());
      posed=true;
    }
  };
}

export function makeBroomStrokes(cast,knots,sampleClip){
  const actors=Array.from({length:5},(_,i)=>cast.getObjectByName('Broom_player_'+(i+1)));
  const players=actors.map((actor,i)=>dancer(actor,i%2===0?-1:1));
  // Sample the original two-handed stroke in height order, including its overhead arc.
  for(const frame of [144,143,142,141,1664,1663,1662,1658]){
    sampleClip(frame/24);
    players.forEach(player=>player.sample());
  }
  const parts=players.map((_,i)=>knots.filter(k=>k[1] & (1<<i)));
  const stageMarks=new Float64Array(actors.length);
  let placed=false;
  return {
    restore(){
      players.forEach((player,i)=>{
        player.restore();
        if(placed)actors[i].position.x=stageMarks[i];
      });
    },
    at(time,walk){
      // Give the side grips shoulder room as the five dancers close ranks.
      const gather=THREE.MathUtils.smoothstep(walk,60,67.55)*(1-THREE.MathUtils.smoothstep(walk,72.1,76.8));
      actors.forEach((actor,i)=>{
        stageMarks[i]=actor.position.x;
        actor.position.x*=1+.12*gather;
      });
      placed=true;
      players.forEach((player,i)=>{
        const height=strokeHeight(parts[i],time);
        const sweep=.17*Math.sin(walk*3.0+i*.55+Math.min(time,3.6)*1.6);
        // Keep the broom facing the audience through the cross-step and
        // turn it slightly away from a partner passing in the forward lane.
        const mark=actors[i].position;
        let clearanceTurn=0;
        for(const other of actors){
          const ahead=other.position.z-mark.z;
          if(ahead<=0 || ahead>=1.7)continue;
          const across=mark.x-other.position.x;
          const proximity=Math.min(1,ahead/.4)*(1-ahead/1.7)*Math.max(0,1-Math.abs(across)/1.65);
          clearanceTurn+=.60*Math.tanh(across*4)*proximity;
        }
        player.strike(height,sweep+clearanceTurn);
      });
    }
  };
}
