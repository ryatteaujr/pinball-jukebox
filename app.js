import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {JukeboxAudio,SONGS} from './audio.js?v=song-order2';
import {loadBroomEnsemble,broomStageRadius} from './broom-ensemble.js?v=side-grip1';
import {createPerformanceMotion} from './motion.js?v=astro-crank1';
import {makePopcornStage,popcornCameraDistance,showScale,deckBottom,closePerformanceLoop,returnStroke} from './popcorn-stage.js';
import {loadBanjoPlayer} from './banjo-player.js?v=playing-contacts1';
import {applyCabinetFinish, indicatorColor} from './performer-finish.js';
import {loadChristmasTrio} from './christmas-trio.js?v=playing-contacts1';

const $=s=>document.querySelector(s);
const canvas=$('#viewport'),status=$('#modelStatus'),volume=$('#volume');
const scene=new THREE.Scene();
const camera=new THREE.PerspectiveCamera(35,1,.1,100);
const renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.15;
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFShadowMap;
scene.add(new THREE.HemisphereLight(0xc9eef4,0x71513b,1.15));
const key=new THREE.DirectionalLight(0xfff4e6,1.9);key.position.set(-3,8,7);key.castShadow=true;key.shadow.mapSize.set(1024,1024);scene.add(key);
const rim=new THREE.DirectionalLight(0x9cdde3,1.05);rim.position.set(3,5,-6);scene.add(rim);
// Short contact shadows ground the live geometry on the photographed platter.
function groundContacts(machine,robot,platter,soles) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=64;
  const ctx=canvas.getContext('2d'), gradient=ctx.createRadialGradient(32,32,0,32,32,32);
  gradient.addColorStop(0,'rgba(12,9,7,.75)');
  gradient.addColorStop(.38,'rgba(12,9,7,.44)');
  gradient.addColorStop(1,'rgba(12,9,7,0)');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,64,64);
  const material=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(canvas),transparent:true,depthWrite:false});
  const patch=new THREE.PlaneGeometry(1,1);
  const legs=machine.children.filter(o=>o.name.startsWith('Stand_leg_'));
  const sole=legs.length?new THREE.Box3().setFromObject(legs[0]).min.y:0;
  const shoes=[];
  for(const anchor of [...legs,robot.getObjectByName('footL'),robot.getObjectByName('footR')]){
    const mark=new THREE.Mesh(patch,material);
    platter.worldToLocal(anchor.getWorldPosition(mark.position));
    mark.position.y=platter.worldToLocal(new THREE.Vector3(0,sole,0)).y+.001;
    const shoe=anchor.isBone;
    mark.scale.set(shoe ? .38 : .30,shoe ? .54 : .30,1);
    mark.rotation.x=-Math.PI/2;
    platter.add(mark);
    if(shoe)shoes.push({mark,sole:soles.find(s=>s.bone===anchor),rest:mark.position.clone()});
  }
  const point=new THREE.Vector3();
  return popcorn=>{
    for(const {mark,sole,rest} of shoes){
      if(!popcorn){mark.position.copy(rest);continue}
      sole.bone.localToWorld(point.copy(sole.center));
      platter.worldToLocal(point);
      mark.position.set(point.x,rest.y,point.z);
    }
  };
}

