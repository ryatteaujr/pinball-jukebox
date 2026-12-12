import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {JukeboxAudio,SONGS} from './audio.js?v=stage12';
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
let machineStage,motionRig,placeShadows;
const platter=new THREE.Group(),mixers=[];
scene.add(platter);
function prepareAct({id}){
  if(loaders[id])return preparePerformer(id);
  if(motionRig)return null;
  if(loading.has(id))return loading.get(id);
  status.hidden=false;
  status.textContent='Loading the robot and Marble Machine…';
  machineStage=createMachineStage(load);
  const ready=machineStage.ready.then(machine=>{
    platter.add(machineStage.platter);
    mixers.push(...machineStage.mixers);
    ({motionRig,placeShadows}=machine);
    window.jukeboxMotion=motionRig;
    window.jukeboxAssetStats=machine.stats;
    window.jukeboxReady=true;
    if(audio.song.id===id)status.hidden=true;
    return true;
  }).catch(error=>{
    if(audio.song.id===id){
      status.hidden=false;
      status.textContent='Machine unavailable. Press Play to retry.';
    }
    console.error(error);
    return false;
  }).finally(()=>loading.delete(id));
  loading.set(id,ready);
  return ready;
}

const viewAngles={front:-.80,side:1.65,rear:3.45};
let yaw=viewAngles.front,pitch=.15,targetYaw=yaw,targetPitch=pitch,radius=6.85,dragging=false,lastPoint=null;
let currentView='front';
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let tourEnabled=false,cabinet=null,zoom=1,followOffset=0;
const songLink=$('#songLink');
const stageButton=$('#stageButton'),follow=$('#follow');
function showCamera(){
  stageButton.textContent=cabinet?'Return to Cabinet':'Open Stage View';
  songLink.title=cabinet?'Return to Cabinet':'Open Stage View';
  songLink.href='?song='+audio.song.id+(cabinet?'':'&view=stage');
  follow.hidden=!cabinet||!['popcorn','foggy'].includes(audio.song.id)||reduced.matches;
  for(const b of [follow,$('#cameraTour')]){
    b.setAttribute('aria-pressed',tourEnabled);
    b.textContent=tourEnabled?'Lock view':'Follow';
  }
  $('#cameraTour').hidden=follow.hidden && (audio.song.id!=='foggy'||reduced.matches);
  document.querySelectorAll('[data-view]').forEach(b=>{
    const on=b.dataset.view===currentView;
    b.classList.toggle('active',on);b.setAttribute('aria-pressed',on);
  });
}
function takeCameraControl(){
  if(tourEnabled){tourEnabled=false;targetYaw=yaw;targetPitch=pitch;showCamera()}
}
function toggleFollow(){
  if(tourEnabled)return takeCameraControl();
  if(reduced.matches)return;
  tourEnabled=true;zoom=1;followOffset=0;currentView='front';
  targetPitch=audio.song.id==='foggy'?.13:.15;
  showCamera();
}
function toggleStage(){
  const controls=$('.cabinet-controls');
  const fromMenu=controls.contains(document.activeElement);
  controls.open=false;
  $('.stage-menu').open=false;
  if(cabinet){
    ({yaw,pitch,targetYaw,targetPitch,radius,currentView,tourEnabled}=cabinet);
    cabinet=null;
  }else{
    cabinet={yaw,pitch,targetYaw,targetPitch,radius,currentView,tourEnabled};
    resetCamera();
  }
  zoom=1;followOffset=0;
  document.body.classList.toggle('stage',!!cabinet);
  showCamera();resize();
  if(fromMenu || !cabinet && document.activeElement===$('#backToCabinet')){
    (cabinet?$('#backToCabinet'):songLink).focus({preventScroll:true});
  }
}
stageButton.onclick=toggleStage;
$('#backToCabinet').onclick=toggleStage;
songLink.onclick=event=>{
  if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  event.preventDefault();
  toggleStage();
};
follow.onclick=toggleFollow;
reduced.onchange=()=>{takeCameraControl();if(cabinet)cabinet.tourEnabled=false;showCamera()};
function setView(name){
  takeCameraControl();
  currentView=name;
  const desiredYaw=loaders[audio.song.id]?(name==='front'?.04:viewAngles[name]):viewAngles[name]+(machineStage?.platter.rotation.y??0);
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
  if(cabinet){zoom=THREE.MathUtils.clamp(zoom+Math.sign(e.deltaY)*.08,.68,1.55);return}
  const closest=audio.song.id==='entertainer'?5.6:6.5;
  radius=Math.max(closest,Math.min(11.5,radius+Math.sign(e.deltaY)*.35));
},{passive:false});
window.addEventListener('blur',()=>{dragging=false;lastPoint=null;gamepadFocus=false;targetYaw=yaw;targetPitch=pitch});
window.addEventListener('focus',()=>{gamepadFocus=true});

