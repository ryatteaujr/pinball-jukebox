import * as THREE from 'three';
import {cueAt,makeBroomStrokes} from './broom-strokes.js?v=side-grip1';
import {makePopcornStage,deckBottom,deckTop,deckRadius} from './popcorn-stage.js';
import {makeSwingDancer} from './swing-dancer.js?v=paired-pads2';

const castScale=.85, stageWidth=1.74;
export const broomStageRadius=deckRadius*stageWidth*castScale;

async function loadTiming(){
  const response=await fetch(new URL('./assets/goodman-sync.json?v=drum2',import.meta.url));
  if(!response.ok)throw new Error('Could not load the broom choreography timing');
  return response.json();
}

// Cubic phrase timing keeps the stride speed continuous between formation marks.
function walkPose(section,time){
  const i=Math.max(0,Math.min(section.length-2,cueAt(section,time)));
  const [start,a,ma]=section[i], [end,b,mb]=section[i+1];
  const dt=end-start, u=THREE.MathUtils.clamp((time-start)/dt,0,1);
  return THREE.MathUtils.lerp(a,b,u*u*(3-2*u))+
    dt*u*(1-u)*((1-u)*ma-u*mb);
}

export async function loadBroomEnsemble(load) {
  const [{scene:cast,animations},{knots,formation,smashes},danceMotion]=await Promise.all([
    load('./assets/entertainer-brooms.glb?v=broom-exchanges3'),loadTiming(),
    fetch(new URL('./assets/swing-dancer-motion.json?v=swing-dancer21',import.meta.url))
      .then(response=>{if(!response.ok)throw new Error('Could not load the swing dancer motion');return response.json()})
  ]);
  const group=new THREE.Group();
  group.name='STOMP London · broom ensemble';
  group.scale.setScalar(castScale);
  group.position.y=-deckBottom*castScale;

  const stage=makePopcornStage();
  stage.name='Broom ensemble stage';
  stage.scale.set(stageWidth,1,1.11);
  cast.position.y=deckTop;
  cast.position.z=-.09;
  cast.traverse(part=>{
    if(part.isMesh)part.castShadow=true;
    if(part.isSkinnedMesh)part.frustumCulled=false;
  });
  group.add(stage,cast);
  const dancer=makeSwingDancer(cast,danceMotion);
  const mixer=new THREE.AnimationMixer(cast);
  function poseAction(clip){
    const action=mixer.clipAction(clip).setLoop(THREE.LoopOnce,1).play();
    action.paused=true;
    return action;
  }
  const pairs=animations.map(clip=>{
    const transition=new THREE.AnimationClip(clip.name+' transition',clip.duration,clip.tracks);
    return [poseAction(clip),poseAction(transition)];
  });
  const strokes=makeBroomStrokes(cast,knots,time=>{
    for(const [main,tail] of pairs){
      main.time=time; main.setEffectiveWeight(1); tail.setEffectiveWeight(0);
    }
    mixer.update(0);
  });
  const starts=formation.map(section=>section[0]);
  const finalPose=smashes[1]+.095;
  let previous=-1;
  return {group,at(time){
    const pictureTime=Math.min(time,finalPose);
    if(pictureTime===previous)return;
    strokes.restore();
    const i=Math.max(0,cueAt(starts,pictureTime)), start=starts[i][0];
    const walk=walkPose(formation[i],pictureTime);
    const elapsed=pictureTime-start;
    const blend=i===0?1:THREE.MathUtils.smoothstep(elapsed,0,.28);
    for(const [main,tail] of pairs){
      main.time=walk;
      main.setEffectiveWeight(blend);
      tail.setEffectiveWeight(1-blend);
      if(blend<1){
        const [,last,speed]=formation[i-1].at(-1);
        tail.time=last+elapsed*speed;
      }
    }
    mixer.update(0);
    strokes.at(pictureTime,walk);
    dancer.at(pictureTime);
    previous=pictureTime;
  }};
}
