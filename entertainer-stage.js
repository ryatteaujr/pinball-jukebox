import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createMachineStage} from './machine-stage.js';
import {studioReflection} from './performer-finish.js';
import {popcornCameraDistance} from './popcorn-stage.js';

async function resource(path){
  const response=await fetch(path);
  if(!response.ok)throw new Error('Could not load '+path);
  return response;
}

export async function buildStage(canvas,audio){
  const loader=new GLTFLoader();
  const machine=createMachineStage(url=>loader.loadAsync(url),'entertainer');
  const [rig,track]=await Promise.all([
    machine.ready,
    resource('./assets/audio/The_Entertainer_Six_Instrument_Cover.mp3').then(r=>r.blob())
  ]);
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true});
  renderer.setPixelRatio(Math.min(1.75,devicePixelRatio));
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  const scene=new THREE.Scene();
  scene.environment=studioReflection();
  scene.environmentIntensity=.48;
  const cloth=document.createElement('canvas');
  cloth.width=512;cloth.height=256;
  const ctx=cloth.getContext('2d');
  const wash=ctx.createRadialGradient(256,130,10,256,128,290);
  wash.addColorStop(0,'#594842');wash.addColorStop(.55,'#383137');wash.addColorStop(1,'#1b1b21');
  ctx.fillStyle=wash;ctx.fillRect(0,0,512,256);
  scene.background=new THREE.CanvasTexture(cloth);
  scene.background.colorSpace=THREE.SRGBColorSpace;
  scene.add(new THREE.HemisphereLight(0xffedcf,0xb39896,2));
  const key=new THREE.DirectionalLight(0xfff1cf,3.3);
  key.position.set(-3.4,6,4);key.castShadow=true;
  Object.assign(key.shadow.camera,{left:-5,right:5,bottom:-4,top:4});
  key.shadow.mapSize.set(1024,1024);key.shadow.normalBias=.012;
  scene.add(key);
  const rim=new THREE.DirectionalLight(0xc4daf3,2.2);rim.position.set(3,4,-2);scene.add(rim);
  scene.add(machine.platter);
  machine.positionDeck(true);
  audio.src=URL.createObjectURL(track);
  const camera=new THREE.PerspectiveCamera(35,1,.1,60);
  const focus=new THREE.Vector3(0,1.52,0);
  let yaw=-.8,pitch=.15,shown=false,frame=0,lastTime=-1,dirty=true;
  let width=0,height=0;
  let drag=null,lastButtons=[],previousFrame=0;
  function front(){yaw=-.8;pitch=.15;focus.x=0;focus.y=1.52;dirty=true}
  function orbit(dx,dy){yaw+=dx;pitch=THREE.MathUtils.clamp(pitch+dy,.06,.68);dirty=true}
  canvas.addEventListener('pointerdown',event=>{
    canvas.focus();drag=[event.clientX,event.clientY];canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove',event=>{
    if(!drag)return;
    orbit((event.clientX-drag[0])*.008,(event.clientY-drag[1])*.005);
    drag=[event.clientX,event.clientY];
  });
  canvas.addEventListener('lostpointercapture',()=>{drag=null});
  window.addEventListener('blur',()=>{drag=null;lastButtons=[]});
  canvas.addEventListener('keydown',event=>{
    const angles={ArrowLeft:[-.12,0],ArrowRight:[.12,0],ArrowUp:[0,.07],ArrowDown:[0,-.07]};
    if(angles[event.key]){event.preventDefault();orbit(...angles[event.key])}
    if(event.key==='Home'){event.preventDefault();front()}
  });
  function controller(dt){
    if(!document.hasFocus())return;
    const pad=Array.from(navigator.getGamepads?.()||[]).find(Boolean);
    if(!pad){lastButtons=[];return}
    const [x,y,rx,ry]=pad.axes;
    if(Math.abs(x)>.15 || Math.abs(y)>.15){
      focus.x=THREE.MathUtils.clamp(focus.x+x*dt,-1.4,1.4);
      focus.y=THREE.MathUtils.clamp(focus.y-y*dt,.8,2.2);dirty=true;
    }
    if(Math.abs(rx)>.15 || Math.abs(ry)>.15)orbit(rx*dt*1.8,ry*dt);
    const buttons=pad.buttons.map(b=>b.pressed);
    if(buttons[0]&&!lastButtons[0]){
      if(audio.paused)audio.play().catch(()=>{});else audio.pause();
    }
    if(buttons[3]&&!lastButtons[3])front();
    lastButtons=buttons;
  }
  function draw(now){
    if(!shown)return;
    controller(Math.min(.05,(now-previousFrame)/1000));previousFrame=now;
    const time=audio.currentTime;
    if(time!==lastTime || dirty){
      if(time!==lastTime){
        rig.motionRig.restorePose();
        machine.sampleClips(true,time,0,true);
        rig.motionRig.update({dt:0,active:true,time,songId:'entertainer'});
        rig.placeShadows(true);
        lastTime=time;
      }
      const aspect=canvas.clientWidth/Math.max(1,canvas.clientHeight);
      if(width!==canvas.clientWidth || height!==canvas.clientHeight){
        width=canvas.clientWidth;height=canvas.clientHeight;renderer.setSize(width,height,false);
      }
      camera.aspect=aspect;camera.updateProjectionMatrix();
      const radius=popcornCameraDistance(camera,pitch,focus.y,6.1);
      camera.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch))
        .multiplyScalar(radius).add(focus);
      camera.lookAt(focus);renderer.render(scene,camera);dirty=false;
    }
    frame=requestAnimationFrame(draw);
  }
  new ResizeObserver(()=>{dirty=true}).observe(canvas);
  return {front,visible(on){
    cancelAnimationFrame(frame);shown=on;dirty=true;lastButtons=[];
    if(on)frame=requestAnimationFrame(draw);
  }};
}