// Stage normalization places the shared bounds center on this vertical axis.
const platter=new THREE.Group();
platter.name='Lazy Susan display platter';
scene.add(platter);
const performanceStage=new THREE.Group();platter.add(performanceStage);
const popcornStage=makePopcornStage();platter.add(popcornStage);
let machineModel=null,robotModel=null;
let motionRig=null;
let placeShadows=null;
const mixers=[];
const loader=new GLTFLoader();
const load=url=>new Promise((resolve,reject)=>loader.load(url,resolve,undefined,reject));
const performers=new Map(), loading=new Map();
const loaders={entertainer:loadBroomEnsemble,christmas:loadChristmasTrio,foggy:loadBanjoPlayer};
function preparePerformer(id){
  if(performers.has(id))return null;
  if(loading.has(id))return loading.get(id);
  const ready=loaders[id](load).then(result=>{
    performers.set(id,result);scene.add(result.group);
    result.group.visible=audio.song.id===id;
    if(result.group.visible)status.hidden=true;
    return true;
  }).catch(error=>{
    if(audio.song.id===id){status.hidden=false;status.textContent='Performer could not load. Select the song to retry.'}
    console.error(error);
    return false;
  }).finally(()=>loading.delete(id));
  loading.set(id,ready);
  return ready;
}
Promise.all([load('./assets/marble-machine-v07.glb'),load('./assets/optimus-performer-v03.glb'),
  fetch('./assets/motion-cues.json?v=techno-lever-1').then(response=>{if(!response.ok)throw new Error('Motion cues unavailable');return response.json()})])
  .then(([machine,robot,cues])=>{
    machineModel=machine.scene;robotModel=robot.scene;
    // Both GLBs were exported from one .blend. Keep their shared coordinates
    // so the animated hands still meet the moving machine controls.
    const bounds=new THREE.Box3().setFromObject(machineModel).expandByObject(robotModel);
    const size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
    const scale=3.45/size.y;
    performanceStage.add(machineModel,robotModel);
    performanceStage.scale.set(-scale,scale,scale);
    performanceStage.position.set(center.x*scale,-bounds.min.y*scale+.03,-center.z*scale);
    for(const gltf of [machine,robot]){
      if(gltf.animations.length){
        const mixer=new THREE.AnimationMixer(gltf.scene);
        const original=gltf.animations.map(clip=>mixer.clipAction(clip).play());
        const closed=gltf.animations.map(clip=>mixer.clipAction(closePerformanceLoop(clip)));
        mixer.setTime(.875);
        // Keep both Blender clips on the same two-bar musical cycle.
        mixer.userData={original,closed,popcorn:false,originalTime:.875,
          duration:gltf.animations[0].duration,phrase:8*cues.beats.popcorn[0]};
        mixers.push(mixer);
      }
    }
    for(const root of [machineModel,robotModel])root.traverse(o=>{
      if(o.isMesh){o.castShadow=true;o.receiveShadow=true;o.frustumCulled=false;
        if(o.material){const mats=Array.isArray(o.material)?o.material:[o.material];for(const m of mats){
          m.side=THREE.DoubleSide;
          if(m.name?.includes('Warm pale plywood'))m.color.set('#b9854e');
          if(m.name?.includes('Cut edges'))m.color.set('#d1a670');
          m.needsUpdate=true;
        }}
      }
    });
    applyCabinetFinish(robotModel);
    // Bone-local point on the front of the imported chest plate.
    const torso=robotModel.getObjectByName('torso_ctrl');
    const lamp=new THREE.Mesh(new THREE.SphereGeometry(.035,18,12),
      new THREE.MeshBasicMaterial({color:indicatorColor}));
    lamp.name='Chest indicator'; lamp.position.set(-.145,.413,-.004);
    torso.add(lamp);
    motionRig=createPerformanceMotion(THREE,machineModel,robotModel,cues,lever,tip,leverShaft,platter);
    placeShadows=groundContacts(machineModel,robotModel,platter,motionRig.soles);
    window.jukeboxMotion=motionRig;
    if(!loaders[audio.song.id])status.hidden=true;
    window.jukeboxReady=true;
    window.jukeboxAssetStats={machineMeshes:machine.scene.children.length,robotMeshes:robot.scene.children.length,
      sharedScale:scale,combinedWidth:size.x*scale};
  }).catch(error=>{status.textContent='3D models could not load. '+error.message;console.error(error)});

