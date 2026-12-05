import * as THREE from 'three';
import {createPerformanceMotion} from './motion.js?v=machine-song1';
import {makePopcornStage,showScale,deckBottom,closePerformanceLoop,returnStroke} from './popcorn-stage.js';
import {applyCabinetFinish, indicatorColor} from './performer-finish.js';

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

export function createMachineStage(load,songId="popcorn"){
  const platter=new THREE.Group();
  platter.name='Lazy Susan display platter';
  const performanceStage=new THREE.Group();platter.add(performanceStage);
  const popcornStage=makePopcornStage();platter.add(popcornStage);
  const mixers=[];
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
  const ready=Promise.all([load('./assets/marble-machine-v07.glb'),load('./assets/optimus-performer-v03.glb'),
    fetch('./assets/motion-cues.json?v=techno-lever-1').then(response=>{if(!response.ok)throw new Error('Motion cues unavailable');return response.json()})])
    .then(([machine,robot,cues])=>{
      const machineModel=machine.scene,robotModel=robot.scene;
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
            duration:gltf.animations[0].duration,phrase:8*cues.beats[songId][0]};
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
      const motionRig=createPerformanceMotion(THREE,machineModel,robotModel,cues,lever,tip,leverShaft,platter,songId);
      const placeShadows=groundContacts(machineModel,robotModel,platter,motionRig.soles);
      return {motionRig,placeShadows,stats:{machineMeshes:machine.scene.children.length,
        robotMeshes:robot.scene.children.length,sharedScale:scale,combinedWidth:size.x*scale}};
    });

  function positionDeck(popcorn){
    popcornStage.visible=clevis.visible=popcorn;
    mount.visible=!popcorn;
    lever.position.y=popcorn?clevis.position.y:1.82;
    platter.scale.setScalar(popcorn?showScale:1);
    platter.position.y=popcorn?-deckBottom*showScale:0;
  }
  function sampleClips(popcorn,time,dt,active){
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
        let t=(.875+time*duration/cycle.phrase)%duration;
        if(t>cycle.duration)t=cycle.duration+returnStroke*THREE.MathUtils.smoothstep(t,cycle.duration,duration);
        mixer.setTime(t);
      }
      else if(active)mixer.update(dt);
    }
  }
  return {platter,mixers,ready,positionDeck,sampleClips};
}
