import {GENERAL,locations,rank} from './core.mjs?v=09';
import {verifyRiver} from './river.mjs?v=09';

// In dim light the two riverside views can look alike even when a strip of
// bright buildings is visible. Neither name wins a tie by display order.
// These are the same thresholds as the manual list and strong full-frame
// recognizer. Never infer a city from brightness or from this pair alone.
export const riverPlaces=['SH','CQ'].map(key=>locations.findIndex(p=>p.key===key));
// The coarse model narrows the search to the two waterfronts. Never
// upgrade a conflict, a blocked frame, or a confirmed location. Verifying
// the same veto and tie logic as the UI matters when raw CQ looks certain.
export function possibleEvening(result){
 if(!result||result.conflict||result.blocked||result.points>=6)return false;
 const {scores,pick}=result;
 if(!Array.isArray(scores)||scores.length!==GENERAL||!scores.every(Number.isFinite))return false;
 const best=Math.max(...scores),top=scores.indexOf(best);
 if(best<.30||!riverPlaces.includes(top))return false;
 return pick===-1||(pick===top&&!(best>=.8&&rank(scores)===pick));
}
export function unresolvedEvening(result,context,readPixels){
 if(!possibleEvening(result)||context?.blocked||!context?.hasDetail||!(context?.night>0))return false;
 return reviewPlace(verifyRiver(result,readPixels),context).pick===-1;
}
export function reviewPlace(result,context){
 if(!result||!context||context.blocked||!(context.night>0)||result.points>=6||result.uncertainRiver)return result;
 const {scores,pick}=result;
 if(!Array.isArray(scores)||scores.length!==GENERAL||!scores.every(Number.isFinite))return result;
 const order=scores.map((score,index)=>({score,index})).sort((a,b)=>b.score-a.score);
 if(!riverPlaces.every(i=>i===order[0].index||i===order[1].index)||order[1].score<.30)return result;
 if(pick>=0&&(!riverPlaces.includes(pick)||(scores[pick]>=.8&&rank(scores)===pick)))return result;
 return {...result,pick:-1,riverPair:true,reason:'两处沿江夜景相似，需手选'};
}
