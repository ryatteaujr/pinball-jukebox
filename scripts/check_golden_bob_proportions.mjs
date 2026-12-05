import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';

registerHooks({resolve(name,context,next){
  if(name==='three')return {url:new URL('../vendor/three.module.js',import.meta.url).href,shortCircuit:true};
  if(name==='three/addons/utils/SkeletonUtils.js')return {url:new URL('../vendor/jsm/utils/SkeletonUtils.js',import.meta.url).href,shortCircuit:true};
  return next(name,context);
}});
const {Box3,Vector3}=await import('three');
const {GLTFLoader}=await import('../vendor/jsm/loaders/GLTFLoader.js');
const {makeSwingDancer}=await import('../swing-dancer.js');
const motion=JSON.parse(readFileSync(new URL('../assets/swing-dancer-motion.json',import.meta.url)));
const bytes=readFileSync(new URL('../assets/entertainer-brooms.glb',import.meta.url));
const {scene}=await new GLTFLoader().parseAsync(
  bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
const dancer=makeSwingDancer(scene,motion);
dancer.at(motion.interval[0]);dancer.actor.updateMatrixWorld(true);
const actor=dancer.actor;
const named=name=>{
  const node=actor.getObjectByName(name);assert(node,'Missing '+name);return node;
};
const bone=prefix=>{
  let found;actor.traverse(node=>{if(node.isBone && node.name.startsWith(prefix) && !found)found=node;});
  assert(found,'Missing bone '+prefix);return found;
};
const bounds=name=>new Box3().setFromObject(named(name));
const pos=prefix=>bone(prefix).getWorldPosition(new Vector3());
const hair=bounds('Golden Bob bob silhouette');
const leftShoe=bounds('Golden Bob dark shoe sole L');
const rightShoe=bounds('Golden Bob dark shoe sole R');
const floor=Math.min(leftShoe.min.y,rightShoe.min.y);
const height=hair.max.y-floor;
const shoulderSpan=Math.abs(pos('upper_armL').x-pos('upper_armR').x);
const hipSpan=Math.abs(pos('upper_legL').x-pos('upper_legR').x);
const bodice=bounds('Golden Bob red bodice');
const waist=bounds('Golden Bob waist mechanics');
const waistband=bounds('Golden Bob gold waistband');
const collar=new Box3(),petals=new Box3();
let rails=false;
actor.traverse(node=>{
  if(node.name==='Golden Bob ivory collar')collar.expandByObject(node);
  if(node.name.startsWith('Golden Bob burgundy skirt petal '))petals.expandByObject(node);
  if(node.name.includes('telescoping petal rail')||node.name.includes('sliding petal root'))rails=true;
});
const ring=named('Golden Bob gold waistband');
const summary={height,shoulderSpanH:shoulderSpan/height,hipSpanH:hipSpan/height,
  shoulderToHip:shoulderSpan/hipSpan,bodiceWidthH:(bodice.max.x-bodice.min.x)/height,
  collarWidthH:(collar.max.x-collar.min.x)/height,
  skirtWidthH:(petals.max.x-petals.min.x)/height,
  skirtHemHeightH:(petals.min.y-floor)/height,
  bodiceBottom:bodice.min.y,waistTop:waist.max.y,skirtTop:waistband.max.y,
  waistRingRadius:ring.geometry.parameters.radius,
  rails};
console.log(JSON.stringify(summary,null,2));
assert(summary.shoulderToHip<1.15,'Shoulders still carry the broom robot proportions');
assert(summary.shoulderSpanH<.18,'Shoulder joints are too wide');
assert(summary.collarWidthH<.15,'Collar still reads as a shoulder yoke');
assert(summary.waistRingRadius<.15,'Skirt ring is detached from the waist');
assert(summary.waistTop>=summary.bodiceBottom,'The waist mechanics leave an open gap below the bodice');
assert(summary.skirtWidthH>=.30 && summary.skirtWidthH<=.34,'Skirt hem is too wide or narrow');
assert(summary.skirtHemHeightH>=.43 && summary.skirtHemHeightH<=.45,'Skirt hem misses mid-thigh');
assert(!rails,'The skirt still has sliding rails');
