// Only the recordings supplied in Pinball_Jukebox_Instrumentals.zip appear here.
export const SONGS = [
  {id:'popcorn',code:'A1',title:'Popcorn',kind:'file',fallbackDuration:82.78,
   url:'./assets/audio/Popcorn_Six_Instrument_Cover.mp3'},
  {id:'entertainer',code:'A2',title:'The Entertainer',kind:'file',fallbackDuration:80.35,
   url:'./assets/audio/The_Entertainer_Six_Instrument_Cover.mp3'},
  {id:'imperial',code:'B1',title:'The Imperial March',kind:'file',fallbackDuration:72.44,
   url:'./assets/audio/The_Imperial_March_Six_Instrument_Cover.mp3'},
  {id:'pokemon',code:'B2',title:'Pokémon Theme',kind:'file',fallbackDuration:58.49,
   url:'./assets/audio/Pokemon_Theme_Six_Instrument_Cover.mp3'}
].map(song=>({...song,subtitle:'Six-instrument cover · local MP3',detail:`${song.title} — six-instrument cover from your supplied ZIP.`}));

export class JukeboxAudio {
  constructor(onChange=()=>{}) {
    this.onChange=onChange;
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
    const resume=this.playing;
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
    if(this.playing)return;
    this.error='';
    try{await this.element.play();this.playing=true}
    catch(error){this.error=`Audio could not start: ${error.message}`}
    this.onChange();
  }
  pause(){this.element.pause();this.playing=false;this.onChange()}
  stop(){this.element.pause();this.element.currentTime=0;this.playing=false;this.onChange()}
  toggle(){return this.playing?this.pause():this.play()}
}
