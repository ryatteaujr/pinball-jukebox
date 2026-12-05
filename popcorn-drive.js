import * as T from 'three';

// The crank and lower pulley use equal sprockets in one plane. The pitch
// radius fits an integer number of links around both wheels and straight runs.
export function buildCrankDrive(machine) {
  const crank=machine.getObjectByName('Demo__lower_crank_rotor');
  const shaft=crank.getObjectByName('Demo__crank_axle_extension');
  const arm=crank.getObjectByName('Demo__crank_radial_arm');
  const handle=crank.getObjectByName('Demo__crank_handle');
  crank.position.set(1,1.38,.38);
  shaft.position.set(.26,0,0);shaft.scale.y=.52/.28;
  arm.position.set(.52,-.095,0);arm.scale.y=.19/.114;
  handle.position.set(.65,-.19,0);handle.scale.y=.20/.24;
  const gripRest=handle.quaternion.clone(),axis=new T.Vector3(1,0,0);
  const brass=new T.MeshStandardMaterial({color:0xc39344,metalness:.63,roughness:.32});
  const steel=new T.MeshStandardMaterial({color:0x596065,metalness:.68,roughness:.36});
  const enamel=new T.MeshStandardMaterial({color:0x582632,metalness:.36,roughness:.36});
  function part(name,geometry,material,parent,position){
    const mesh=new T.Mesh(geometry,material);
    mesh.name=name;mesh.position.set(...position);mesh.castShadow=true;parent.add(mesh);return mesh;
  }
  function cylinder(name,radius,length,material,parent,position){
    const mesh=part(name,new T.CylinderGeometry(radius,radius,length,28),material,parent,position);
    mesh.rotation.z=-Math.PI/2;return mesh;
  }
  // Behind the flywheel a 3:1 belt reduction turns the common drum shaft.
  // Put it between the second pin band and the inboard face of the wheel.
  const flywheel=machine.getObjectByName('Live right flywheel and blue rim axle');
  const drums=machine.getObjectByName('Live pattern drum 2 axle');
  cylinder('Flywheel inboard shaft',.029,.17,steel,flywheel,[-.155,0,0]);
  cylinder('Flywheel drive sheave',.052,.032,brass,flywheel,[-.22,0,0]);
  cylinder('Common song-wheel shaft',.030,.57,steel,drums,[-.095,0,0]);
  cylinder('Song-wheel reduction sheave',.156,.032,brass,drums,[.19,0,0]);
  const small=new T.Vector2(1.60,-.11),large=new T.Vector2(2.05,-.15);
  const direction=large.clone().sub(small).normalize();
  const centerAngle=Math.atan2(direction.y,direction.x);
  const contactAngle=Math.acos((.052-.156)/small.distanceTo(large));
  const lo=centerAngle-contactAngle,hi=centerAngle+contactAngle;
  const beltPath=new T.Path();
  beltPath.absarc(large.x,large.y,.156,lo,hi,false);
  beltPath.lineTo(small.x+.052*Math.cos(hi),small.y+.052*Math.sin(hi));
  beltPath.absarc(small.x,small.y,.052,hi,lo+2*Math.PI,false);
  beltPath.closePath();
  const sections=beltPath.getSpacedPoints(96);
  const vertices=[],indices=[];
  sections.forEach((p,i)=>{
    vertices.push(.518,p.x,p.y,.542,p.x,p.y);
    if(i){const j=2*i;indices.push(j-2,j-1,j,j,j-1,j+1);}
  });
  const beltGeometry=new T.BufferGeometry();
  beltGeometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  beltGeometry.setIndex(indices);beltGeometry.computeVertexNormals();
  part('Song-wheel drive belt',beltGeometry,
    new T.MeshStandardMaterial({color:0x38281d,side:T.DoubleSide,roughness:.76}),machine,[0,0,0]);
  cylinder('Handle spindle',.016,.14,brass,crank,[.57,-.19,0]);
  for(const part of crank.children)if(part.name.startsWith('Robot_right_grip'))part.visible=false;
  // Foot, upright and bearing are all outboard of the flywheel slab.
  part('Crank pedestal foot',new T.BoxGeometry(.17,.035,.23),enamel,machine,[1.16,.019,.38]);
  part('Crank pedestal upright',new T.BoxGeometry(.065,1.34,.084),enamel,machine,[1.16,.70,.38]);
  cylinder('Crank pedestal bearing',.047,.12,brass,machine,[1.16,1.38,.38]);
  cylinder('Lower pulley shaft coupling',.027,.064,steel,machine,[.994,1.12,.26]);
  const dy=.26,dz=.12,distance=Math.hypot(dy,dz),uy=dy/distance,uz=dz/distance;
  const teeth=12,count=32,radius=distance*teeth/(Math.PI*(count-teeth));
  const length=2*distance+2*Math.PI*radius,pitch=length/count;
  const sprockets=[[1.38,.38],[1.12,.26]].map(([y,z])=>{
    const group=new T.Group();group.name='Chain sprocket';group.position.set(1.02,y,z);machine.add(group);
    cylinder('Sprocket web',radius-.007,.016,brass,group,[0,0,0]);
    cylinder('Sprocket hub',.021,.026,steel,group,[0,0,0]);
    const tooth=new T.BoxGeometry(.012,.013,.009);
    for(let i=0;i<teeth;i++){
      const a=i*2*Math.PI/teeth;
      part('Sprocket tooth',tooth,brass,group,[0,radius*Math.cos(a),radius*Math.sin(a)]).rotation.x=a;
    }
    return group;
  });
  const plates=new T.InstancedMesh(new T.BoxGeometry(.005,.011,1),steel,count*2);
  const pins=new T.InstancedMesh(new T.CylinderGeometry(.005,.005,.031,8),brass,count);
  plates.name='Roller chain side plates';pins.name='Roller chain pins';
  for(const mesh of [plates,pins]){
    machine.add(mesh);mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.frustumCulled=false;
  }
  function chainPoint(s,out){
    s=((s%length)+length)%length;
    let along,across;
    if(s<distance){along=distance-s;across=radius;}
    else if((s-=distance)<Math.PI*radius){
      along=-radius*Math.sin(s/radius);across=radius*Math.cos(s/radius);
    }else if((s-=Math.PI*radius)<distance){along=s;across=-radius;}
    else{
      const a=(s-distance)/radius;
      along=distance+radius*Math.sin(a);across=-radius*Math.cos(a);
    }
    return out.set(1.02,1.12+uy*along-uz*across,.26+uz*along+uy*across);
  }
  const a=new T.Vector3(),b=new T.Vector3(),link=new T.Object3D(),pin=new T.Object3D();
  pin.rotation.z=-Math.PI/2;
  return {handle,turn(angle){
    crank.rotation.x=angle;
    // The wooden sleeve rotates freely under the stationary palm.
    handle.quaternion.setFromAxisAngle(axis,-angle).multiply(gripRest);
    for(const sprocket of sprockets)sprocket.rotation.x=angle+Math.atan2(uy,-uz);
    for(let i=0;i<count;i++){
      const s=i*pitch+radius*angle;
      chainPoint(s,a);chainPoint(s+pitch,b);
      pin.position.copy(a);pin.updateMatrix();pins.setMatrixAt(i,pin.matrix);
      link.position.copy(a).lerp(b,.5);link.scale.z=a.distanceTo(b);
      link.rotation.x=-Math.atan2(b.y-a.y,b.z-a.z);
      for(let side=0;side<2;side++){
        link.position.x=1.02+(side?1:-1)*(.010+.002*(i%2));link.updateMatrix();plates.setMatrixAt(2*i+side,link.matrix);
      }
    }
    pins.instanceMatrix.needsUpdate=plates.instanceMatrix.needsUpdate=true;
  }};
}
