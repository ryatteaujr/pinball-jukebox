export const SONGS = [
  {id:'popcorn',code:'A1',title:'Popcorn',kind:'file',fallbackDuration:82.78,
   url:'./assets/audio/Popcorn_Six_Instrument_Cover.mp3'},
  {id:'entertainer',code:'A2',title:'Sing, Sing, Sing',kind:'file',fallbackDuration:521.493,
   url:'./assets/audio/Goodman_Sing_Sing_Sing_1937.mp3',subtitle:'Benny Goodman and His Orchestra · 1937',
   detail:'Five broom dancers follow Gene Krupa’s drums in the original two-part recording.'},
  {id:'foggy',code:'B1',title:'Foggy Mountain Breakdown',kind:'file',fallbackDuration:162.43,
   url:'./assets/audio/Foggy_Mountain_Breakdown.mp3',subtitle:'Lester Flatt & Earl Scruggs',
   detail:'Foggy Mountain Breakdown · Lester Flatt & Earl Scruggs · five-string banjo.'},
  {id:'christmas',code:'B2',title:'Linus and Lucy',kind:'file',fallbackDuration:49.62,
   url:'./assets/audio/Linus_and_Lucy_Robot_Trio.mp3',subtitle:'Robot trio with Louie and the Yorkie',
   detail:'Linus and Lucy · Louie and the Yorkie dance with the piano, bass and guitar trio.'}
].map(song=>({subtitle:'Six-instrument cover · local MP3',detail:`${song.title} — six-instrument cover from your supplied ZIP.`,...song}));

export class JukeboxAudio {
  constructor(onChange=()=>{},beforePlay=()=>null) {
    this.onChange=onChange;
    this.beforePlay=beforePlay;
    this.starting=null;
    this.song=SONGS[0];
    this.playing=false;
    this.volume=.68;
    this.error='';
    this.element=new Audio(this.song.url);
    this.element.preload='metadata';
    this.element.volume=this.volume;
    this.element.addEventListener('timeupdate',()=>this.onChange());
    this.element.addEventListener('loadedmetadata',()=>this.onChange());
    this.element.addEventListener('ended',()=>{this.playing=false;this.onChange()});
    this.element.addEventListener('error',()=>{this.playing=false;this.error='Audio file could not be loaded';this.onChange()});
  }
  get duration(){return Number.isFinite(this.element.duration)?this.element.duration:this.song.fallbackDuration}
  get currentTime(){return this.element.currentTime||0}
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
    this.element.src=next.url;
    this.element.load();
    this.element.volume=this.volume;
    this.onChange();
    if(resume)this.play();
  }
  async play(){
    if(this.playing||this.starting)return;
    const request={};
    this.starting=request;
    this.error='';
    try{
      const ready=this.beforePlay(this.song);
      if(ready){
        this.onChange();
        if(!await ready||this.starting!==request)return;
      }
      await this.element.play();
      if(this.starting===request)this.playing=true;
    }catch(error){
      if(this.starting===request)this.error=`Audio could not start: ${error.message}`;
    }finally{
      if(this.starting===request){this.starting=null;this.onChange()}
    }
  }
  pause(){this.starting=null;this.element.pause();this.playing=false;this.onChange()}
  stop(){this.element.currentTime=0;this.pause()}
  toggle(){return this.playing||this.starting?this.pause():this.play()}
}
