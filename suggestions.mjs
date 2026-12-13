import {locations} from './core.mjs';
import {rankShots,cleanTaste,learnTaste,styles,style} from './ranker.mjs';

// Only an explicit check on this sheet permits one local update. No event
// history, images, pose, location, scene identifier or guide IDs are stored.
export const tasteKey='framemate.style.counts.v1';
export function readTaste(){
 let raw;
 try{raw=localStorage.getItem(tasteKey)}catch{return {disabled:true}}
 if(!raw)return {taste:null};
 try{return {taste:cleanTaste(JSON.parse(raw)),stored:true}}catch{return {taste:null,stored:true}}
}

export function showSuggestions(container,{groups,model,place,context,also,select,heading,onReset,field}){
 const {taste,stored,disabled}=readTaste();
 const rows=rankShots(groups[place],context,model,taste);
 const quick=field?'<button type="button" id="fieldLesson"><span class="fieldText"><b>'+field.title+' · '+rows[0].card.title+
  '</b><span>'+field.setup+'</span></span><span class="fieldStart">三步跟拍 <span aria-hidden="true">›</span></span></button>':'';
 container.innerHTML=quick+'<div class="rankHeading"><b>'+(heading||locations[place].name)+'</b><span>点选拍法</span></div>'+
  rows.map(({card,reason},i)=>'<button class="ranked" '+(i?'':'id="'+(also!=null?'keepPlace':'use')+'"')+'>'+
   '<span class="rankText"><b>'+card.title+'</b><span>'+reason+'</span></span>'+
   (i?'<span class="chevron" aria-hidden="true">›</span>':'<span class="badge">推荐</span>')+'</button>').join('')+
  '<div class="tasteControls">'+(disabled?'<small>当前浏览器无法保存偏好</small>':
   '<label><input type="checkbox" id="remember">记住这次选择</label>'+
   (stored?'<button id="resetTaste">清除偏好</button>':'<span>仅本机</span>'))+'</div>'+
  '<small class="tasteStatus" role="status">'+(taste?'已参考你在本机记下的偏好。':'')+'</small>';
 const pick=(p,row,teach=false)=>{
  let failed=false,remembered=false;
  if(container.querySelector('#remember')?.checked){
   try{
    const next=learnTaste(readTaste().taste,row.card);
    localStorage.setItem(tasteKey,JSON.stringify(next));remembered=true;
   }catch{failed=true}
  }
  const notice=failed?'已选择拍法，浏览器未能保存偏好':remembered?'本机已记下「'+styles[style(row.card)]+'」偏好':'';
  select(p,row.index,notice,teach);
 };
 const shortcut=container.querySelector('#fieldLesson');
 if(shortcut)shortcut.onclick=()=>pick(place,rows[0],true);
 const checkbox=container.querySelector('#remember');
 if(checkbox)checkbox.onchange=()=>{
  container.querySelector('.tasteStatus').textContent=checkbox.checked?
   '仅本次生效。只增加一类风格的计数，不记录照片或地点。':taste?'已参考你在本机记下的偏好。':'';
 };
 container.querySelectorAll('.ranked').forEach((el,i)=>el.onclick=()=>pick(place,rows[i]));
 if(also!=null){
  const second=rankShots(groups[also],context,model,taste)[0];
  const button=document.createElement('button');
  button.id='use';button.className='wide';
  button.textContent='改用'+locations[also].name+' · '+second.card.title;
  button.onclick=()=>pick(also,second);
  container.append(button);
 }
 const reset=container.querySelector('#resetTaste');
 if(reset)reset.onclick=()=>{
  const msg=container.querySelector('.tasteStatus');
  try{localStorage.removeItem(tasteKey)}
  catch{msg.textContent='未能清除，请检查浏览器设置。';return}
  onReset?.();
  showSuggestions(container,{groups,model,place,context,also,select,heading,onReset,field});
  container.querySelector('.tasteStatus').textContent='偏好已清除，拍法已重新排序。';
 };
}
