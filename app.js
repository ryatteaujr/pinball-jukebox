import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {JukeboxAudio,SONGS} from './audio.js?v=timeline2';
import {loadBroomEnsemble,broomStageRadius} from './broom-ensemble.js?v=paired-pads2';
import {createMachineStage} from './machine-stage.js';
import {popcornCameraDistance} from './popcorn-stage.js';
import {loadBanjoPlayer} from './banjo-player.js?v=playing-contacts1';
import {loadChristmasTrio} from './christmas-trio.js?v=timeline1';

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
const machineStage=createMachineStage(load);
const {platter,mixers}=machineStage;
scene.add(platter);
let motionRig,placeShadows;
machineStage.ready.then(machine=>{
  ({motionRig,placeShadows}=machine);
  window.jukeboxMotion=motionRig;
  window.jukeboxAssetStats=machine.stats;
  window.jukeboxReady=true;
  if(!loaders[audio.song.id])status.hidden=true;
}).catch(error=>{status.textContent='3D models could not load. '+error.message;console.error(error)});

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
  machineStage.positionDeck(popcorn);
  key.shadow.intensity=popcorn?.68:1;
  key.shadow.normalBias=popcorn?.008:0;
  const runoff=audio.element.ended && returnStarted!==null ? (now-returnStarted)/1000 : 0;
  for(const [id,performer] of performers){
    performer.group.visible=id===audio.song.id;
    if(performer.group.visible){
      const delay=id==='entertainer'?broomDelayMs/1000:0;
      performer.at(Math.max(0,audio.currentTime-delay+(id==='christmas'?runoff:0)));
    }
  }
  motionRig?.restorePose();
  machineStage.sampleClips(popcorn,audio.currentTime,dt,active&&!modelSong);
  if(!modelSong)motionRig?.update({dt,active,time:audio.currentTime,runoff,songId:audio.song.id});
  if(!modelSong)placeShadows?.(popcorn);
  // The performance is driven by the Blender clips. Avoid independent body
  // rocking here because it would break the hand-to-control contacts.
  document.body.classList.toggle('playing',active);
  updateTimeline();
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
const seekBar=$('#seek'),seekHint=$('#seekHint'),timeReadout=$('#timeReadout');
let scrubbing=false,resumeSong=null;
function clockLabel(seconds){
  const whole=Math.floor(seconds);
  return Math.floor(whole/60)+':'+String(whole%60).padStart(2,'0');
}
function updateTimeline(){
  if(!scrubbing)seekBar.value=Math.round(audio.progress*1000);
  const total=clockLabel(Math.round(audio.duration));
  const current=audio.element.ended?total:clockLabel(audio.currentTime);
  const label=current+' / '+total;
  if(timeReadout.textContent!==label){
    timeReadout.textContent=label;
    seekBar.setAttribute('aria-valuetext',current+' of '+total);
  }
  seekBar.style.setProperty('--played',(Number(seekBar.value)/10)+'%');
}
seekBar.addEventListener('pointerdown',event=>{
  resumeSong=audio.playing||audio.starting ? audio.song : null;
  if(resumeSong)audio.pause();
  scrubbing=true;seekBar.setPointerCapture(event.pointerId);
});
seekBar.addEventListener('lostpointercapture',()=>{
  scrubbing=false;
  if(resumeSong===audio.song)audio.play();
  resumeSong=null;
});
seekBar.addEventListener('input',()=>audio.seek(audio.duration*Number(seekBar.value)/1000));
seekBar.addEventListener('pointermove',event=>{
  const box=seekBar.getBoundingClientRect();
  const fraction=Math.max(0,Math.min(1,(event.clientX-box.left)/box.width));
  seekHint.hidden=false;seekHint.style.left=fraction*100+'%';
  seekHint.textContent=clockLabel(fraction*audio.duration);
});
seekBar.addEventListener('pointerleave',()=>{seekHint.hidden=true});
seekBar.addEventListener('keydown',event=>{
  const step=event.shiftKey?1:5;
  const targets={ArrowLeft:audio.currentTime-step,ArrowRight:audio.currentTime+step,Home:0,End:audio.duration};
  if(event.key in targets){event.preventDefault();audio.seek(targets[event.key])}
});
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
  }else if(motionRig)status.hidden=true;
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
const previewParams=new URLSearchParams(location.search);
const previewSong=SONGS.find(song=>song.id===previewParams.get('song'));
if(previewSong){
  audio.select(previewSong.id);
  if(previewParams.has('t'))audio.seek(Number(previewParams.get('t')));
}
updateUI();animate();
window.jukebox={audio,setView,selectIndex,scene,camera,mixers};