const brightWood=new THREE.MeshStandardMaterial({color:0xd5a36a,roughness:.43,metalness:.04});
const steel=new THREE.MeshStandardMaterial({color:0xb7b4a8,metalness:.82,roughness:.2});
const stageDecor=new THREE.Group();stageDecor.name='Concept stage: spiral track and red control';platter.add(stageDecor);
function barBetween(a,b,r,mat,parent=stageDecor){
  const delta=new THREE.Vector3().subVectors(b,a);
  const mesh=new THREE.Mesh(new THREE.CylinderGeometry(r,r,delta.length(),10),mat);
  mesh.position.copy(a).add(b).multiplyScalar(.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize());
  mesh.castShadow=true;parent.add(mesh);return mesh;
}
const lever=new THREE.Group();lever.name='Concept stage: red-tipped robot lever';
// Bring the handle into the robot's real shoulder reach while preserving its
// visible placement beside the player from the main camera.
lever.position.set(-.92,1.82,.67);stageDecor.add(lever);
const leverShaft=barBetween(new THREE.Vector3(0,0,0),new THREE.Vector3(.06,.66,0),.024,steel,lever);
leverShaft.name='Techno switch sliding shaft';
const tip=new THREE.Mesh(new THREE.SphereGeometry(.105,24,16),new THREE.MeshPhysicalMaterial({color:0xcf190c,metalness:.2,roughness:.13,clearcoat:1}));
tip.name='Techno switch grip';tip.position.set(.06,.67,0);tip.castShadow=true;lever.add(tip);
const mount=new THREE.Mesh(new THREE.CylinderGeometry(.085,.085,.05,24),brightWood);
mount.position.y=.015;lever.add(mount);
const clevis=new THREE.Group();clevis.name='Popcorn lever mounting bracket';
clevis.position.copy(lever.position);clevis.position.y-=.16;stageDecor.add(clevis);
// Two braces carry the lever load back to the front instrument deck.
for(const z of [-.055,.055]){
  barBetween(new THREE.Vector3(.42,.29,z),new THREE.Vector3(0,0,z),.029,steel,clevis);
  barBetween(new THREE.Vector3(.39,.34,z),new THREE.Vector3(.19,.135,z),.018,steel,clevis);
}
barBetween(new THREE.Vector3(0,0,-.086),new THREE.Vector3(0,0,.086),.041,brightWood,clevis);
const viewAngles={front:-.80,side:1.65,rear:3.45};
let yaw=viewAngles.front,pitch=.15,targetYaw=yaw,targetPitch=pitch,radius=6.85,dragging=false,lastPoint=null;
let currentView='front';
let tourEnabled=true;
function takeCameraControl(){tourEnabled=false}
function setView(name){
  takeCameraControl();
  currentView=name;
  const desiredYaw=loaders[audio.song.id]?(name==='front'?.04:viewAngles[name]):viewAngles[name]+platter.rotation.y;
  targetYaw=yaw+Math.atan2(Math.sin(desiredYaw-yaw),Math.cos(desiredYaw-yaw));
  targetPitch=name==='front' ? .15 : .2;
  document.querySelectorAll('[data-view]').forEach(b=>{const on=b.dataset.view===name;b.classList.toggle('active',on);b.setAttribute('aria-pressed',on)});
}
document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.view)));
canvas.addEventListener('pointerdown',e=>{takeCameraControl();dragging=true;lastPoint=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId)});
canvas.addEventListener('pointermove',e=>{if(!dragging||!document.hasFocus())return;
  const dx=e.clientX-lastPoint[0],dy=e.clientY-lastPoint[1];lastPoint=[e.clientX,e.clientY];
  targetYaw+=dx*.007;targetPitch=Math.max(-.24,Math.min(.58,targetPitch+dy*.005));
});
for(const event of ['pointerup','pointercancel'])canvas.addEventListener(event,()=>{dragging=false;lastPoint=null});
canvas.addEventListener('wheel',e=>{
  e.preventDefault();takeCameraControl();
  const closest=audio.song.id==='entertainer'?5.6:6.5;
  radius=Math.max(closest,Math.min(11.5,radius+Math.sign(e.deltaY)*.35));
},{passive:false});
window.addEventListener('blur',()=>{dragging=false;lastPoint=null;gamepadFocus=false;targetYaw=yaw;targetPitch=pitch});
window.addEventListener('focus',()=>{gamepadFocus=true});

let lastFrame=performance.now();
function resize(){const rect=canvas.getBoundingClientRect(),w=Math.max(1,Math.floor(rect.width)),h=Math.max(1,Math.floor(rect.height));
  renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()}
