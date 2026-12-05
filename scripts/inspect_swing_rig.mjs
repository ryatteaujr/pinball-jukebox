import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';

registerHooks({resolve(name,context,next){
  if(name==='three')return {url:new URL('../vendor/three.module.js',import.meta.url).href,shortCircuit:true};
  if(name==='three/addons/utils/SkeletonUtils.js')return {url:new URL('../vendor/jsm/utils/SkeletonUtils.js',import.meta.url).href,shortCircuit:true};
  return next(name,context);
}});
const {GLTFLoader}=await import('../vendor/jsm/loaders/GLTFLoader.js');
const {Vector3,Quaternion}=await import('three');
const data=readFileSync(new URL('../assets/entertainer-brooms.glb',import.meta.url));
const {scene}=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
const robot=scene.getObjectByName('Broom_player_3');
robot.updateMatrixWorld(true);
console.log('Robot yaw',robot.rotation.y);
robot.traverse(node=>{
  if(!node.isBone)return;
  const p=node.getWorldPosition(new Vector3());
  console.log(node.name,'parent',node.parent?.name,'position',p.toArray().map(x=>+x.toFixed(3)),
    'forward',new Vector3(0,0,1).applyQuaternion(node.getWorldQuaternion(new Quaternion())).toArray());
});
