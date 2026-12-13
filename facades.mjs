// Last, conservative check for a possible Hongyadong night facade. Both
// crops must favor the same landmark over every other city. No vote can
// override a veto, a two-city tie or an accepted geometric match.
import {riverPlaces,reviewPlace,possibleEvening} from './place-review.mjs?v=09';
import {facadeLights} from './river.mjs?v=09';

export function facadeCandidate(first,context,pixels){
 const id=riverPlaces[1];
 if(first?.pick!==-1||!possibleEvening(first)||!context?.hasDetail||context.blocked||
    !(context.night>0)||reviewPlace(first,context).riverPair)return false;
 const score=first.scores[id];
 if(score<.44||score-Math.max(...first.scores.filter((_,i)=>i!==id))<.12)return false;
 return facadeLights(pixels);
}

const decoded=new WeakMap();
function references(index){
 if(decoded.has(index))return decoded.get(index);
 const result=[];
 for(const [id,encoded] of Object.entries(index)){
  const bytes=Int8Array.from(atob(encoded),ch=>ch.charCodeAt(0));
  if(bytes.length!==15*1024)throw Error('样图特征不完整');
  for(let i=0;i<bytes.length;i+=1024){
   const crop=bytes.subarray(i,i+1024);
   let norm=0;
   for(let j=0;j<1024;j++)norm+=crop[j]*crop[j];
   if(!norm)throw Error('样图特征为空');
   result.push({crop,scale:1/Math.sqrt(norm),kind:id==='CQN1'?'night':id.startsWith('CQ')?'other':'rival'});
  }
 }
 decoded.set(index,result);
 return result;
}

// Keep one score per source group. Neighboring crops from a single photo
// must never count as corroboration by two different photographs.
export function facadeScores(index,vector){
 if(vector?.length!==1024)return null;
 let sq=0;
 for(let i=0;i<1024;i++)sq+=vector[i]*vector[i];
 if(!Number.isFinite(sq)||sq<=0)return null;
 const factor=1/Math.sqrt(sq),best={night:-1,other:-1,rival:-1};
 for(const {crop,kind,scale} of references(index)){
  let dot=0;
  for(let i=0;i<1024;i++)dot+=crop[i]*vector[i];
  best[kind]=Math.max(best[kind],dot*scale*factor);
 }
 return best;
}
export function supportsFacade(view){
 return !!view&&view.night>=.44&&view.other>=.42&&Math.max(view.night,view.other)>=.50&&
  Math.max(view.night,view.other)-view.rival>=.05;
}
export function agreeOnFacade(whole,center){
 const clear=view=>view.night>=.62&&view.other>=.48&&view.night-view.rival>=.15;
 return supportsFacade(whole)&&supportsFacade(center)&&(clear(whole)||clear(center));
}
