import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';

registerHooks({resolve(name,context,next){
  if(name==='three')return {url:new URL('../vendor/three.module.js',import.meta.url).href,shortCircuit:true};
  return next(name,context);
}});
const {AnimationMixer,Line3,Vector3}=await import('three');
const {GLTFLoader}=await import('../vendor/jsm/loaders/GLTFLoader.js');
const data=path=>readFileSync(new URL('../'+path,import.meta.url));
const trio=JSON.parse(data('assets/christmas-score.json'));
const bluegrass=JSON.parse(data('scripts/foggy-cues.json'));
const digits=['thumb','index','middle','ring'];
const vec=()=>new Vector3();

function contactVertices(scene,side){
  // Identify the actual deformed metal vertex at the end of each distal joint.
  return digits.map(name=>{
    const joint=scene.getObjectByName('finger_'+name+'_pad'+side);
    const tip=new Vector3(0,joint.position.length()*.49/.51,0);
    let closest=Infinity,selected;
    scene.traverse(mesh=>{
      if(!mesh.isSkinnedMesh)return;
      const bone=mesh.skeleton.bones.indexOf(joint);
      if(bone<0)return;
      const {skinIndex,skinWeight,position}=mesh.geometry.attributes;
      const local=vec();
      for(let i=0;i<position.count;i++){
        if(skinIndex.getX(i)!==bone || skinWeight.getX(i)<.9999)continue;
        local.fromBufferAttribute(position,i).applyMatrix4(mesh.bindMatrix).applyMatrix4(mesh.skeleton.boneInverses[bone]);
        const distance=local.distanceTo(tip);
        if(distance<closest){closest=distance;selected={mesh,i};}
      }
    });
    assert(closest<.001,'Missing weighted fingertip on '+joint.name+' ('+closest+')');
    return ()=>selected.mesh.localToWorld(selected.mesh.getVertexPosition(selected.i,vec()));
  });
}

function ends(mesh){
  mesh.geometry.computeBoundingBox();
  const box=mesh.geometry.boundingBox,size=box.getSize(vec());
  const axis=['x','y','z'].reduce((a,b)=>size[a]>size[b]?a:b);
  const low=box.getCenter(vec()),high=low.clone();
  low[axis]=box.min[axis];high[axis]=box.max[axis];
  return ()=>new Line3(mesh.localToWorld(low.clone()),mesh.localToWorld(high.clone()));
}

function checkShells(scene,role,pose,duration){
  const guards={piano:{lower:['Padded_bench'],pads:['Piano_case','Ebony_lid']},
    banjo:{left:['Ebony_fingerboard'],right:['Banjo_membrane']},
    guitar:{left:['Dark_fingerboard'],right:['Cherry_guitar','Cream_pickup']},
    bass:{left:['Dark_fingerboard'],right:['Dark_fingerboard','Carved_maple_double_bass']}};
  const checks=[];
  for(const [group,names] of Object.entries(guards[role])){
    const parts=names.map(name=>scene.getObjectByName(name));
    for(const part of parts)part.geometry.computeBoundingBox();
    scene.traverse(mesh=>{
      if(!mesh.isSkinnedMesh)return;
      const vertices=[],skin=mesh.geometry.attributes.skinIndex;
      const pattern={left:/^forearmL/,right:/^forearmR/,lower:/^(pelvis|upper_leg|shin)/,pads:/_pad/}[group];
      for(let i=0;i<skin.count;i++)if(pattern.test(mesh.skeleton.bones[skin.getX(i)].name))vertices.push(i);
      if(vertices.length)checks.push({mesh,vertices,parts});
    });
  }
  const p=vec();
  for(const t of [0,1,8.36,21.8,...Array.from({length:80},(_,i)=>duration*i/80)]){
    pose(t);
    for(const {mesh,vertices,parts} of checks){
      for(const part of parts){
        const toPart=part.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
        const box=part.geometry.boundingBox;
        for(const i of vertices){
          mesh.getVertexPosition(i,p).applyMatrix4(toPart);
          assert(!box.containsPoint(p),role+' intersects '+part.name+' at '+t.toFixed(3));
        }
      }
    }
  }
}

for(const role of ['banjo','guitar','bass','piano']){
  const banjo=role==='banjo',piano=role==='piano',fps=banjo?30:24;
  const bytes=data('assets/'+(banjo?'foggy-banjo':'christmas-'+role)+'.glb');
  const {scene,animations}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
  const mixer=new AnimationMixer(scene),action=mixer.clipAction(animations[0]).play();
  action.paused=true;
  const set=time=>{action.time=time;mixer.update(0);scene.updateMatrixWorld(true);};
  const fingers={L:contactVertices(scene,'L'),R:contactVertices(scene,'R')};
  const strings=[];
  const pattern=banjo?/^Banjo_string_\d+$/:/^String\d*$/;
  scene.traverse(o=>{if(o.isMesh && pattern.test(o.name))strings.push(ends(o));});
  if(!piano)assert.equal(strings.length,{banjo:5,guitar:6,bass:4}[role]);
  const events=banjo?bluegrass.picks.map(([t,p])=>[t,[p]]):trio.parts[role];
  let maximum=0;
  for(const [t,notes] of events){
    set(Math.round(t*fps)/fps);
    if(piano){
      const hand=fingers[Math.min(...notes)<58?'L':'R'].map(f=>f());
      for(const note of notes){
        const key=scene.getObjectByName('Piano_key_'+note);
        key.geometry.computeBoundingBox();
        const box=key.geometry.boundingBox;
        const gap=Math.min(...hand.map(world=>{
          const p=key.worldToLocal(world.clone());
          return Math.hypot(Math.max(0,box.min.x-p.x,p.x-box.max.x),Math.abs(p.y-box.max.y),
                            Math.max(0,box.min.z-p.z,p.z-box.max.z));
        }));
        maximum=Math.max(maximum,gap);
      }
    }else{
      const lines=strings.map(get=>get());
      for(const pads of Object.values(fingers)){
        const nearest=pads.map(get=>{
          const p=get();
          return Math.min(...lines.map(line=>line.closestPointToPoint(p,true,vec()).distanceTo(p)));
        });
        maximum=Math.max(maximum,Math.min(...nearest));
      }
    }
  }
  assert(maximum<.002,role+' missed the playing surface by '+maximum);
  console.log(role,events.length,'note events, maximum fingertip error',maximum.toFixed(6));
  checkShells(scene,role,set,animations[0].duration);
  if(!banjo)continue;
  for(const side of ['L','R']){
    const obj=name=>scene.getObjectByName(name+'_'+side);
    const lower=ends(obj('Boot_pull_cable')),upper=ends(obj('Crank_cable'));
    let gap=0;
    for(let frame=0;frame<Math.floor(animations[0].duration*fps);frame++){
      set(frame/fps);
      const heel=scene.getObjectByName('foot'+side).localToWorld(new Vector3(0,-.107,-.11));
      const guide=obj('Rear_cable_fairlead').getWorldPosition(vec()),pin=obj('Moving_cable_pin').getWorldPosition(vec());
      for(const [line,a,b] of [[lower(),heel,guide],[upper(),guide,pin]]){
        gap=Math.max(gap,Math.min(Math.max(line.start.distanceTo(a),line.end.distanceTo(b)),
                                  Math.max(line.end.distanceTo(a),line.start.distanceTo(b))));
      }
    }
    assert(gap<.003,'Disconnected '+side+' cable: '+gap);
    console.log(side,'maximum cable attachment error',gap.toFixed(6));
  }
}
