import * as T from 'three';
import {buildReturn, planReturns, placeReturning, waitingPosition} from './marble-return.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const radius = .024;
const rail = {startZ:.635, endZ:.854, startY:2.216, endY:2.075};
const pocketZ = .898, catchZ = 1.068, catchY = 2.082;
const travel = .49, flight = .26;
const clamp = x => Math.max(0, Math.min(1, x));
const ease = x => x*x*(3-2*x);
const mix = T.MathUtils.lerp;
const mat = (color, metalness=0, roughness=.43) => new T.MeshStandardMaterial({color,metalness,roughness});
const wood = mat('#ba8144'), brass = mat('#e4b65c',.48), steel = mat('#8b969e',.52);
const ballMaterial = mat('#a9bbc2',.42,.18);
const v = (y,z) => new T.Vector3(0,y,z);

function mesh(parent,geometry,material,pos) {
  const part = new T.Mesh(geometry,material);
  if(pos) part.position.copy(pos);
  parent.add(part);
  return part;
}
function rodBetween(rod,a,b) {
  rod.position.copy(a).lerp(b,.5);
  const d = b.clone().sub(a);
  rod.scale.y = d.length();
  rod.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());
}
// Make the stationary pieces once per lane and batch by finish.
function housing(root) {
  const pieces = new Map();
  function add(g,m,x,y,z,angle=0) {
    g = g.index ? g.toNonIndexed() : g;
    g.rotateX(angle).translate(x,y,z);
    if(!pieces.has(m)) pieces.set(m,[]);
    pieces.get(m).push(g);
  }
  const box=(w,h,d)=>new T.BoxGeometry(w,h,d);
  const dz=rail.endZ-rail.startZ, dy=rail.startY-rail.endY;
  const tilt=Math.atan2(dy,dz), midY=(rail.startY+rail.endY)/2, midZ=(rail.startZ+rail.endZ)/2;
  const length=Math.hypot(dy,dz);
  add(box(.079,.012,length+.01),wood,0,midY-.006,midZ,tilt);
  for(const side of [-1,1]) {
    add(box(.009,.037,length+.01),wood,side*.035,midY+.013,midZ+.007,tilt);
    add(box(.009,.146,.076),wood,side*.035,rail.startY+.076,rail.startZ);
    add(box(.009,.04,.083),wood,side*.035,rail.endY-.004,pocketZ);
  }
  add(box(.075,.148,.009),wood,0,rail.startY+.076,rail.startZ-.034);
  add(box(.079,.009,.10),wood,0,rail.endY-.064,pocketZ);
  // Hollow, flared bell with a rolled lip and a drain that hides the exit.
  const profile=[[.028,-.146],[.028,-.060],[.032,-.034],[.037,-.003],[.039,0],
    [.039,.003],[.036,.004],[.033,0],[.028,-.034],[.0255,-.060],[.0255,-.146]];
  add(new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),28),brass,0,catchY,catchZ);
  add(box(.013,.03,.67),wood,-.032,1.936,.775);
  add(box(.013,.224,.016),wood,-.032,2.042,.675);
  // Two fixed cheeks carry the hammer axle clear of its swinging rod.
  for(const side of [-1,1]) {
    add(box(.009,.210,.030),wood,side*.031,2.039,.49);
  }
  const axle=new T.CylinderGeometry(.012,.012,.081,16).rotateZ(Math.PI/2);
  add(axle,brass,0,2.14,.49);
  add(box(.012,.077,.020),wood,-.031,rail.endY-.028,pocketZ-.034);
  add(box(.012,.090,.020),wood,-.031,rail.endY-.105,pocketZ-.034);
  for(const [m,geoms] of pieces) {
    mesh(root,mergeGeometries(geoms),m);
    for(const g of geoms)g.dispose();
  }
}

export function makeLane(machine,hammer,index) {
  const root = new T.Group();
  root.name='Marble lane '+(index+1);
  machine.add(root);
  root.position.x=hammer.bar.position.x;
  housing(root);
  const hinge=new T.Group();
  hinge.position.set(0,rail.endY-.014,pocketZ-.034);
  root.add(hinge);
  mesh(hinge,new T.BoxGeometry(.062,.011,.075),brass,v(.008,.034));
  const springPath=Array.from({length:48},(_,i)=>{
    const t=i/47, a=t*Math.PI*8;
    return new T.Vector3(.012*Math.cos(a),t,.012*Math.sin(a));
  });
  const spring=mesh(root,new T.TubeGeometry(new T.CatmullRomCurve3(springPath),50,.0028,5,false),steel,v(rail.endY-.058,pocketZ));
  const link=mesh(root,new T.CylinderGeometry(.0035,.0035,1,8),brass);
  const spheres=[];
  return {root,hammer,hinge,spring,link,spheres,ball() {
    const sphere=mesh(root,new T.SphereGeometry(radius,18,14),ballMaterial);
    // Small inlaid witness mark makes rotation visible on the steel ball.
    mesh(sphere,new T.SphereGeometry(.0047,8,6),brass,new T.Vector3(.014,.014,.014));
    sphere.visible=false;
    spheres.push(sphere);
    return sphere;
  }};
}