new ResizeObserver(resize).observe(canvas);resize();
const focus=new THREE.Vector3(0,1.46,0);
function animate(){
  requestAnimationFrame(animate);
  const now=performance.now(),dt=Math.min(.05,(now-lastFrame)/1000);lastFrame=now;

  pollGamepad(dt);
  if(audio.song.id==='foggy'&&tourEnabled){
    // Stay in front of the moving dancer while revealing the picking hand from both sides.
    yaw=targetYaw=.12+.38*Math.sin(audio.currentTime*Math.PI*2/24);
  }
  yaw+=(targetYaw-yaw)*Math.min(1,dt*6);pitch+=(targetPitch-pitch)*Math.min(1,dt*6);
  const popcorn=audio.song.id==='popcorn';
  let distance=popcorn?popcornCameraDistance(camera,pitch,focus.y,radius):radius;
  if(audio.song.id==='entertainer'){
    // Allow room for both outside brooms in a narrow or side-on cabinet.
    const tanH=Math.tan(THREE.MathUtils.degToRad(camera.fov/2))*camera.aspect;
    distance=Math.max(distance,broomStageRadius*Math.hypot(1,1/(.92*tanH))+.15);
  }
  const h=distance*Math.sin(pitch),flat=distance*Math.cos(pitch);
  camera.position.set(Math.sin(yaw)*flat,focus.y+h,Math.cos(yaw)*flat);camera.lookAt(focus);
  const active=audio.playing;
  const modelSong=Boolean(loaders[audio.song.id]);
  platter.visible=!modelSong;
  popcornStage.visible=clevis.visible=popcorn;
  mount.visible=!popcorn;
  key.shadow.intensity=popcorn?.68:1;
  key.shadow.normalBias=popcorn?.008:0;
  lever.position.y=popcorn?clevis.position.y:1.82;
  platter.scale.setScalar(popcorn?showScale:1);
  platter.position.y=popcorn?-deckBottom*showScale:0;
  for(const [id,performer] of performers){
    performer.group.visible=id===audio.song.id;
    if(performer.group.visible){
      const delay=id==='entertainer'?broomDelayMs/1000:0;
      performer.at(Math.max(0,audio.currentTime-delay));
    }
  }
  motionRig?.restorePose();
  for(const mixer of mixers){
    const cycle=mixer.userData;
    if(popcorn!==cycle.popcorn){
      if(popcorn)cycle.originalTime=mixer.time;
      for(const action of popcorn?cycle.original:cycle.closed)action.stop();
      for(const action of popcorn?cycle.closed:cycle.original)action.reset().play();
      cycle.popcorn=popcorn;
      if(!popcorn)mixer.setTime(cycle.originalTime);
    }
    if(popcorn){
      const duration=cycle.duration+returnStroke;
      let t=(.875+audio.currentTime*duration/cycle.phrase)%duration;
      if(t>cycle.duration)t=cycle.duration+returnStroke*THREE.MathUtils.smoothstep(t,cycle.duration,duration);
      mixer.setTime(t);
    }
    else if(active&&!modelSong)mixer.update(dt);
  }
  const runoff=audio.element.ended && returnStarted!==null ? (now-returnStarted)/1000 : 0;
  if(!modelSong)motionRig?.update({dt,active,time:audio.currentTime,runoff,songId:audio.song.id});
  if(!modelSong)placeShadows?.(popcorn);
  // The performance is driven by the Blender clips. Avoid independent body
  // rocking here because it would break the hand-to-control contacts.
  document.body.classList.toggle('playing',active);
  $('#progressFill').style.width=(audio.progress*100).toFixed(2)+'%';
  renderer.render(scene,camera);
}

