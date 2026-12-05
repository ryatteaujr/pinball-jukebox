// Sample the same baked poses that the jukebox displays at each audio time.
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';

registerHooks({resolve(name, context, next) {
  if (name === 'three') {
    return {url: new URL('../vendor/three.module.js', import.meta.url).href, shortCircuit: true};
  }
  return next(name, context);
}});
const {AnimationMixer, Vector3, LoopOnce} = await import('three');
const {GLTFLoader} = await import('../vendor/jsm/loaders/GLTFLoader.js');
const file = readFileSync(new URL('../assets/entertainer-brooms.glb', import.meta.url));
const {scene, animations} = await new GLTFLoader().parseAsync(
  file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '');
const mixer = new AnimationMixer(scene);
const action = mixer.clipAction(animations[0]).setLoop(LoopOnce, 1).play();
action.clampWhenFinished = true;
action.paused = true;
const fps = 24;
const players = Array.from({length: 5}, (_, i) => {
  const root = scene.getObjectByName('Broom_player_' + (i + 1));
  const bones = root.getObjectByProperty('isSkinnedMesh', true).skeleton.bones;
  const feet = ['L', 'R'].map(side => bones.find(b => b.name.startsWith('foot' + side)));
  let brush;
  root.traverse(node => { if (node.name.startsWith('Brush_carrier')) brush = node; });
  if (!brush || feet.some(foot => !foot)) throw Error('Incomplete broom performer ' + (i + 1));
  return {feet, brush, frames: []};
});
const point = new Vector3();
for (let frame = 0; frame <= Math.ceil(animations[0].duration * fps); frame++) {
  action.time = Math.min(frame / fps, animations[0].duration);
  mixer.update(0);
  scene.updateMatrixWorld(true);
  for (const {feet, brush, frames} of players) {
    const row = [];
    for (const foot of feet) row.push(...foot.getWorldPosition(point).toArray());
    for (const end of [-.31, .31]) row.push(...brush.localToWorld(point.set(end, 0, 0)).toArray());
    frames.push(row.map(n => +n.toFixed(5)));
  }
}
process.stdout.write(JSON.stringify({fps, players: players.map(player => player.frames)}));
