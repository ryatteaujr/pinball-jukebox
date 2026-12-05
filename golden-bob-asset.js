import * as THREE from 'three';

export const BODICE_RINGS=[
  [.25,.095,.067,.060],[.28,.105,.075,.062],[.34,.125,.085,.068],
  [.42,.151,.110,.078],[.49,.158,.119,.080],[.55,.141,.095,.072],
  [.60,.101,.064,.057],[.62,.086,.057,.052],
];
export function bodiceRadii(y){
  for(let i=1;i<BODICE_RINGS.length;i++)if(y<=BODICE_RINGS[i][0]){
    const a=BODICE_RINGS[i-1],b=BODICE_RINGS[i],t=(y-a[0])/(b[0]-a[0]);
    return [1,2,3].map(j=>THREE.MathUtils.lerp(a[j],b[j],t));
  }
  return BODICE_RINGS.at(-1).slice(1);
}

// Shaped rigid shells on the existing 26-bone dancer rig. Every skirt petal
// and finger segment has a separate pivot so the animation can move it.
export function dressGoldenBob(actor,joints){
  actor.updateMatrixWorld(true);
  const porcelain=new THREE.MeshPhysicalMaterial({color:0xf5eee4,roughness:.19,metalness:.02,clearcoat:.65,clearcoatRoughness:.14});
  const cream=new THREE.MeshPhysicalMaterial({color:0xfff7ea,roughness:.22,clearcoat:.45});
  const red=new THREE.MeshPhysicalMaterial({color:0x850e26,roughness:.20,metalness:.15,clearcoat:.8,side:THREE.DoubleSide});
  const brass=new THREE.MeshStandardMaterial({color:0xc39b5b,roughness:.25,metalness:.82});
  const dark=new THREE.MeshStandardMaterial({color:0x2b2725,roughness:.38,metalness:.48});
  const hair=new THREE.MeshPhysicalMaterial({color:0xb99059,roughness:.25,metalness:.2,clearcoat:.65,side:THREE.DoubleSide});
  const hairLine=new THREE.MeshStandardMaterial({color:0x8b623b,roughness:.3,metalness:.35});
  const hairHighlight=new THREE.MeshStandardMaterial({color:0xd2ad77,roughness:.27,metalness:.26});
  const blush=new THREE.MeshBasicMaterial({color:0xbd6573,transparent:true,opacity:.065,depthWrite:false});
  const eyeWhite=new THREE.MeshStandardMaterial({color:0xf0e9df,roughness:.28});
  const iris=new THREE.MeshStandardMaterial({color:0x5e8290,roughness:.2});
  const ink=new THREE.MeshStandardMaterial({color:0x2a2525,roughness:.3});
  const lips=new THREE.MeshPhysicalMaterial({color:0x9d1832,roughness:.22,clearcoat:.5});
  const sphere=new THREE.SphereGeometry(1,16,12);
  const spaces=new Map();
  const space=bone=>{
    if(!bone.isBone)return bone;
    if(!spaces.has(bone)){
      const group=new THREE.Group();group.name='Golden Bob aligned '+bone.name;
      group.quaternion.copy(bone.getWorldQuaternion(new THREE.Quaternion())).invert();
      bone.add(group);spaces.set(bone,group);
    }
    return spaces.get(bone);
  };
  const add=(parent,name,geometry,material,pos=[0,0,0],scale=[1,1,1])=>{
    const mesh=new THREE.Mesh(geometry,material);
    mesh.name=name;mesh.position.set(...pos);mesh.scale.set(...scale);
    mesh.castShadow=true;mesh.receiveShadow=true;space(parent).add(mesh);return mesh;
  };
  const ell=(parent,name,mat,pos,size)=>add(parent,name,sphere,mat,pos,size);
  const tube=(parent,name,mat,points,radius=.006)=>add(parent,name,
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p))),
      Math.max(12,points.length*4),radius,5,false),mat);
  const disc=(parent,name,mat,pos,radius,axis='z')=>{
    const mesh=add(parent,name,new THREE.CylinderGeometry(radius,radius,.012,16),mat,pos);
    if(axis==='z')mesh.rotation.x=Math.PI/2;
    if(axis==='x')mesh.rotation.z=Math.PI/2;
    return mesh;
  };
  const lathe=(parent,name,mat,profile,pos=[0,0,0])=>add(parent,name,
    new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),20),mat,pos);
  const limb=(bone,child,name,near,mid,far)=>{
    const delta=child.position.clone().applyQuaternion(bone.getWorldQuaternion(new THREE.Quaternion()));
    const len=delta.length();
    const profile=[[near*.75,0],[near,.05*len],[near*.96,.20*len],
      [mid,.48*len],[mid*.92,.67*len],[far,.94*len],[far*.78,len]];
    const mesh=lathe(bone,name,porcelain,profile);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize());
  };
  actor.traverse(node=>{if(node.isSkinnedMesh)node.visible=false;});

  const pelvis=joints.pelvis_ctrl,torso=joints.torso_ctrl,neck=joints.neck,head=joints.head;
  lathe(pelvis,'Golden Bob waist mechanics',dark,[[.095,.15],[.10,.19],[.082,.25],[.10,.31],[.087,.38]]);
  for(const y of [.19,.27,.35]){
    const ring=add(pelvis,'Golden Bob waist ring',new THREE.TorusGeometry(.10,.008,6,24),brass,[0,y,0]);
    ring.rotation.x=Math.PI/2;
  }
  for(const x of [-.055,0,.055])tube(pelvis,'Golden Bob rear spine piston',brass,
    [[x,.14,-.10],[x,.22,-.104],[x,.38,-.095]],.008);
  for(const x of [-.045,0,.045])tube(pelvis,'Golden Bob front waist linkage',dark,
    [[x,.15,.091],[x,.23,.105],[x,.38,.087]],.011);
  const bodiceVertices=[],bodiceFaces=[],sectors=48;
  for(const [y,rx,front,back] of BODICE_RINGS){
    for(let j=0;j<=sectors;j++){
      const theta=2*Math.PI*j/sectors,s=Math.sin(theta),c=Math.cos(theta);
      const x=rx*s;
      const bust=c>0?.012*Math.exp(-Math.pow((Math.abs(x)-.075)/.05,2))
        *Math.exp(-Math.pow((y-.475)/.060,2)):0;
      bodiceVertices.push(x,y,(c>=0?front:back)*c+bust);
    }
  }
  for(let row=0;row<BODICE_RINGS.length-1;row++)for(let j=0;j<sectors;j++){
    const a=row*(sectors+1)+j,b=a+sectors+1;
    bodiceFaces.push(a,b,a+1,a+1,b,b+1);
  }
  const bodiceGeo=new THREE.BufferGeometry();
  bodiceGeo.setAttribute('position',new THREE.Float32BufferAttribute(bodiceVertices,3));
  bodiceGeo.setIndex(bodiceFaces);bodiceGeo.computeVertexNormals();
  add(torso,'Golden Bob red bodice',bodiceGeo,red);
  ell(torso,'Golden Bob rear spine opening',dark,[0,.41,-.088],[.042,.14,.012]);
  for(const x of [-.022,.022])tube(torso,'Golden Bob exposed rear spine rod',brass,
    [[x,.29,-.077],[x,.41,-.092],[x,.55,-.078]],.007);
  for(const x of [-.115,.115])tube(torso,'Golden Bob bodice seam',brass,
    [[x*.76,.27,.067],[x,.41,.070],[x*.9,.54,.059]],.003);
  for(const side of [-1,1]){
    const outline=[[0,.095],[.025,.12],[.10,.105],[.135,.065],[.11,.035],[.04,.07]];
    const shape=new THREE.Shape();shape.moveTo(side*outline[0][0],outline[0][1]);
    for(const [x,z] of outline.slice(1))shape.lineTo(side*x,z);
    shape.closePath();
    const flap=add(torso,'Golden Bob ivory collar',new THREE.ExtrudeGeometry(shape,
      {depth:.008,bevelEnabled:true,bevelSize:.003,bevelThickness:.003,bevelSegments:2}),
      cream,[0,.607,0]);
    flap.rotation.x=Math.PI/2;
  }
  lathe(neck,'Golden Bob segmented neck',dark,[[.037,-.03],[.043,0],[.036,.035],[.043,.07],[.037,.11]]);
  for(const y of [0,.07]){
    const ring=add(neck,'Golden Bob neck brass ring',new THREE.TorusGeometry(.043,.006,6,20),brass,[0,y,0]);
    ring.rotation.x=Math.PI/2;
  }

  // Warm porcelain face with cheek and jaw shaping, recessed sockets and
  // painted-size features. The face points toward the audience (+Z).
  const faceGeo=new THREE.SphereGeometry(1,64,48),vertex=faceGeo.attributes.position;
  const gauss=(x,y,cx,cy,sx,sy)=>Math.exp(-Math.pow((x-cx)/sx,2)-Math.pow((y-cy)/sy,2));
  for(let i=0;i<vertex.count;i++){
    const nx=vertex.getX(i),ny=vertex.getY(i),nz=vertex.getZ(i);
    const jaw=ny<-.12?1-.29*Math.min(1,(-ny-.12)/.88):1;
    const x=nx*.117*jaw,y=ny*.16+.075;
    let z=nz*.107+.01;
    if(nz>.25){
      z-=.019*(gauss(x,y,-.049,.125,.031,.028)+gauss(x,y,.049,.125,.031,.028));
      z+=.025*gauss(x,y,0,.083,.018,.060)+.029*gauss(x,y,0,.042,.023,.021);
      z-=.003*(gauss(x,y,-.015,.023,.008,.006)+gauss(x,y,.015,.023,.008,.006));
      z+=.010*gauss(Math.abs(x),y,.073,.055,.037,.038);
      z+=.010*gauss(x,y,0,-.052,.040,.026);
    }
    vertex.setXYZ(i,x,y,z);
  }
  faceGeo.computeVertexNormals();add(head,'Golden Bob porcelain face',faceGeo,porcelain);
  const eyes=[];
  for(const side of [-1,1]){
    const x=side*.049;
    const cheek=ell(head,'Golden Bob cheek blush',blush,[side*.074,.054,.098],[.028,.014,.002]);
    const socket=new THREE.Group();socket.position.set(x,.124,.094);space(head).add(socket);
    const globe=new THREE.Group();socket.add(globe);
    ell(globe,'Golden Bob inset eye',eyeWhite,[0,0,0],[.028,.016,.012]);
    ell(globe,'Golden Bob iris rim',ink,[0,0,.010],[.012,.013,.003]);
    ell(globe,'Golden Bob iris',iris,[0,0,.012],[.010,.011,.003]);
    ell(globe,'Golden Bob pupil',ink,[0,0,.014],[.004,.006,.002]);
    ell(globe,'Golden Bob eye glint',cream,[-.003,.004,.016],[.0025,.0025,.001]);
    // The lid margins follow the almond-shaped opening. Their outer edges
    // curve back into the porcelain socket, including at either corner.
    function lid(isUpper){
      const cols=16,rows=4,vertices=new Float32Array((cols+1)*(rows+1)*3),indices=[];
      const geo=new THREE.BufferGeometry();
      for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
        const a=r*(cols+1)+c,b=a+cols+1;
        if(isUpper)indices.push(a,a+1,b,b,a+1,b+1);
        else indices.push(a,b,a+1,b,b+1,a+1);
      }
      geo.setIndex(indices);geo.setAttribute('position',new THREE.BufferAttribute(vertices,3));
      const mesh=add(socket,'Golden Bob '+(isUpper?'upper':'lower')+' eyelid',geo,porcelain);
      mesh.frustumCulled=false;
      return margin=>{
        for(let r=0;r<=rows;r++)for(let c=0;c<=cols;c++){
          const u=2*c/cols-1,v=r/rows,arc=Math.sqrt(Math.max(0,1-u*u));
          const y=arc*THREE.MathUtils.lerp(margin,isUpper?.023:-.020,v);
          const z=.0185-.024*u*u-.020*v*v;
          geo.attributes.position.setXYZ(r*(cols+1)+c,u*.031,y,z);
        }
        geo.attributes.position.needsUpdate=true;geo.computeVertexNormals();
      };
    }
    const upper=lid(true),lower=lid(false);
    const brow=tube(head,'Golden Bob painted arched eyebrow',hairLine,
      [[side*.023,.155,.101],[x,.165,.109],[side*.077,.159,.097]],.003);
    eyes.push({socket,globe,upper,lower,cheek,brow});
  }
  // Nested curved ribbons share raised corners, even at the widest laugh.
  function mouthRibbon(name,mat,bounds,depth){
    const count=25,positions=new Float32Array(count*6),indices=[];
    const geo=new THREE.BufferGeometry();
    for(let i=0;i<count-1;i++){const a=2*i;indices.push(a,a+2,a+1,a+1,a+2,a+3)}
    geo.setIndex(indices);
    geo.setAttribute('position',new THREE.BufferAttribute(positions,3));
    const mesh=add(head,name,geo,mat);mesh.frustumCulled=false;
    return (smile,open)=>{
      for(let i=0;i<count;i++){
        const u=i/(count-1)*2-1, curve=1-u*u;
        const mid=.002+(.009+.009*smile)*u*u;
        const [low,high]=bounds(curve,open);
        for(const [j,y] of [low,high].entries()){
          geo.attributes.position.setXYZ(2*i+j,u*(.045+.007*smile),mid+y,.124+depth-.014*u*u);
        }
      }
      geo.attributes.position.needsUpdate=true;geo.computeVertexNormals();
    };
  }
  const mouth=[
    mouthRibbon('Golden Bob smiling mouth',ink,(c,o)=>[-.017*c*o,.007*c*o],0),
    mouthRibbon('Golden Bob cream teeth',cream,(c,o)=>[-.004*c*o,.007*c*o],.001),
    mouthRibbon('Golden Bob upper lip',lips,(c,o)=>[.007*c*o,.007*c*o+.006*c],.002),
    mouthRibbon('Golden Bob lower lip',lips,(c,o)=>[-(.017*o+.005)*c,-.017*o*c],.002)
  ];
  let lastSmile=-1,lastOpen=-1,lastBlink=-1;
  function express(p){
    if(p.smile!==lastSmile || p.mouthOpen!==lastOpen){
      for(const change of mouth)change(p.smile,Math.sqrt(p.mouthOpen));
      lastOpen=p.mouthOpen;
    }
    for(const eye of eyes){
      eye.globe.rotation.set(p.eyePitch,p.eyeYaw,0,'YXZ');
      eye.cheek.position.y=.054+.006*p.smile;
      eye.brow.position.y=.005*p.mouthOpen;
      if(p.blink!==lastBlink || p.smile!==lastSmile){
        eye.upper(.009-.011*p.blink);
        eye.lower(-.012+.004*p.smile+.010*p.blink);
      }
      eye.globe.scale.y=1-.96*p.blink;
    }
    lastSmile=p.smile;lastBlink=p.blink;
  }
  const hairRows=[[-.055,.133,.105,1.0],[0,.155,.12,.89],[.095,.163,.125,.78],
    [.18,.158,.12,.50],[.218,.13,.1,.20],[.242,.081,.069,.08],
    [.255,.035,.031,0],[.263,.012,.011,0]];
  const hairVertices=[],hairIndices=[],columns=40;
  for(let row=0;row<hairRows.length;row++){
    const [y,rx,rz,open]=hairRows[row];
    for(let col=0;col<=columns;col++){
      const angle=open+(2*Math.PI-2*open)*col/columns;
      const wave=1+.035*Math.sin(5*angle+8*y)+.012*Math.sin(9*angle+13*y);
      hairVertices.push(rx*Math.sin(angle)*wave,y,rz*Math.cos(angle)*wave-.018);
    }
  }
  for(let row=0;row<hairRows.length-1;row++)for(let col=0;col<columns;col++){
    const i=row*(columns+1)+col;hairIndices.push(i,i+1,i+columns+1,i+1,i+columns+2,i+columns+1);
  }
  const crown=hairVertices.length/3;hairVertices.push(0,.266,-.018);
  const top=(hairRows.length-1)*(columns+1);
  for(let col=0;col<columns;col++)hairIndices.push(top+col,top+col+1,crown);
  const hairGeo=new THREE.BufferGeometry();
  hairGeo.setAttribute('position',new THREE.Float32BufferAttribute(hairVertices,3));
  hairGeo.setIndex(hairIndices);hairGeo.computeVertexNormals();
  add(head,'Golden Bob bob silhouette',hairGeo,hair);
  const sweepVertices=[],sweepFaces=[],sweepRows=hairRows.slice(3),sweepCols=10;
  for(const [y,rx,rz,open] of sweepRows){
    const edge=Math.max(.002,rx*Math.sin(open));
    for(let j=0;j<=sweepCols;j++){
      const lateral=2*j/sweepCols-1,x=edge*lateral;
      sweepVertices.push(x,y+.006*(1-lateral),
        rz*Math.cos(open)-.018+.013*(1-lateral*lateral));
    }
  }
  for(let row=0;row<sweepRows.length-1;row++)for(let j=0;j<sweepCols;j++){
    const a=row*(sweepCols+1)+j,b=a+sweepCols+1;
    sweepFaces.push(a,b,a+1,a+1,b,b+1);
  }
  const sweepGeo=new THREE.BufferGeometry();
  sweepGeo.setAttribute('position',new THREE.Float32BufferAttribute(sweepVertices,3));
  sweepGeo.setIndex(sweepFaces);sweepGeo.computeVertexNormals();
  add(head,'Golden Bob sculpted side-part sweep',sweepGeo,hair);
  const hem=[];
  for(let k=0;k<=20;k++){
    const angle=1.0+(2*Math.PI-2)*k/20;
    hem.push([.137*Math.sin(angle),-.05,.108*Math.cos(angle)-.018]);
  }
  tube(head,'Golden Bob curled-under bob hem',hair,hem,.021);
  for(const angle of [1.28,1.9,2.75,3.7,4.55,5.12]){
    const points=[];
    for(let k=0;k<9;k++){
      const y=-.035+k*.031,rx=.168-.041*Math.max(0,(y-.14)/.12),
        rz=.132-.036*Math.max(0,(y-.14)/.12);
      const a=angle+.17*Math.sin(k*.55);
      points.push([rx*Math.sin(a),y,rz*Math.cos(a)-.019]);
    }
    tube(head,'Golden Bob sculpted hair wave',hairHighlight,points,.005);
  }
  function hairLock(points,radii){
    const path=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
    const geo=new THREE.TubeGeometry(path,32,1,12,false),positions=geo.attributes.position;
    for(let row=0;row<=32;row++){
      const u=row/32,axis=path.getPointAt(u),index=Math.min(radii.length-2,Math.floor(u*(radii.length-1)));
      const radius=THREE.MathUtils.lerp(radii[index],radii[index+1],u*(radii.length-1)-index);
      for(let j=0;j<=12;j++){
        const i=row*13+j,point=new THREE.Vector3().fromBufferAttribute(positions,i).sub(axis).multiplyScalar(radius).add(axis);
        positions.setXYZ(i,point.x,point.y,point.z);
      }
    }
    geo.computeVertexNormals();add(head,'Golden Bob swept hair lock',geo,hair);
  }
  for(const side of [-1,1])hairLock([[side*.13,.115,.043],[side*.139,.047,.053],
    [side*.134,-.015,.077],[side*.116,-.039,.09],[side*.112,-.031,.095]],
    [.003,.017,.021,.015,.0004]);
  hairLock([[-.119,.183,.059],[-.070,.208,.089],[-.025,.213,.101],[.029,.224,.098],
    [.077,.234,.075],[.101,.217,.063]],[.001,.012,.016,.015,.008,.001]);

  const toes={};
  const fingerControls={L:[],R:[]};
  for(const side of ['L','R']){
    const sign=side==='L'?-1:1;
    const upper=joints['upper_arm.'+side],fore=joints['forearm.'+side];
    const hand=joints['hand.'+side],thigh=joints['upper_leg.'+side];
    const shin=joints['shin.'+side],foot=joints['foot.'+side];
    limb(upper,fore,'Golden Bob upper arm '+side,.044,.039,.032);
    ell(upper,'Golden Bob shoulder joint '+side,dark,[0,0,0],[.039,.04,.039]);
    ell(fore,'Golden Bob elbow hinge '+side,dark,[0,0,0],[.038,.036,.038]);
    disc(fore,'Golden Bob elbow brass disc '+side,brass,[sign*.038,0,0],.021,'x');
    limb(fore,hand,'Golden Bob forearm '+side,.036,.040,.026);
    ell(hand,'Golden Bob wrist mechanics '+side,dark,[0,.026,0],[.033,.035,.032]);
    disc(hand,'Golden Bob wrist cuff '+side,brass,[0,.006,0],.036,'y');
    ell(hand,'Golden Bob porcelain palm '+side,porcelain,[0,-.039,.004],[.054,.073,.033]);
    for(const [index,boneName,offset] of [
      [0,'finger_index.',-.034],[1,'finger_index.',-.016],
      [2,'finger_middle.',.005],[3,'finger_middle.',.025],
      [4,'finger_thumb.',sign*.055]]){
      const bone=joints[boneName+side];
      const root=new THREE.Group();root.name='Golden Bob finger root '+side+index;
      root.position.set(offset,-.004,.008);space(bone).add(root);
      if(index===4)root.rotation.z=sign*.55;
      const lengths=index===4?[.032,.025,.020]:[.036,.030,.026];
      const radii=index===4?[.016,.014,.011]:[.013,.011,.009];
      let parent=root;const hinges=[];
      for(let part=0;part<3;part++){
        const length=lengths[part];
        add(parent,'Golden Bob porcelain finger '+side+index+' part '+part,
          new THREE.CapsuleGeometry(radii[part],Math.max(.003,length-2*radii[part]),4,8),
          porcelain,[0,-length*.5,0]);
        const joint=new THREE.Group();joint.name='Golden Bob finger hinge '+side+index+' part '+part;
        joint.position.y=-length;parent.add(joint);
        ell(joint,'Golden Bob finger brass knuckle',brass,[0,0,0],
          [radii[part]*1.12,radii[part]*1.12,radii[part]*1.12]);
        hinges.push(joint);parent=joint;
      }
      fingerControls[side].push({root,hinges,index});
    }
    limb(thigh,shin,'Golden Bob porcelain thigh '+side,.100,.088,.064);
    ell(shin,'Golden Bob compact knee hinge '+side,dark,[0,0,0],[.068,.052,.068]);
    disc(shin,'Golden Bob brass knee disc '+side,brass,[sign*.068,0,0],.027,'x');
    limb(shin,foot,'Golden Bob porcelain shin '+side,.056,.073,.038);
    ell(foot,'Golden Bob exposed ankle '+side,dark,[0,.045,0],[.038,.055,.038]);
    disc(foot,'Golden Bob ankle brass disc '+side,brass,[sign*.04,.045,0],.022,'x');
    const pivot=new THREE.Group();
    pivot.name='Golden Bob toe hinge '+side;
    pivot.position.set(0,-.064,.095);space(foot).add(pivot);toes[side]=pivot;
    ell(foot,'Golden Bob Mary Jane shoe heel cup '+side,cream,[0,-.035,-.044],[.061,.039,.052]);
    ell(foot,'Golden Bob Mary Jane shoe footbed '+side,dark,[0,-.056,.017],[.065,.011,.082]);
    for(const edge of [-1,1])ell(foot,'Golden Bob Mary Jane shoe collar '+side,cream,
      [edge*.057,-.040,.022],[.010,.018,.074]);
    ell(pivot,'Golden Bob Mary Jane shoe '+side,cream,[0,.028,.044],[.081,.042,.078]);
    ell(pivot,'Golden Bob dark shoe sole toe '+side,dark,[0,-.010,.047],[.078,.009,.072]);
    ell(foot,'Golden Bob dark shoe sole '+side,dark,[0,-.068,.011],[.065,.010,.09]);
    add(foot,'Golden Bob low block heel '+side,new THREE.BoxGeometry(.105,.034,.067),dark,[0,-.085,-.054]);
    const strap=tube(foot,'Golden Bob instep strap '+side,cream,
      [[-.063,-.025,.025],[-.035,.012,.025],[.035,.012,.025],[.063,-.025,.025]],.009);
    strap.geometry.translate(0,0,-.025);strap.scale.z=2.4;strap.position.z=.025;
    disc(foot,'Golden Bob strap button '+side,brass,[sign*.068,-.016,.027],.017,'x');
  }

  const skirt=new THREE.Group();skirt.name='Golden Bob swinging skirt';space(pelvis).add(skirt);
  const petals=[];
  for(let panel=0;panel<8;panel++){
    const direction=panel*Math.PI/4;
    const orientation=new THREE.Group();orientation.name='Golden Bob skirt hinge mount '+panel;
    orientation.rotation.y=direction;
    const hingeRadius=.132+(panel%2===0?.004:-.004);
    orientation.position.set(hingeRadius*Math.sin(direction),.32,hingeRadius*Math.cos(direction));
    skirt.add(orientation);
    const hinge=new THREE.Group();hinge.name='Golden Bob skirt hinge '+panel;
    orientation.add(hinge);petals.push(hinge);
    ell(orientation,'Golden Bob brass petal hinge '+panel,brass,[0,0,0],[.018,.017,.018]);
    const vertices=[],triangles=[],rows=9,cols=8;
    const point=(v,u)=>{
      const lateral=2*u-1;
      const upperBlend=THREE.MathUtils.smoothstep(v,.08,.30);
      const theta=lateral*(.42+.07*upperBlend);
      const radius=.132+.175*(1-Math.exp(-5*v))/(1-Math.exp(-5));
      return [radius*Math.sin(theta),
        -.32*v-.025*Math.pow(v,5)*(1-lateral*lateral),
        radius*Math.cos(theta)-.132];
    };
    for(let row=0;row<=rows;row++)for(let col=0;col<=cols;col++)vertices.push(...point(row/rows,col/cols));
    for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
      const i=row*(cols+1)+col;triangles.push(i,i+cols+1,i+1,i+1,i+cols+1,i+cols+2);
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    geometry.setIndex(triangles);geometry.computeVertexNormals();
    add(hinge,'Golden Bob burgundy skirt petal '+panel,geometry,red);
    const border=[];
    for(let col=0;col<=cols;col++)border.push(point(0,col/cols));
    for(let row=1;row<=rows;row++)border.push(point(row/rows,1));
    for(let col=cols-1;col>=0;col--)border.push(point(1,col/cols));
    for(let row=rows-1;row>=0;row--)border.push(point(row/rows,0));
    border.push(border[0]);tube(hinge,'Golden Bob gold petal rim '+panel,brass,border,.006);
    for(const [v,u] of [[.26,.24],[.26,.74],[.47,.16],[.48,.49],[.48,.84],
      [.68,.28],[.68,.71],[.84,.48]]){
      const pos=point(v,u);pos[2]+=.009;
      ell(hinge,'Golden Bob ivory skirt dot',cream,pos,[.009,.01,.004]);
    }
  }
  const waistband=add(skirt,'Golden Bob gold waistband',
    new THREE.TorusGeometry(.132,.009,7,32),brass,[0,.32,0]);
  waistband.rotation.x=Math.PI/2;
  skirt.express=express;skirt.toes=toes;skirt.petals=petals;skirt.fingers=fingerControls;
  return skirt;
}