function schedule(cues) {
  return Array.from({length:13},(_,i)=>{
    const times=cues.filter(c=>c[1]===i).map(c=>c[0]);

    return times.map((t,j)=>{
      const gap=j+1<times.length?times[j+1]-t:1;
      const reset=Math.min(.106,gap*.49);
      const lead=Math.min(travel,t), end=t+reset*.5+flight;
      return {t,reset,lead,end};
    });
  });
}

function ballPose(ball,delta,event,kicker) {
  const base=rail.endY+radius;
  let y,z,angle=0;
  if(delta<-.04) {
    const u=clamp((delta+event.lead)/(event.lead-.04));
    if(u<.28) {
      const f=u/.28;
      y=rail.startY+radius+.158*(1-f*f); z=rail.startZ;
    } else {
      const f=(u-.28)/.72;
      // Runout levels into the pocket over the final part of the roll.
      const d=f*(.60+.40*f);
      z=mix(rail.startZ,pocketZ,d);
      y=mix(rail.startY,rail.endY,clamp((z-rail.startZ)/(rail.endZ-rail.startZ)))+radius;
      angle=(z-rail.startZ)/radius;
    }
  } else if(delta<=event.reset*.5) {
    z=pocketZ;
    y=base-.034*Math.sin(kicker);
    angle=(pocketZ-rail.startZ)/radius;
  } else {
    const f=clamp((delta-event.reset*.5)/flight);
    const launch=base+.016, end=catchY-.085;
    // Clear the near lip before descending vertically through the bell.
    const across=clamp(f/.66);
    z=mix(pocketZ,catchZ,ease(across));
    y=mix(launch,end,f)+.164*4*f*(1-f);
    angle=(pocketZ-rail.startZ)/radius+f*4;
    
  }
  ball.position.set(0,y,z);
  ball.rotation.x=angle;
}

export function makeLanePlayer(machine,hammers,cues,machineSong='popcorn') {
  const lanes=hammers.map((h,i)=>makeLane(machine,h,i));
  const xs=lanes.map(lane=>lane.root.position.x);
  const route=buildReturn(machine,xs);
  const songs=Object.fromEntries(Object.entries(cues).map(([id,list])=>[id,planReturns(schedule(list),xs)]));
  const lastReturn=Object.fromEntries(Object.entries(songs).map(([id,lanes])=>
    [id,Math.max(...lanes.map(lane=>lane.notes.at(-1)?.ready??0))]));
  function update(id,time,runoff=0) {
    // At a natural song ending, let the last loaded scoops empty and park.
    if(runoff>0)time+=Math.min(runoff,Math.max(0,lastReturn[id]-time));
    route.update(time);
    lanes.forEach((lane,i)=>{
      const {notes,stock}=songs[id][i];
      let lo=0,hi=notes.length;
      while(lo<hi){
        const mid=(lo+hi)>>1;
        if(notes[mid].t-notes[mid].lead<=time)lo=mid+1;
        else hi=mid;
      }
      while(lane.spheres.length<stock)lane.ball();
      let hit=0,kicker=0,windup=0,rebound=0,ring=0;
      lane.spheres.forEach((ball,slot)=>{
        ball.visible=slot<stock;
        if(!ball.visible)return;
        // Each physical marble performs every stock-th note in its lane.
        const next=lo+(slot-lo%stock+stock)%stock;
        const event=notes[next-stock];
        if(!event || time>event.end){
          placeReturning(ball,route,i,event,time,waitingPosition(notes,next,stock,time));
          return;
        }
        const d=time-event.t;
        if(id===machineSong){
          // The mallet lifts as the marble approaches, recoils on its spring
          // and lets the struck bar ring after the linkage releases.
          const before=clamp((d+.13)/.11);
          windup=Math.max(windup,Math.sin(Math.PI*before)**2);
          if(d>=0){
            rebound=Math.max(rebound,Math.exp(-23*d)*Math.sin(Math.PI*clamp(d/.13)));
            ring+=Math.exp(-24*d)*Math.sin(2*Math.PI*19*d);
          }
        }
        const press=d<0?ease(clamp((d+.04)/.04)):1-ease(clamp(d/(event.reset*.45)));
        const kick=d<0?0:Math.max(0,1-Math.abs(d/event.reset-.5)*2);
        const angle=.48*press-.49*kick;
        hit=Math.max(hit,press);
        if(d>=-.04 && d<=event.reset)kicker=angle;
        ballPose(ball,d,event,angle);
      });
      lane.hinge.rotation.x=kicker;
      lane.spring.scale.y=.047-.034*Math.sin(kicker);
      const h=lane.hammer;
      h.pivot.rotation.x=-.34*(1-hit)-.16*windup-.14*rebound;
      h.bar.position.y=h.baseY-.006*hit-.003*ring;
      h.bar.material.emissiveIntensity=(id===machineSong?.12:.38)*hit;
      const pin=v(-.168,.102).applyAxisAngle(new T.Vector3(1,0,0),h.pivot.rotation.x).add(v(2.14,.49));
      const plate=v(.008,.034).applyAxisAngle(new T.Vector3(1,0,0),kicker).add(lane.hinge.position);
      pin.x=.008; plate.x=.018;
      rodBetween(lane.link,pin,plate);
    });
  }
  return {lanes,update};
}
