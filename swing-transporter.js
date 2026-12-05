import * as THREE from 'three';

// Coordinates are in the broom cast's local space, just above the playing surface.
export const landingMark={x:-2.40,z:1.22,radius:.45};
export const exitMark={...landingMark,x:-landingMark.x};
export const beamDuration=2.4;
export const padOpenTime=.72, padCloseTime=.64;
const exitSettle=.26;

// Photographic glitter fills the outline before the solid dancer resolves.
// Both passes use the song clock, including when playback is paused or scrubbed.
const shimmerShader=`
uniform float beamTime;
uniform float beamDensity;
uniform float beamSolid;
varying vec3 beamPosition;
float beamHash(vec3 p){
  p=fract(p*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yxz+33.33);
  return fract((p.x+p.y)*p.z);
}
float beamGrain(vec3 p){
  vec3 i=floor(p), f=fract(p);
  f=f*f*(3.0-2.0*f);
  return mix(mix(mix(beamHash(i),beamHash(i+vec3(1,0,0)),f.x),
                 mix(beamHash(i+vec3(0,1,0)),beamHash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(beamHash(i+vec3(0,0,1)),beamHash(i+vec3(1,0,1)),f.x),
                 mix(beamHash(i+vec3(0,1,1)),beamHash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
`;
const reveal=`
vec3 p=beamPosition;
float dissolve=beamGrain(p*24.0)*.76+beamGrain(p*72.0)*.24;
float solidity=smoothstep(dissolve-.042,dissolve+.042,beamSolid);
float column=beamGrain(p*vec3(46.0,8.0,46.0)+vec3(0.0,-beamTime*3.1,0.0));
float fleck=beamGrain(p*vec3(80.0,55.0,80.0)+vec3(0.0,beamTime*11.0,0.0));
float glitter=column*.59+fleck*.41;
float threshold=mix(.88,.445,beamDensity);
float light=smoothstep(threshold,threshold+.12,glitter)*beamDensity;
if(solidity<.01 && light<.045)discard;
vec3 gold=mix(vec3(.8,.25,.055),vec3(4.0,3.1,2.4),smoothstep(.55,.84,glitter));
outgoingLight=mix(gold,outgoingLight,solidity)+gold*light*.18*(1.0-solidity);
diffuseColor.a*=max(solidity,light);
`;

