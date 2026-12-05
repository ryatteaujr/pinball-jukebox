import * as THREE from 'three';

// Main melody entrance estimated from the local recording's first G4 attacks.
export const imperialEntry = 4.50;
const start = imperialEntry + .58;
const duration = 32;
const shots = [
  [-.50, .15, 6.85, 1.80],
  [.60, .52, 6.70, 1.74],
  [1.65, .22, 6.80, 1.72],
  [2.60, 1.04, 6.30, 1.65],
  [3.55, .32, 6.90, 1.72],
  [4.65, -.38, 6.80, 1.60],
  [5.40, .43, 6.65, 1.75],
  [Math.PI * 2 - .50, .15, 6.85, 1.80]
];
// Unwrapped azimuths keep each pass continuous through the rear of the model.
const path = new THREE.CatmullRomCurve3(
  shots.map(([yaw, pitch, radius]) => new THREE.Vector3(yaw, pitch, radius)),
  false, 'catmullrom', .35
);
const target = new THREE.Vector3(-.22, 1.8, 0);
const pose = new THREE.Vector3();

export function updateImperialCamera(camera, songId, time, enabled) {
  if (!enabled || songId !== 'imperial' || time < start) return false;
  const elapsed = time - start;
  const cycle = Math.floor(elapsed / duration);
  const phase = (elapsed % duration) / duration;
  // Stop gently at the opening composition before the next circuit.
  const u = phase * phase * (3 - 2 * phase);
  path.getPoint(u, pose);
  const yaw = pose.x + cycle * 2 * Math.PI;
  const flat = pose.z * Math.cos(pose.y);
  const section = Math.min(shots.length - 2, Math.floor(u * (shots.length - 1)));
  const local = u * (shots.length - 1) - section;
  target.y = THREE.MathUtils.lerp(shots[section][3], shots[section + 1][3], local);
  camera.position.set(Math.sin(yaw) * flat, target.y + pose.z * Math.sin(pose.y), Math.cos(yaw) * flat);
  camera.lookAt(target);
  return true;
}
