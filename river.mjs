import {locations,rank} from './core.mjs?v=09';
// Reflections and neon easily look alike. For an uncertain Hongyadong
// skyline, look for the wide, textured band of amber facade lights seen in
// the riverside views. This cue can veto a name, never select a city.
export function facadeLights({width,height,data}){
 if(!(width>=96&&height>=128&&data?.length===width*height*4))return false;
 const amber=new Uint16Array(12*16),dark=new Uint16Array(12*16),edges=new Uint16Array(12*16);
 for(let y=0;y<128;y++){
  const row=Math.floor((y+.5)*height/128)*width;
  for(let x=0;x<96;x++){
   const i=(row+Math.floor((x+.5)*width/96))*4;
   const r=data[i],g=data[i+1],b=data[i+2],cell=(y>>3)*12+(x>>3);
   if(r>=140&&g>=70&&r>1.12*g&&g>1.08*b&&r-b>=55){
    amber[cell]++;
    if((x<95&&Math.abs(r-data[i+4])>=35)||(y<127&&Math.abs(r-data[i+width*4])>=35))edges[cell]++;
   }
   if(r+2*g+b<4*90)dark[cell]++;
  }
 }
 // Two neighboring rows cover one eighth of the frame. A single tower,
 // a flat orange sky or isolated specular highlights are insufficient.
 // Require a fifth of the band to be warm highlights, including at least
 // one in ten next to a sharp edge rather than a smooth pool of colour.
 for(let y=0;y<15;y++){
  let columns=0,lit=0,detail=0;
  for(let x=0;x<12;x++){
   const i=y*12+x;
   const lights=amber[i]+amber[i+12];
   lit+=lights;detail+=edges[i]+edges[i+12];
   if(lights>=12&&dark[i]+dark[i+12]>=12)columns++;
  }
  if(columns>=6&&lit*5>=96*16&&detail*10>=lit)return true;
 }
 return false;
}
export function verifyRiver(result,readPixels){
 if(locations[result.pick]?.key!=='CQ'||result.points>=6)return result;
 const {scores,pick}=result;
 if(Array.isArray(scores)&&scores.length===locations.length-1&&scores[pick]>=.8&&rank(scores)===pick)return result;
 try{if(facadeLights(readPixels()))return result}catch{ /* Offer manual selection when pixels are unavailable. */ }
 return {...result,pick:-1,reason:'江景缺少可区分的楼群细节',uncertainRiver:true};
}
