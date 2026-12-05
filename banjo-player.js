import * as THREE from 'three';

export async function loadBanjoPlayer(load) {
  const {scene:group,animations}=await load('./assets/foggy-banjo.glb?v=playing-contacts1');
  group.name="Foggy Mountain Breakdown";
  group.scale.setScalar(1.13);
  group.traverse(o=>{if(o.isSkinnedMesh)o.frustumCulled=false});
  const mixer=new THREE.AnimationMixer(group);
  const actions=animations.map(clip=>{
    const action=mixer.clipAction(clip);
    action.play();
    action.paused=true;
    return action;
  });
  if(!actions.length)throw new Error('The street performer is missing its animation');
  let previous=-1;
  return {group,at(time){
    if(time===previous)return;
    for(const action of actions)action.time=Math.min(time,action.getClip().duration);
    mixer.update(0);
    previous=time;
  }};
}
