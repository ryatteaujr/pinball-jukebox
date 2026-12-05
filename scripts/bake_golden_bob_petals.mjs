// Resolve the authored petal spring against the actual rigged leg surfaces.
// The resulting eight angles stay baked in swing-dancer-motion.json, so random
// access and timeline seeking produce the same outfit pose every time.
import {readFileSync,writeFileSync} from 'node:fs';
import {registerHooks} from 'node:module';

registerHooks({resolve(name,context,next){
  if(name==='three')return {url:new URL('../vendor/three.module.js',import.meta.url).href,shortCircuit:true};
  if(name==='three/addons/utils/SkeletonUtils.js')return {url:new URL('../vendor/jsm/utils/SkeletonUtils.js',import.meta.url).href,shortCircuit:true};
  return next(name,context);
}});
const {Vector3}=await import('three');
const {GLTFLoader}=await import('../vendor/jsm/loaders/GLTFLoader.js');
const {loadBroomEnsemble}=await import('../broom-ensemble.js');
const motionPath=new URL('../assets/swing-dancer-motion.json',import.meta.url);
const data=JSON.parse(readFileSync(motionPath));
const timing=readFileSync(new URL('../assets/goodman-sync.json',import.meta.url));
globalThis.fetch=async url=>new Response(String(url).includes('swing-dancer-motion.json')?
  JSON.stringify(data):timing);
globalThis.document={createElement:()=>({getContext:()=>({
  createRadialGradient:()=>({addColorStop(){}}),fillRect(){}
})})};
const bytes=readFileSync(new URL('../assets/entertainer-brooms.glb',import.meta.url));
const cast=await loadBroomEnsemble(()=>new GLTFLoader().parseAsync(
  bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),''));
