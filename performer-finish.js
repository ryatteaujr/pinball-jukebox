import * as THREE from 'three';

export const indicatorColor = '#ffd39a';

// Local studio reflections keep the nickel and enamel legible as the platter turns.
export function studioReflection() {
  const panel = document.createElement('canvas');
  panel.width = 256;
  panel.height = 128;
  const ctx = panel.getContext('2d');
  const room = ctx.createLinearGradient(0, 0, 0, 128);
  room.addColorStop(0, '#bdb7a8');
  room.addColorStop(.50, '#534f49');
  room.addColorStop(.65, '#342c2a');
  room.addColorStop(1, '#706553');
  ctx.fillStyle = room;
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = '#fff4db';
  ctx.fillRect(23, 18, 23, 48);
  ctx.fillRect(148, 26, 12, 42);
  ctx.fillStyle = '#dce4e2';
  ctx.fillRect(194, 36, 34, 11);
  const env = new THREE.CanvasTexture(panel);
  env.colorSpace = THREE.SRGBColorSpace;
  env.mapping = THREE.EquirectangularReflectionMapping;
  return env;
}

export function applyCabinetFinish(robot) {
  const env = studioReflection();
  const wine = new THREE.Color('#741a30');
  const nickel = new THREE.Color('#c2bbb1');
  const brass = new THREE.Color('#cfb481');
  const finishes = {
    Body: ['#741a30', .28, .23],
    Head: ['#c2bbb1', .77, .23],
    Face: ['#242726', .38, .13],
    Secondary_Body: ['#978e82', .68, .32],
    Hands: ['#ffffff', .45, .27],
    Lights: [indicatorColor, .12, .22]
  };
  robot.traverse(part => {
    const material = part.material;
    const finish = finishes[material?.name];
    if (!finish) return;
    const [color, metalness, roughness] = finish;
    material.color.set(color);
    material.metalness = metalness;
    material.roughness = roughness;
    material.envMap = env;
    if (material.name === 'Hands') {
      // This source mesh includes the limb shells as well as the fingers.
      const skin = part.geometry.attributes.skinIndex;
      const colors = new Float32Array(skin.count * 3);
      for (let i = 0; i < skin.count; i++) {
        const bone = part.skeleton.bones[skin.getX(i)].name;
        let panel = nickel;
        if (/^(upper_leg|forearm)/.test(bone)) panel = wine;
        if (/^(finger|hand)/.test(bone)) panel = brass;
        panel.toArray(colors, i * 3);
      }
      part.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      material.vertexColors = true;
    }
    if (material.name === 'Lights') {
      material.emissive.set(indicatorColor);
      material.emissiveIntensity = .65;
    }
    material.needsUpdate = true;
  });
}
