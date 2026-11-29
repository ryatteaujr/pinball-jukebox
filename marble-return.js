import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// Positions are ball centers in the machine GLB's coordinate system.
const towerX=-.75, frontZ=1.24, turn=.082, bottom=1.39, top=2.61;
const crownZ=frontZ-turn, crownY=top+turn;
const height=top-bottom, halfTurn=Math.PI*turn;
const perimeter=2*(height+halfTurn), speed=1.04, cupCount=28;
const pitchTime=perimeter/(speed*cupCount), ascent=(height+halfTurn/2)/speed;
const feedZ=.635, feedY=2.398, spacing=.052;
const drainTime=.42, branchTime=.65;
const V=(x,y,z)=>new T.Vector3(x,y,z);
const clamp=T.MathUtils.clamp, lerp=T.MathUtils.lerp;
const railY=x=>bottom+.12*(x-towerX);
const headerY=x=>crownY-.105*(x-towerX);
const branchY=(x,z)=>lerp(feedY,headerY(x),(z-feedZ)/(crownZ-feedZ));
const wrap=(d)=>T.MathUtils.euclideanModulo(d,perimeter);

function carrier(distance,out) {
  let d=wrap(distance);
  if(d<height)return out.set(towerX,bottom+d,frontZ);
  d-=height;
  if(d<halfTurn)return out.set(towerX,top+turn*Math.sin(d/turn),crownZ+turn*Math.cos(d/turn));
  d-=halfTurn;
  if(d<height)return out.set(towerX,top-d,frontZ-2*turn);
  const a=(d-height)/turn;
  return out.set(towerX,bottom-turn*Math.sin(a),crownZ-turn*Math.cos(a));
}

function drain(x) {
  return new T.CatmullRomCurve3([V(x,1.997,1.068),V(x,1.91,1.068),
    V(x,railY(x)+.13,1.112),V(x,railY(x)+.027,1.19),V(x,railY(x),frontZ)]);
}

export function buildReturn(machine,xs) {
  const brass=new T.MeshStandardMaterial({color:0xcda864,metalness:.45,roughness:.32});
  const dark=new T.MeshStandardMaterial({color:0x71533a,roughness:.53});
  const solids=[];
  function wire(points,r) {
    const path=new T.CatmullRomCurve3(points);
    solids.push(new T.TubeGeometry(path,Math.max(8,points.length*2),r,7,false));
  }
  function rails(points,dx,dz) {
    for(const sign of [-1,1]) wire(points.map(p=>V(p.x+sign*dx,p.y-.020,p.z+sign*dz)),.005);
  }
  const last=xs.at(-1);
  rails([V(towerX, bottom,frontZ),V(last,railY(last),frontZ)],0,.017);
  rails([V(towerX,crownY,crownZ),V(last,headerY(last),crownZ)],0,.017);
  const drains=xs.map(drain);
  xs.forEach((x,i)=>{
    rails(drains[i].getPoints(18),.017,0);
    rails([V(x,headerY(x),crownZ),V(x,feedY,feedZ)],.017,0);
  });
  const loop=Array.from({length:121},(_,i)=>carrier(perimeter*i/120,V(0,0,0)));
  for(const side of [-1,1])wire(loop.map(p=>V(p.x+.040*side,p.y-.023,p.z)),.009);
  const root=new T.Group();root.name='Shared marble return and bucket elevator';machine.add(root);
  root.add(new T.Mesh(mergeGeometries(solids),brass));solids.forEach(g=>g.dispose());
  for(const y of [bottom,top]) {
    const drum=new T.Mesh(new T.CylinderGeometry(turn-.015,turn-.015,.068,24),dark);
    drum.rotation.z=Math.PI/2;drum.position.set(towerX,y-.023,crownZ);root.add(drum);
  }
  const upright=new T.Mesh(new T.BoxGeometry(.021,height,.034),dark);
  upright.position.set(towerX-.05,(bottom+top)/2,crownZ);root.add(upright);
  const cupGeometry=new T.LatheGeometry([[.012,-.025],[.025,-.019],[.033,-.005],[.029,-.005],[.021,-.016],[.008,-.022]].map(p=>new T.Vector2(...p)),14);
  const cups=new T.InstancedMesh(cupGeometry,brass,cupCount);cups.frustumCulled=false;root.add(cups);
  const p=new T.Vector3(),matrix=new T.Matrix4();
  function update(time) {
    for(let i=0;i<cupCount;i++){
      carrier(time*speed+i*perimeter/cupCount,p);matrix.makeTranslation(p.x,p.y,p.z);cups.setMatrixAt(i,matrix);
    }
    cups.instanceMatrix.needsUpdate=true;
  }
  return {xs,drains,update};
}

// Reserve an actual passing scoop at the foot of the shared elevator. A
// busy feed lane starts with enough stock to cover its longest round trip.
export function planReturns(notesByLane,xs) {
  const events=notesByLane.flatMap((notes,i)=>notes.map(e=>{
    const run=(xs[i]-towerX)/1.65;
    return {e,run,earliest:e.end+drainTime+run};
  })).sort((a,b)=>a.earliest-b.earliest);
  let lastCup=-1;
  for(const {e,run,earliest} of events){
    lastCup=Math.max(lastCup+1,Math.ceil(earliest/pitchTime));
    e.pickup=lastCup*pitchTime;e.merge=e.pickup-run;e.unload=e.pickup+ascent;
    e.branch=e.unload+run;e.ready=e.branch+branchTime;
  }
  return notesByLane.map(notes=>{
    let first=0,stock=0;
    notes.forEach((e,i)=>{
      while(first<i && notes[first].ready<=e.t-e.lead)first++;
      stock=Math.max(stock,i-first+1);
    });
    return {notes,stock};
  });
}

export function placeReturning(ball,route,i,e,time,queueZ) {
  const x=route.xs[i],p=ball.position;
  if(e && time<e.merge) {
    const u=clamp((time-e.end)/(e.merge-e.end),0,1);
    route.drains[i].getPointAt(u,p);
  } else if(e && time<e.pickup) {
    const a=lerp(x,towerX,(time-e.merge)/(e.pickup-e.merge));p.set(a,railY(a),frontZ);
  } else if(e && time<e.unload) {
    carrier((time-e.pickup)*speed,p);
  } else if(e && time<e.branch){
    const a=lerp(towerX,x,(time-e.unload)/(e.branch-e.unload));p.set(a,headerY(a),crownZ);
  } else {
    const rolling=e?lerp(crownZ,feedZ,clamp((time-e.branch)/branchTime,0,1)):feedZ;
    const z=Math.max(rolling,queueZ);
    p.set(x,branchY(x,z),z);
  }
  p.x-=x; // Ball meshes retain their original lane parent.
  ball.rotation.x=(p.z-p.y+p.x)/.024;
}

export function waitingPosition(notes,nextIndex,stock,time) {
  let depth=0;
  for(let j=Math.max(0,nextIndex-stock+1);j<nextIndex;j++){
    const gate=notes[j];
    depth+=gate?clamp(1+(gate.t-gate.lead-time)/.085,0,1):1;
  }
  return feedZ+spacing*depth;
}

