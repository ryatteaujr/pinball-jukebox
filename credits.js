const video=document.querySelector('video'), live=document.querySelector('#live');
const audio=document.querySelector('audio'), transport=document.querySelector('#modelTransport');
const status=document.querySelector('#stageStatus');
let loading,stage,selection=0;
// A host that ignores byte ranges sends the entire file. Reuse that response
// as seekable media; hosts with range support can stream the film normally.
async function prepareFilm(player){
  const source=player.getAttribute('src');
  try{
    const response=await fetch(source,{headers:{Range:'bytes=0-0'}});
    if(response.status===206){
      await response.body?.cancel();
      player.preload='metadata';
      return;
    }
    if(!response.ok)return;
    const blob=await response.blob();
    const resume=!player.paused;
    const time=player.currentTime;
    player.addEventListener('loadedmetadata',()=>{
      if(time)player.currentTime=time;
      if(resume&&!player.hidden){
        player.play().catch(()=>{});
      }
    },{once:true});
    player.preload='metadata';
    player.src=URL.createObjectURL(blob);
  }catch{player.preload='metadata'}
}
prepareFilm(video);
function showMode(mode){
  const model=mode==='model';
  for(const button of document.querySelectorAll('[data-mode]')){
    button.setAttribute('aria-pressed',String(button.dataset.mode===mode));
  }
  video.hidden=model;live.hidden=!model;transport.hidden=!model;
  if(model)video.pause();
  else audio.pause();
  stage?.visible(model);
  if(!model)status.textContent='';
}
async function selectMode(mode){
  const request=++selection;
  showMode(mode);
  if(mode==='film'){status.textContent='';return}
  status.textContent='Loading the Marble Machine…';
  try{
    loading??=import('./entertainer-stage.js?v=marble1').then(module=>module.buildStage(live.querySelector('canvas'),audio));
    stage=await loading;
    if(request!==selection)return;
    stage.visible(true);status.textContent='';
    try{await audio.play()}catch{status.textContent='Use the audio controls to start the performance.'}
  }catch{
    loading=null;
    if(request===selection)status.textContent='The live model could not load. Try again or select Performance film.';
  }
}
for(const button of document.querySelectorAll('[data-mode]')){
  button.addEventListener('click',()=>selectMode(button.dataset.mode));
}
document.querySelector('#front').addEventListener('click',()=>stage?.front());
audio.addEventListener('play',()=>{status.textContent='';video.pause()});
video.addEventListener('play',()=>{audio.pause()});
window.addEventListener('pagehide',()=>{audio.pause();video.pause()});
