export const SONGS = [
  {id:'popcorn',code:'A1',title:'Popcorn',kind:'file',fallbackDuration:82.78,
   url:'./assets/audio/Popcorn_Six_Instrument_Cover.mp3'},
  {id:'foggy',code:'A2',title:'Foggy Mountain Breakdown',kind:'file',fallbackDuration:162.43,
   url:'./assets/audio/Foggy_Mountain_Breakdown.wav',subtitle:'Lester Flatt & Earl Scruggs',
   detail:'Foggy Mountain Breakdown · Lester Flatt & Earl Scruggs · five-string banjo.'},
  {id:'christmas',code:'B1',title:'Linus and Lucy',kind:'file',fallbackDuration:49.62,
   url:'./assets/audio/Linus_and_Lucy_Robot_Trio.mp3',subtitle:'Robot trio with Louie and the Yorkie',
   detail:'Linus and Lucy · Louie and the Yorkie dance with the piano, bass and guitar trio.'},
  {id:'entertainer',code:'B2',title:'Sing, Sing, Sing',kind:'file',fallbackDuration:125.74,
   url:'./assets/audio/Goodman_Sing_Sing_Sing_Short.mp3?v=slam-cut2',subtitle:'Benny Goodman and His Orchestra · 1937',
   detail:'A 2:06 swing edit that ends on the five broom dancers’ final slam.'}
].map(song=>({subtitle:'Six-instrument cover · local MP3',detail:`${song.title} — six-instrument cover from your supplied ZIP.`,...song}));

export class JukeboxAudio {
  constructor(onChange=()=>{},beforePlay=()=>null,initialId) {
    this.onChange=onChange;
    this.beforePlay=beforePlay;
    this.starting=null;
    this.song=SONGS.find(song=>song.id===initialId)??SONGS[0];
    this.playing=false;
    this.volume=.68;
    this.error='';
    this.element=new Audio();
    this.element.preload='metadata';
    this.element.volume=this.volume;
    this.element.addEventListener('timeupdate',()=>this.onChange());
    this.element.addEventListener('loadedmetadata',()=>{
      if(this.pendingSeek!=null)this.seek(this.pendingSeek);
      this.onChange();
    });
    this.element.addEventListener('ended',()=>{this.playing=false;this.onChange()});
    this.element.addEventListener('error',()=>{this.playing=false;this.error='Audio file could not be loaded';this.onChange()});
    this.loadTrack();
  }
  loadTrack(){
    this.fetchController?.abort();
    const controller=new AbortController();
    this.fetchController=controller;
    this.pendingSeek=null;
    this.element.removeAttribute('src');
    this.element.load();
    if(this.objectURL)URL.revokeObjectURL(this.objectURL);
    this.objectURL=null;
    this.ready=fetch(this.song.url,{signal:controller.signal}).then(async response=>{
      if(!response.ok)throw new Error('Could not load the selected track');
      const blob=await response.blob();
      if(controller.signal.aborted)return false;
      this.objectURL=URL.createObjectURL(blob);
      this.element.src=this.objectURL;
      return true;
    }).catch(error=>{
      if(!controller.signal.aborted){this.error=error.message;this.onChange()}
      return false;
    });
  }
  seek(seconds){
    if(!Number.isFinite(seconds))return;
    const target=Math.max(0,Math.min(this.duration-.05,seconds));
    if(this.element.readyState>=1 && this.objectURL){
      this.pendingSeek=null;
      this.element.currentTime=target;
    }else this.pendingSeek=target;
    this.beforePlay(this.song);
    this.onChange();
  }
  get duration(){return Number.isFinite(this.element.duration)?this.element.duration:this.song.fallbackDuration}
  get currentTime(){return this.pendingSeek??(this.element.currentTime||0)}
  get progress(){return Math.min(1,this.currentTime/this.duration||0)}
  setVolume(value){this.volume=Math.max(0,Math.min(1,value));this.element.volume=this.volume}
  select(id){
    const next=SONGS.find(song=>song.id===id);
    if(!next)return;
    const resume=this.playing||Boolean(this.starting);
    this.starting=null;
    this.element.pause();
    this.playing=false;
    this.song=next;
    this.error='';
    this.loadTrack();
    this.element.volume=this.volume;
    this.onChange();
    if(resume)this.play();
  }
  async play(){
    if(this.playing||this.starting)return;
    const request={};
    if(this.error && (!this.objectURL || this.element.error))this.loadTrack();
    this.starting=request;
    this.error='';
    this.onChange();
    try{
      const ready=this.beforePlay(this.song);
      if(ready){
        if(!await ready||this.starting!==request)return;
      }
      if(!await this.ready||this.starting!==request)return;
      await this.element.play();
      if(this.starting===request)this.playing=true;
    }catch(error){
      if(this.starting===request)this.error=`Audio could not start: ${error.message}`;
    }finally{
      if(this.starting===request){this.starting=null;this.onChange()}
    }
  }
  pause(){this.starting=null;this.element.pause();this.playing=false;this.onChange()}
  stop(){this.pause();this.seek(0)}
  toggle(){return this.playing||this.starting?this.pause():this.play()}
}
