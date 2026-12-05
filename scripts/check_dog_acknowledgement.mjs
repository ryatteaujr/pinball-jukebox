import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';

registerHooks({resolve(name,context,next){
  if(name==='three')return {url:new URL('../vendor/three.module.js',import.meta.url).href,shortCircuit:true};
  return next(name,context);
}});
const {AnimationMixer,LoopOnce,Vector3,Quaternion}=await import('three');
const {GLTFLoader}=await import('../vendor/jsm/loaders/GLTFLoader.js');
const {loadChristmasTrio}=await import('../christmas-trio.js');
const score=JSON.parse(readFileSync(new URL('../assets/christmas-score.json',import.meta.url)));
const dogs=[];
for(const [name,x,yaw,z] of [['yorkie',-.30,.22,1.12],['louie',.445,-.09,1.08]]){
  const bytes=readFileSync(new URL('../assets/christmas-'+name+'.glb',import.meta.url));
  const {scene,animations}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
  assert.equal(animations.length,1,name+' animation');
  assert(animations[0].duration>score.duration+2.2,name+' needs a silent coda');
  scene.position.set(x,.069,z);
  scene.rotation.y=yaw;
  const head=scene.getObjectByName('Head');
  assert(head?.isBone,name+' head bone');
  const mixer=new AnimationMixer(scene);
  const action=mixer.clipAction(animations[0]);
  action.setLoop(LoopOnce,1);
  action.clampWhenFinished=true;
  action.play();
  dogs.push({name,scene,head,mixer});
}
function sample(time){
  for(const dog of dogs){dog.mixer.setTime(time);dog.scene.updateMatrixWorld(true)}
  return dogs.map((dog,i)=>{
    const other=dogs[1-i];
    const toward=other.head.getWorldPosition(new Vector3()).sub(dog.head.getWorldPosition(new Vector3()));
    toward.y=0;toward.normalize();
    // The dog's muzzle points along local -Y in the Blender rig.
    const facing=new Vector3(0,-1,0).applyQuaternion(dog.head.getWorldQuaternion(new Quaternion()));
    facing.y=0;facing.normalize();
    return {name:dog.name,focus:facing.dot(toward),pitch:dog.head.rotation.x,yaw:dog.head.rotation.z};
  });
}
const atEnd=sample(score.duration);
const looked=sample(score.duration+.75);
const louieNod=sample(score.duration+1.17);
const yorkieNod=sample(score.duration+1.55);
const settled=sample(score.duration+2.25);
for(let i=0;i<2;i++){
  assert(looked[i].focus>.85,looked[i].name+' should look toward the other dog');
  assert(looked[i].focus>atEnd[i].focus+.5,looked[i].name+' should turn after the song');
  assert(settled[i].focus>.85,looked[i].name+' should hold the shared look');
}
assert(louieNod[1].pitch>.08 && Math.abs(louieNod[0].pitch)<.02,'Louie nods first');
assert(yorkieNod[0].pitch>.08 && Math.abs(yorkieNod[1].pitch)<.02,'Yorkie nods back');
const trio=await loadChristmasTrio(async url=>{
  const bytes=readFileSync(new URL('../'+url.replace(/^\.\//,'').split('?')[0],import.meta.url));
  return new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
});
trio.at(score.duration);
trio.group.updateMatrixWorld(true);
const headCoats=['yorkie','louie'].map(name=>{
  const actor=trio.group.getObjectByName(name);
  const head=actor.getObjectByName('Head');
  const pivot=head.getWorldPosition(new Vector3());
  let selected,farthest=0;
  actor.traverse(mesh=>{
    if(!mesh.isSkinnedMesh)return;
    const bone=mesh.skeleton.bones.findIndex(b=>b.name==='Head');
    const {skinIndex,skinWeight}=mesh.geometry.attributes;
    for(let i=0;i<skinIndex.count;i++){
      if(skinIndex.getX(i)!==bone || skinWeight.getX(i)<=.99)continue;
      const distance=mesh.localToWorld(mesh.getVertexPosition(i,new Vector3())).distanceTo(pivot);
      if(distance>farthest){farthest=distance;selected={mesh,vertex:i}}
    }
  });
  assert(selected,name+' needs a skinned head');
  return selected;
});
const headSurface=({mesh,vertex})=>mesh.localToWorld(mesh.getVertexPosition(vertex,new Vector3()));
const beforeCoat=headCoats.map(headSurface);
trio.at(score.duration+2.25);
const stageDogs=['yorkie','louie'].map(name=>trio.group.getObjectByName(name).getObjectByName('Head'));
trio.group.updateMatrixWorld(true);
for(let i=0;i<2;i++){
  assert(headSurface(headCoats[i]).distanceTo(beforeCoat[i])>.08,'Visible '+headCoats[i].mesh.name+' should turn');
  const toward=stageDogs[1-i].getWorldPosition(new Vector3()).sub(stageDogs[i].getWorldPosition(new Vector3()));
  toward.y=0;toward.normalize();
  const facing=new Vector3(0,-1,0).applyQuaternion(stageDogs[i].getWorldQuaternion(new Quaternion()));
  facing.y=0;facing.normalize();
  assert(facing.dot(toward)>.85,'Jukebox stage should hold the mutual look');
}
console.log('Both dogs turn toward each other after '+score.duration.toFixed(2)+'s; Louie nods, Yorkie responds, and both hold the look.');