const delaySlider=$('#broomDelay');
let broomDelayMs=45;
try{
  const saved=localStorage.getItem('jukebox-broom-delay-ms');
  if(saved!==null && Number.isFinite(Number(saved)))broomDelayMs=THREE.MathUtils.clamp(Number(saved),-200,500);
}catch{}
function showBroomDelay(){
  delaySlider.value=broomDelayMs;
  $('#broomDelayValue').value=broomDelayMs+' ms';
}
showBroomDelay();
delaySlider.addEventListener('input',()=>{
  broomDelayMs=delaySlider.valueAsNumber;
  showBroomDelay();
  try{localStorage.setItem('jukebox-broom-delay-ms',String(broomDelayMs));}catch{}
});
let selected=0;
const audio=new JukeboxAudio(updateUI,song=>song.id==='entertainer'?preparePerformer(song.id):null);
let returnStarted=null;
audio.element.addEventListener('loadstart',()=>{
  tourEnabled=true;
  yaw=targetYaw=viewAngles.front;pitch=targetPitch=.15;radius=6.85;
  if(audio.song.id==='entertainer'){
    yaw=targetYaw=.02;pitch=targetPitch=.24;radius=6.1;
    focus.set(0,.94,0);
  }else if(audio.song.id==='christmas'){
    yaw=targetYaw=.04;pitch=targetPitch=.22;
    focus.set(0,1.30,0);
  }else if(audio.song.id==='foggy'){
    yaw=targetYaw=.12;pitch=targetPitch=.13;
    focus.set(0,1.56,0);
  }else if(audio.song.id==='popcorn')focus.set(0,1.46,0);
  else focus.set(-.22,1.8,0);
});
audio.element.addEventListener('seeking',()=>{
  if(!loaders[audio.song.id] && audio.currentTime<5.08){
    yaw=targetYaw=viewAngles.front;pitch=targetPitch=.15;radius=6.85;
  }
});
document.querySelector('#cameraTour').addEventListener('click',()=>{tourEnabled=true});
audio.element.addEventListener('ended',()=>{returnStarted=performance.now()});
for(const event of ['play','seeking','loadstart']){
  audio.element.addEventListener(event,()=>{returnStarted=null});
}
function updateUI(){
  const song=audio.song;selected=SONGS.findIndex(s=>s.id===song.id);
  $('#broomTiming').hidden=song.id!=='entertainer';
  $('#nowPlaying').textContent=song.title;
  $('#playStatus').textContent=audio.playing?'Now Playing':audio.starting?'Starting':'Selected';
  $('#songDetails').textContent=song.detail;
  $('#sectionLabel').textContent=audio.error;
  $('#playGlyph').textContent=audio.playing||audio.starting?'Ⅱ':'▶';
  $('#playButton').setAttribute('aria-label',audio.playing||audio.starting?'Pause':'Play');
  document.querySelectorAll('.song-slot').forEach(b=>{const on=b.dataset.song===song.id;b.classList.toggle('selected',on);b.setAttribute('aria-pressed',on)});
}
function selectIndex(i){audio.select(SONGS[(i+SONGS.length)%SONGS.length].id)}
document.querySelectorAll('.song-slot').forEach(b=>b.addEventListener('click',()=>audio.select(b.dataset.song)));
audio.element.addEventListener('loadstart',()=>{
  const id=audio.song.id;
  if(loaders[id]){
    status.hidden=performers.has(id);
    if(!status.hidden)status.textContent={entertainer:'Loading the broom ensemble…',christmas:'Loading the robot trio…',foggy:'Loading the banjo player…'}[id];
    preparePerformer(id);
  }else if(machineModel)status.hidden=true;
});
$('#playButton').addEventListener('click',()=>audio.toggle());
volume.addEventListener('input',()=>audio.setVolume(Number(volume.value)/100));
window.addEventListener('keydown',e=>{
  if(e.target instanceof HTMLInputElement)return;
  if(e.code==='Space'){e.preventDefault();audio.toggle()}
  else if(e.key==='ArrowRight'){e.preventDefault();selectIndex(selected+1)}
  else if(e.key==='ArrowLeft'){e.preventDefault();selectIndex(selected-1)}
  else if(e.key==='Escape')audio.stop();
  else if(['f','s','r'].includes(e.key.toLowerCase()))setView({f:'front',s:'side',r:'rear'}[e.key.toLowerCase()]);
});

let gamepadFocus=true,previousButtons=[],stickLatched=false,lastGamepad='';
function pollGamepad(dt){
  if(!gamepadFocus||!document.hasFocus())return;
  const pads=navigator.getGamepads?.()||[];const pad=Array.from(pads).find(Boolean);
  const label=pad?`Controller: ${pad.id.split('(')[0].trim()} connected`:'Controller: waiting';
  if(label!==lastGamepad){$('#gamepadStatus').textContent=label;lastGamepad=label}
  if(!pad){previousButtons=[];stickLatched=false;return}
  const x=pad.axes[0]||0,rx=pad.axes[2]||0,ry=pad.axes[3]||0;
  if(Math.abs(x)<.35)stickLatched=false;
  if(Math.abs(x)>.65&&!stickLatched){selectIndex(selected+Math.sign(x));stickLatched=true}
  if(Math.abs(rx)>.14){takeCameraControl();targetYaw+=rx*dt*1.8}
  if(Math.abs(ry)>.14){takeCameraControl();targetPitch=Math.max(-.24,Math.min(.58,targetPitch+ry*dt))}
  const pressed=pad.buttons.map(b=>b.pressed);
  const just=i=>pressed[i]&&!previousButtons[i];
  if(just(0))audio.toggle();if(just(1))audio.stop();if(just(2))selectIndex(selected+1);
  if(just(3))setView(currentView==='front'?'side':currentView==='side'?'rear':'front');
  previousButtons=pressed;
}
window.addEventListener('gamepadconnected',()=>{$('#gamepadStatus').textContent='Controller: connected'});
window.addEventListener('gamepaddisconnected',()=>{previousButtons=[];stickLatched=false;$('#gamepadStatus').textContent='Controller: waiting'});
updateUI();animate();
window.jukebox={audio,setView,selectIndex,scene,camera,mixers};
