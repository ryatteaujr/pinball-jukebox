import * as THREE from 'three';

export async function loadChristmasTrio(load) {
  const group=new THREE.Group();
  group.name='Linus and Lucy · robot trio with Louie and the Yorkie';
  const positions=[
    ['piano',-1.98,.07,-.24,1.66],
    ['bass',0,.30,-.94,-.08],
    ['guitar',1.38,.07,.36,-.19],
    ['yorkie',-.30,.069,1.12,.22],
    ['louie',.445,.069,1.08,-.09]
  ];
  const models=await Promise.all(positions.map(([role])=>{
    const revision=(role==='louie' || role==='yorkie')?'?v=duet-cha-cha2':'?v=playing-contacts1';
    return load('./assets/christmas-'+role+'.glb'+revision);
  }));
  const clocks=[];
  for(const [i,gltf] of models.entries()){
    const [role,x,y,z,yaw]=positions[i];
    const actor=gltf.scene;
    actor.name=role;
    actor.position.set(x,y,z);
    actor.rotation.y=yaw;
    actor.traverse(o=>{
      if(o.isSkinnedMesh)o.frustumCulled=false;
      if(o.isMesh && (role==='louie' || role==='yorkie'))o.castShadow=true;
    });
    group.add(actor);
    const mixer=new THREE.AnimationMixer(actor);
    const actions=[];
    for(const clip of gltf.animations){
      const action=mixer.clipAction(clip);
      action.setLoop(THREE.LoopOnce,1);
      action.clampWhenFinished=true;
      action.play();
      actions.push(action);
    }
    clocks.push({mixer,actions});
  }
  function dais(name,x,y,z,width,depth,height,color) {
    const mesh=new THREE.Mesh(new THREE.CylinderGeometry(1,1,height,64),
      new THREE.MeshStandardMaterial({color,roughness:.38,metalness:.22}));
    mesh.name=name;
    mesh.receiveShadow=true;
    mesh.scale.set(width,1,depth);
    mesh.position.set(x,y,z);
    group.add(mesh);
  }
  dais('Brass stage rim',0,.012,0,2.44,1.67,.06,0xba9359);
  dais('Walnut stage',0,.049,0,2.42,1.65,.04,0x664332);
  dais('Bass riser',0,.18,-.94,.64,.52,.23,0x704a35);
  group.scale.setScalar(1.16);
  let previous=-1;
  return {group,at(time){
    if(time===previous)return;
    for(const {mixer,actions} of clocks){
      // Re-enable clamped actions when seeking back from the end.
      if(time<previous)actions.forEach(action=>{action.paused=false;action.enabled=true});
      mixer.setTime(time);
    }
    previous=time;
  }};
}
