// Compare a tiny preview in memory. Weight the edges more heavily so someone
// walking into the middle of the frame is unlikely to trigger a fresh scan.
export function obscured(data){
 if(!data?.length||data.length%4)return true;
 let light=0;
 for(let i=0;i<data.length;i+=4)light+=(54*data[i]+183*data[i+1]+19*data[i+2])>>8;
 const mean=light*4/data.length;
 return mean<7||mean>249;
}
export function difference(a,b){
 if(!a||!b||a.length!==b.length)return Infinity;
 let sum=0,weight=0;
 for(let offset=0;offset<a.length;offset+=4){
  const x=(offset/4)%24,y=Math.floor(offset/96);
  const w=x>=6&&x<18&&y>=9?0.35:1;
  sum+=w*(Math.abs(a[offset]-b[offset])+Math.abs(a[offset+1]-b[offset+1])+Math.abs(a[offset+2]-b[offset+2]));
  weight+=3*w;
 }
 return sum/weight;
}
export class SceneWatch {
 previous=null;scanned=null;lastScan=-Infinity;stableSince=null;
 sample(data,now){
  const changed=difference(this.scanned,data)>26;
  if(changed)this.scanned=null;
  const moving=difference(this.previous,data)>12;
  this.previous=data;
  if(moving)this.stableSince=now;
  const scan=changed&&!moving&&now-this.stableSince>=750&&now-this.lastScan>=5000;
  if(scan){this.lastScan=now;this.scanned=data}
  return {changed,scan};
 }
 current(data){return difference(this.scanned,data)<=26}
 retry(){this.scanned=null}
}