export function createTransporter(cast,actor,arrival,departure){
  const pad=new THREE.Group();
  pad.name='Left transporter pad';
  pad.position.set(landingMark.x,.002,landingMark.z);
  cast.add(pad);
  const metal=new THREE.MeshStandardMaterial({color:0x473b38,metalness:.55,roughness:.38});
  const brass=new THREE.MeshStandardMaterial({color:0xaf9263,metalness:.7,roughness:.3});
  const light=new THREE.MeshStandardMaterial({color:0x8b7552,metalness:.35,roughness:.3,emissive:0xffbe67});
  function inlay(geometry,material,y){
    const mesh=new THREE.Mesh(geometry,material);
    mesh.rotation.x=-Math.PI/2;mesh.position.y=y;pad.add(mesh);
  }
  const radius=landingMark.radius;
  inlay(new THREE.CircleGeometry(radius,64),metal,0);
  inlay(new THREE.RingGeometry(radius-.018,radius,64),brass,.001);
  inlay(new THREE.RingGeometry(radius-.065,radius-.044,64),light,.002);
  const rightPad=pad.clone();
  rightPad.name='Right transporter pad';
  rightPad.position.x=exitMark.x;
  cast.add(rightPad);
  pad.visible=rightPad.visible=false;
  light.emissiveIntensity=0;

  const clock={value:0},density={value:0},solid={value:0};
  const variants=new Map(),surfaces=[];
  function shimmer(original){
    if(variants.has(original))return variants.get(original);
    const copy=original.clone();
    copy.transparent=true;copy.depthWrite=false;
    copy.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,{beamTime:clock,beamDensity:density,beamSolid:solid});
      shader.vertexShader='varying vec3 beamPosition;\n'+shader.vertexShader.replace(
        '#include <project_vertex>','#include <project_vertex>\nbeamPosition=(modelMatrix*vec4(transformed,1.0)).xyz;');
      shader.fragmentShader=shimmerShader+shader.fragmentShader.replace(
        '#include <opaque_fragment>',reveal+'\n#include <opaque_fragment>');
    };
    variants.set(original,copy);
    return copy;
  }
  actor.traverseVisible(mesh=>{
    if(!mesh.isMesh)return;
    surfaces.push({mesh,original:mesh.material,castShadow:mesh.castShadow,
      effect:Array.isArray(mesh.material)?mesh.material.map(shimmer):shimmer(mesh.material)});
  });
  // A few soft optical flares sit on actual porcelain and brass landmarks.
  const landmarks=['bob silhouette','ivory collar','red bodice','gold waistband',
    'porcelain palm L','porcelain palm R','burgundy skirt petal 1','burgundy skirt petal 3',
    'burgundy skirt petal 6','Mary Jane shoe L','Mary Jane shoe R','waist mechanics'];
  const anchors=landmarks.map(name=>actor.getObjectByName('Golden Bob '+name));
  const positions=new THREE.BufferAttribute(new Float32Array(anchors.length*3),3);
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',positions);
  geometry.setAttribute('seed',new THREE.Float32BufferAttribute(anchors.map((_,i)=>(i*.618034)%1),1));
  const flares=new THREE.Points(geometry,new THREE.ShaderMaterial({
    uniforms:{beamTime:clock,beamDensity:density},
    vertexShader:`
      attribute float seed;
      uniform float beamTime,beamDensity;
      varying float intensity;
      void main(){
        float phase=fract(beamTime*(.63+seed*.36)+seed);
        intensity=beamDensity*pow(max(0.,sin(phase*6.283185)),12.);
        vec4 view=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*view;
        gl_PointSize=clamp(42.*projectionMatrix[1][1]/-view.z,5.,20.);
      }`,
    fragmentShader:`
      varying float intensity;
      void main(){
        vec2 p=abs(gl_PointCoord*2.-1.);
        float halo=exp(-6.5*length(p));
        float rays=exp(-16.*p.x-3.8*p.y)+exp(-16.*p.y-7.*p.x);
        gl_FragColor=vec4(1.,.86,.61,intensity*(halo+.64*rays));
      }`,
    blending:THREE.AdditiveBlending,transparent:true,depthWrite:false
  }));
  flares.name='Transporter optical glints';
  flares.frustumCulled=false;flares.renderOrder=2;flares.visible=false;cast.add(flares);
  const point=new THREE.Vector3();
  let previousBeam=null;
  return function update(time){
    const departing=time>=departure-exitSettle-padOpenTime;
    const currentPad=departing?rightPad:pad;
    const elapsed=time-(departing?departure:arrival);
    const ramp=THREE.MathUtils.smoothstep;
    const settle=departing?exitSettle:0;
    const size=ramp(elapsed,-settle-padOpenTime,-settle)*
      (1-ramp(elapsed,beamDuration,beamDuration+padCloseTime));
    pad.visible=!departing && size>0;
    rightPad.visible=departing && size>0;
    pad.scale.set(pad.visible?size:0,1,pad.visible?size:0);
    rightPad.scale.set(rightPad.visible?size:0,1,rightPad.visible?size:0);
    light.emissiveIntensity=size*(.55+1.35*ramp(elapsed,-settle,beamDuration*.2));
    const beam=elapsed>0 && elapsed<beamDuration?currentPad:null;
    if(beam!==previousBeam){
      flares.visible=Boolean(beam);
      if(beam){
        anchors.forEach((mesh,i)=>{
          if(!mesh.geometry.boundingSphere)mesh.geometry.computeBoundingSphere();
          point.copy(mesh.geometry.boundingSphere.center);
          cast.worldToLocal(mesh.localToWorld(point));
          positions.setXYZ(i,point.x,point.y,point.z);
        });
        positions.needsUpdate=true;
      }
      for(const {mesh,original,effect,castShadow} of surfaces){
        mesh.material=beam?effect:original;
        mesh.castShadow=!beam && castShadow;
      }
      previousBeam=beam;
    }
    if(beam){
      const t=departing?1-elapsed/beamDuration:elapsed/beamDuration;
      clock.value=elapsed;
      density.value=ramp(t,.08,.48)*(1-ramp(t,.75,1));
      solid.value=1.12*ramp(t,.47,.96)-.06;
    }
  };
}
