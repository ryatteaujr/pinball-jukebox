import * as THREE from 'three';

// The deck meets the soles at y=.03 in the machine's normalized stage space.
export const deckRadius=2.16;
export const deckBottom=-.13;
export const deckTop=.027;
export const showScale=.90;

// The source demonstration ends with the hands released above the controls.
// Give them a return stroke before repeating the next two-bar phrase.
export const returnStroke=.34;
export function closePerformanceLoop(clip) {
  const duration=clip.duration+returnStroke;
  const tracks=clip.tracks.map(source=>{
    const track=source.clone(), stride=track.getValueSize();
    const times=[...track.times],values=[...track.values];
    if(times.at(-1)<clip.duration){
      times.push(clip.duration);
      values.push(...track.values.slice(-stride));
    }
    times.push(duration);values.push(...track.values.slice(0,stride));
    track.times=new Float32Array(times);track.values=new Float32Array(values);
    return track;
  });
  return new THREE.AnimationClip(clip.name+' · Popcorn',duration,tracks);
}

function cherryGrain(){
  const size=256, pixels=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=x*2*Math.PI/size,v=y*2*Math.PI/size;
    const figure=v+.045*Math.sin(u)+.025*Math.sin(2*u+v);
    const shade=Math.round(239+7*Math.sin(8*figure)+4*Math.sin(29*figure)+3*Math.sin(71*figure));
    const i=(y*size+x)*4;
    pixels.set([shade,shade,shade,255],i);
  }
  const texture=new THREE.DataTexture(pixels,size,size);
  texture.magFilter=THREE.LinearFilter;
  texture.minFilter=THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps=true;
  texture.needsUpdate=true;
  return texture;
}

export function makePopcornStage() {
  const group=new THREE.Group();
  group.name='Popcorn enamel stage';
  function turning(name,profile,finish) {
    const points=profile.map(([radius,height])=>new THREE.Vector2(radius,height));
    const part=new THREE.Mesh(new THREE.LatheGeometry(points,128),new THREE.MeshPhysicalMaterial(finish));
    part.name=name;
    part.receiveShadow=true;
    group.add(part);
    return part;
  }
  turning('Rolled champagne foot',[[0,deckBottom],[2.10,deckBottom],[2.14,-.124],
    [deckRadius,-.109],[deckRadius,-.09],[2.15,-.082],[2.12,-.08]],
    {color:0xc4a16a,metalness:.62,roughness:.32});
  turning('Oxblood enamel drum',[[2.12,-.096],[2.146,-.085],[2.146,-.025],
    [2.138,-.013],[2.12,-.010]],{color:0x661a26,metalness:.18,roughness:.30,clearcoat:.38});
  turning('Brass deck bead',[[2.124,-.023],[2.143,-.020],[2.145,-.014],[2.14,-.008],[2.12,-.006]],
    {color:0xd6af78,metalness:.58,roughness:.28});
  const top=turning('Burgundy playing surface',[[2.12,-.015],[2.133,-.006],[2.132,.008],
    [2.123,.019],[2.10,deckTop],[0,deckTop]],{color:0x801e25,roughness:.52,specularIntensity:.28,
      clearcoat:.08,clearcoatRoughness:.36,map:cherryGrain()});
  const {position,uv}=top.geometry.attributes;
  for(let i=0;i<uv.count;i++)
    uv.setXY(i,.5+position.getX(i)/(2*deckRadius),.5+position.getZ(i)/(2*deckRadius));
  const shadowCanvas=document.createElement('canvas');
  shadowCanvas.width=shadowCanvas.height=128;
  const ctx=shadowCanvas.getContext('2d');
  const shadow=ctx.createRadialGradient(64,64,0,64,64,64);
  shadow.addColorStop(0,'rgba(25,12,10,.46)');
  shadow.addColorStop(.81,'rgba(25,12,10,.46)');
  shadow.addColorStop(.91,'rgba(25,12,10,.27)');
  shadow.addColorStop(1,'rgba(25,12,10,0)');
  ctx.fillStyle=shadow;ctx.fillRect(0,0,128,128);
  const pad=new THREE.Mesh(new THREE.PlaneGeometry(4.86,4.86),
    new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(shadowCanvas),transparent:true,depthWrite:false}));
  pad.name='Stage contact shadow';
  pad.rotation.x=-Math.PI/2;pad.position.y=deckBottom-.002;group.add(pad);
  return group;
}

// Fit both ends of each circular envelope as the display revolves. All
// distances are in world space, including the raised deck and the elevator.
export function popcornCameraDistance(camera,pitch,focusY,zoom) {
  const tanV=Math.tan(THREE.MathUtils.degToRad(camera.fov/2))*.92;
  const tanH=tanV*camera.aspect;
  const sin=Math.sin(pitch),cos=Math.cos(pitch);
  let fit=0;
  for(const [height,radius] of [[0,deckRadius*showScale],[.15,deckRadius*showScale],
    [2.65,1.72],[3.27,1.22]]){
    const y=height-focusY;
    fit=Math.max(fit,y*sin+radius*Math.hypot(cos,1/tanH));
    for(const z of [-radius,radius])
      fit=Math.max(fit,y*sin+z*cos+Math.abs(y*cos-z*sin)/tanV);
  }
  return Math.max(zoom,fit);
}