let lastPicture;
let lastFrame=performance.now();
function resize(){const rect=canvas.getBoundingClientRect(),w=Math.max(1,Math.floor(rect.width)),h=Math.max(1,Math.floor(rect.height));
  lastPicture=null;
  renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()}
new ResizeObserver(resize).observe(canvas);resize();
const focus=new THREE.Vector3(0,1.46,0);
function animate(){
  requestAnimationFrame(animate);
  const now=performance.now(),dt=Math.min(.05,(now-lastFrame)/1000);lastFrame=now;

  pollGamepad(dt);
  const id=audio.song.id,time=audio.currentTime,popcorn=id==='popcorn';
  if(tourEnabled){
    if(id==='foggy')targetYaw=.12+.38*Math.sin(time*Math.PI*2/24);
    if(popcorn){
      const smooth=THREE.MathUtils.smoothstep;
      const pull=smooth(time,4.4,7.2)*(1-smooth(time,8.5,11.8));
      targetYaw=-.80+.22*pull;
      followOffset=.16*pull;
    }
  }
  yaw+=(targetYaw-yaw)*Math.min(1,dt*6);pitch+=(targetPitch-pitch)*Math.min(1,dt*6);
  const runoff=audio.element.ended && returnStarted!==null ? (now-returnStarted)/1000 : 0;
  // Poll inputs even while the turntable is still. Allow the last marble and dog bows to finish.
  const picture=[id,time,yaw.toFixed(5),pitch.toFixed(5),radius,zoom,followOffset,
    broomDelayMs,performers.size,!!motionRig,!!cabinet,Math.min(runoff,6),audio.playing].join('|');
  if(picture===lastPicture)return;
  lastPicture=picture;
  const aspect=camera.aspect;
  let distance=popcorn?popcornCameraDistance(camera,pitch,focus.y,radius):radius;
  if(cabinet){
    const [vertical,horizontal]={
      popcorn:[7.28,6.95],foggy:[6.75,6.65],christmas:[6.85,9.65],entertainer:[6.15,10.55]
    }[id];
    distance=Math.max(vertical,horizontal/aspect)*zoom-followOffset;
  }else if(id==='entertainer'){
    const tanH=Math.tan(THREE.MathUtils.degToRad(camera.fov/2))*aspect;
    distance=Math.max(distance,broomStageRadius*Math.hypot(1,1/(.92*tanH))+.15);
  }else if(id==='christmas')distance=Math.max(distance,9.55/aspect);
  const h=distance*Math.sin(pitch),flat=distance*Math.cos(pitch);
  camera.position.set(Math.sin(yaw)*flat,focus.y+h,Math.cos(yaw)*flat);camera.lookAt(focus);
  // Align the front lip of the turntable with the photographed nickel shelf.
  const depth={popcorn:1.94,entertainer:2.04,christmas:1.93,foggy:1.65}[id];
  const lip=(focus.y*Math.cos(pitch)+depth*Math.sin(pitch))/
    ((distance+focus.y*Math.sin(pitch)-depth*Math.cos(pitch))*Math.tan(camera.fov*Math.PI/360));
  const shift=cabinet?THREE.MathUtils.clamp(.92-lip,-.24,0):THREE.MathUtils.clamp(.89-lip,-.09,.43);
  if(camera.projectionMatrix.elements[9]!==shift){
    camera.projectionMatrix.elements[9]=shift;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }
  const active=audio.playing;
  const modelSong=Boolean(loaders[audio.song.id]);
  platter.visible=!modelSong;
  if(popcorn)machineStage?.positionDeck(true);
  key.shadow.intensity=popcorn?.68:1;
  key.shadow.normalBias=popcorn?.008:0;
  for(const [id,performer] of performers){
    performer.group.visible=id===audio.song.id;
    if(performer.group.visible){
      const delay=id==='entertainer'?broomDelayMs/1000:0;
      // A positive output delay can put the final slam beyond the audio endpoint.
      const tail=id==='christmas'?runoff:Math.min(runoff,Math.max(0,delay));
      performer.at(Math.max(0,time-delay+tail));
    }
  }
  if(popcorn && motionRig){
    motionRig.restorePose();
    machineStage.sampleClips(true,time,dt,active);
  }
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
const previewParams=new URLSearchParams(location.search);
const audio=new JukeboxAudio(updateUI,prepareAct,previewParams.get('song'));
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
function resetCamera(){
  tourEnabled=audio.song.id==='foggy'&&!reduced.matches;
  currentView='front';
  yaw=targetYaw=viewAngles.front;pitch=targetPitch=.15;radius=6.85;
  focus.set(0,1.46,0);
  if(audio.song.id==='entertainer'){
    yaw=targetYaw=.02;pitch=targetPitch=.24;radius=6.1;focus.y=.94;
  }else if(audio.song.id==='christmas'){
    yaw=targetYaw=.04;pitch=targetPitch=.22;focus.y=1.30;
  }else if(audio.song.id==='foggy'){
    yaw=targetYaw=.12;pitch=targetPitch=.13;focus.y=1.56;
  }
}
$('#cameraTour').onclick=toggleFollow;
audio.element.addEventListener('ended',()=>{returnStarted=performance.now()});
for(const event of ['play','seeking','loadstart']){
  audio.element.addEventListener(event,()=>{returnStarted=null});
}
let currentRequest;
function updateUI(){
  if(currentRequest!==audio.fetchController){
    currentRequest=audio.fetchController;
    prepareSelection();
  }
  document.body.classList.toggle('starting',!!audio.starting);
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
for(const song of SONGS){
  const button=document.createElement('button');
  button.className='song-slot';button.dataset.song=song.id;
  button.innerHTML='<span class="slot-label"><b></b><em></em></span><span class="bulbs"></span>';
  button.querySelector('b').textContent=song.code;
  button.querySelector('em').textContent=song.title;
  button.onclick=()=>audio.select(song.id);
  $('.song-rack').append(button);
}
function prepareSelection(){
  returnStarted=null;resumeSong=null;
  resetCamera();zoom=1;followOffset=0;
  if(cabinet)cabinet={yaw,pitch,targetYaw,targetPitch,radius,currentView,tourEnabled};
  showCamera();
  const id=audio.song.id;
  status.hidden=id==='popcorn'?!!motionRig:performers.has(id);
  if(!status.hidden)status.textContent='Loading '+audio.song.title+'…';
  prepareAct(audio.song);
}
$('#playButton').addEventListener('click',()=>audio.toggle());
volume.addEventListener('input',()=>audio.setVolume(Number(volume.value)/100));
window.addEventListener('keydown',e=>{
  if(e.code==='KeyV'&&!e.repeat&&!e.ctrlKey&&!e.metaKey){toggleStage();return}
  if(e.target instanceof HTMLInputElement)return;
  if(e.code==='Space'){e.preventDefault();if(!e.repeat)audio.toggle()}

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
  if(just(8))toggleStage();
  if(just(3))setView(currentView==='front'?'side':currentView==='side'?'rear':'front');
  previousButtons=pressed;
}
window.addEventListener('gamepadconnected',()=>{$('#gamepadStatus').textContent='Controller: connected'});
window.addEventListener('gamepaddisconnected',()=>{previousButtons=[];stickLatched=false;$('#gamepadStatus').textContent='Controller: waiting'});
updateUI();
if(previewParams.has('t'))audio.seek(Number(previewParams.get('t')));
if(previewParams.get('view')==='stage')toggleStage();
animate();
window.jukebox={audio,setView,selectIndex,scene,camera,mixers,renderer};