const dancer=cast,actor=cast.group.getObjectByName('Swing dancer robot');
const skirt=actor.getObjectByName('Golden Bob swinging skirt');
const legs=[];
actor.traverse(mesh=>{
  if(mesh.isMesh && /Golden Bob (porcelain thigh|porcelain shin|Mary Jane shoe)/.test(mesh.name))legs.push(mesh);
});
const columns=Object.fromEntries(data.poseColumns.map((name,i)=>[name,i]));
const sample=new Vector3();
function legPoints(){
  const result=[];
  for(const mesh of legs){
    const count=mesh.geometry.attributes.position.count;
    for(let i=0;i<count;i++){
      mesh.getVertexPosition(i,sample);mesh.localToWorld(sample);
      const p=skirt.worldToLocal(sample.clone());
      if(Math.abs(p.x)<.6 && Math.abs(p.z)<.6 && p.y>-.55 && p.y<.55){
        result.push({world:sample.clone(),mesh:mesh.name});
      }
    }
  }
  return result;
}
function crosses(hinge,points,angle){
  hinge.rotation.x=-angle;
  hinge.updateMatrixWorld(true);
  for(const item of points){
    const p=hinge.worldToLocal(item.world.clone());
    if(p.y>.003 || p.y<-.395)continue;
    let v=Math.max(0,Math.min(1,-p.y/.335));
    for(let n=0;n<2;n++){
      const r=.132+.175*(1-Math.exp(-5*v))/(1-Math.exp(-5));
      const width=.42+.07*Math.max(0,Math.min(1,(v-.08)/.22));
      const lateral=Math.asin(Math.max(-1,Math.min(1,p.x/r)))/width;
      const y=-.32*v-.025*v**5*(1-lateral*lateral);
      const slope=-.32-.125*v**4*(1-lateral*lateral);
      v=Math.max(0,Math.min(1,v-(y-p.y)/slope));
    }
    const radius=.132+.175*(1-Math.exp(-5*v))/(1-Math.exp(-5));
    const theta=Math.asin(Math.max(-1,Math.min(1,p.x/radius)));
    const width=.42+.07*Math.max(0,Math.min(1,(v-.08)/.22));
    if(Math.abs(theta)>width+.02)continue;
    const surface=radius*Math.cos(theta)-.132;
    if(Math.abs(p.z-surface)<.006)return {mesh:item.mesh,point:p.toArray(),surface};
  }
  return null;
}
let raised=0,unresolved=0,maxAngle=0;
const unresolvedDetails=[];
function findClear(hinge,points,initial){
  if(!crosses(hinge,points,initial))return initial;
  for(let candidate=initial+.025;candidate<=1.61;candidate+=.025){
    if(!crosses(hinge,points,candidate))return Math.min(1.6,candidate);
  }
  for(let candidate=initial-.025;candidate>=0;candidate-=.025){
    if(!crosses(hinge,points,candidate))return Math.max(0,candidate);
  }
  return null;
}
for(let frame=0;frame<data.frames.length;frame++){
  const t=data.frames[frame][columns.time];
  dancer.at(data.interval[0]+t);actor.updateMatrixWorld(true);
  const points=legPoints(),angles=Array.from({length:8},(_,i)=>data.frames[frame][columns['petal'+i]]);
  for(let pass=0;pass<2;pass++){
    for(let panel=0;panel<8;panel++){
      const hinge=skirt.petals[panel],initial=angles[panel];
      if(!crosses(hinge,points,initial))continue;
      const clear=findClear(hinge,points,initial);
      if(clear===null){unresolved++;if(unresolvedDetails.length<15)unresolvedDetails.push({t,panel,initial,atLimit:crosses(hinge,points,1.6)});continue;}
      angles[panel]=clear;raised++;
      for(const neighbor of [(panel+7)%8,(panel+1)%8]){
        angles[neighbor]=Math.max(angles[neighbor],initial+(angles[panel]-initial)*.5);
      }
    }
  }
  for(let i=0;i<8;i++){
    data.frames[frame][columns['petal'+i]]=+angles[i].toFixed(5);
    maxAngle=Math.max(maxAngle,angles[i]);
  }
}
// Bridge brief dips between clearance peaks, then ease the anticipation and
// release. Keep each required key as a lower bound for the final surface solve.
for(let panel=0;panel<8;panel++){
  const col=columns['petal'+panel],angles=data.frames.map(row=>row[col]);
  const span=12;
  const peaks=angles.map((_,i)=>Math.max(...angles.slice(Math.max(0,i-span),i+span+1)));
  const closed=angles.map((_,i)=>Math.min(...peaks.slice(Math.max(0,i-span),i+span+1)));
  for(let i=0;i<angles.length;i++){
    let envelope=closed[i];
    for(let j=Math.max(0,i-10);j<=Math.min(angles.length-1,i+10);j++){
      const u=Math.abs(j-i)/10,weight=1-u*u*(3-2*u);
      envelope=Math.max(envelope,.09+(closed[j]-.09)*weight);
    }
    const entry=Math.min(1,i/span);
    const eased=angles[i]+(envelope-angles[i])*entry*entry*(3-2*entry);
    data.frames[i][col]=+eased.toFixed(5);
  }
}
// The clip is sampled at 60 fps, so every display-rate pose has a keyed
// clearance solve. Recheck all keys after neighboring petals have lifted.
for(let pass=0;pass<4;pass++){
  let adjusted=0;
  for(let frame=0;frame<data.frames.length;frame++){
    const t=data.frames[frame][columns.time];
    dancer.at(data.interval[0]+t);actor.updateMatrixWorld(true);
    const points=legPoints();
    for(let panel=0;panel<8;panel++){
      const col=columns['petal'+panel],initial=data.frames[frame][col];
      if(!crosses(skirt.petals[panel],points,initial))continue;
      const clear=findClear(skirt.petals[panel],points,initial);
      if(clear!==null){data.frames[frame][col]=+clear.toFixed(5);adjusted++;}
    }
  }
  raised+=adjusted;
  if(!adjusted)break;
}
let residual=0;
for(let frame=0;frame<data.frames.length;frame++){
  const t=data.frames[frame][columns.time];
  dancer.at(data.interval[0]+t);actor.updateMatrixWorld(true);
  const points=legPoints();
  for(let panel=0;panel<8;panel++){
    const angle=data.frames[frame][columns['petal'+panel]];
    if(crosses(skirt.petals[panel],points,angle)){
      residual++;
      if(unresolvedDetails.length<15)unresolvedDetails.push({t,panel,angle});
    }
  }
}
unresolved+=residual;
writeFileSync(motionPath,JSON.stringify(data)+'\n');
console.log(`Baked petal clearance: ${raised} lifts, ${unresolved} unresolved samples, maximum ${(maxAngle*180/Math.PI).toFixed(1)} degrees`,JSON.stringify(unresolvedDetails));
if(unresolved)process.exitCode=1;
