// After a short burst of failed model loads allow one delayed retry. A
// reconnect or genuine new video delivery can unlock a single earlier
// retry, but never repeatedly fetch assets in a tight loop.
export class RetryGate {
 constructor(limit,now=()=>performance.now()){
  this.limit=limit;this.now=now;this.clear();
 }
 clear(){this.count=0;this.until=0;this.last=0}
 fail(){
  this.last=this.now();
  this.count++;
  if(this.count>=this.limit)this.until=this.count===this.limit?this.last+30000:Infinity;
  return this.count;
 }
 resume(){
  if(this.count>=this.limit)this.until=Math.min(this.until,this.last+5000);
 }
 ready(online=true){return this.count<this.limit||online!==false&&this.now()>=this.until}
}

// A playing MediaStream can have a readable last frame while no new frames
// arrive. Track frame delivery independently of pose, scene and shutter jobs.
// The only retained observations are media times, a serial and a timestamp.
export const frameExpiry=1500;
export class FrameFeed {
 constructor(video,onStall,onResume,now=()=>performance.now()){
  this.video=video;
  this.onStall=onStall;
  this.onResume=onResume;
  this.now=now;
  this.serial=0;
  this.generation=0;
  this.waiting=false;
  this.active=false;
 }
 start(){
  this.stop();
  this.active=true;
  this.waiting=true;
  this.useCallback=false;
  this.media=null;
  this.time=null;
  this.arrived=-Infinity;
  const generation=this.generation,v=this.video;
  const next=()=>{
   if(typeof v.requestVideoFrameCallback!=='function')return;
   try{
    this.ticket=v.requestVideoFrameCallback((_,info)=>{
     if(!this.active||generation!==this.generation)return;
     const stamp=info?.mediaTime;
     if(Number.isFinite(stamp)&&this.playing()){
      this.useCallback=true;
      if(stamp!==this.media){
       this.media=stamp;
       this.accept();
      }
     }
     next();
    });
   }catch{this.useCallback=false}
  };
  next();
  // Some browsers expose the callback API but never deliver it for an
  // incoming camera. Until the first callback, use changing media time.
  this.monitor=setInterval(()=>this.read(),350);
 }
 playing(){
  return this.video.readyState>=2&&!this.video.paused&&!this.video.ended;
 }
 accept(){
  this.arrived=this.now();
  this.serial++;
  if(this.waiting){
   this.waiting=false;
   this.onResume();
  }
 }
 interrupt(){
  if(!this.active)return;
  this.waiting=true;
  this.time=this.video.currentTime;
 }
 read(){
  if(!this.active)return null;
  if(!this.playing()){
   if(!this.waiting){this.interrupt();this.onStall()}
   return null;
  }
  const t=this.video.currentTime;
  if(!this.useCallback&&Number.isFinite(t)&&t!==this.time){
   this.time=t;this.accept();
  }
  if(!this.waiting&&this.now()-this.arrived>frameExpiry){
   this.interrupt();
   this.onStall();
  }
  return this.waiting?null:this.serial;
 }
 stop(){
  this.generation++;
  this.active=false;
  this.waiting=false;
  clearInterval(this.monitor);
  if(this.ticket!=null){
   try{this.video.cancelVideoFrameCallback?.(this.ticket)}catch{ /* Ignore revoked callbacks. */ }
  }
  this.ticket=null;
 }
}
