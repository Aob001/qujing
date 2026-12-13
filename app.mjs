import {locations,GENERAL,general,nearby,lighting,advice,Stable,crop,silhouette,referenceTarget,lookupOrder} from './core.mjs?v=09';
import {composition,levelHint} from './composition.mjs?v=09';
import {fieldFor,withField,fieldLesson,liveLights} from './field.mjs?v=09';
import {lateral,arrowPath,adjustment} from './adjust.mjs';
import {rankShots} from './ranker.mjs';
import {readTaste,showSuggestions} from './suggestions.mjs?v=09';
import {predict} from './model.mjs?v=09';
import {inspectFrame,composeHint} from './light.mjs?v=09';
import {encode,review,suggestTone} from './tones.mjs?v=09';
import {FrameFeed,RetryGate} from './frames.mjs?v=09';
import {SceneWatch,obscured} from './scene-watch.mjs?v=09';
import {verifyRiver} from './river.mjs?v=09';
import {reviewPlace,riverPlaces} from './place-review.mjs?v=09';
const $=id=>document.getElementById(id),video=document.querySelector('video'),img=$('scene'),sheet=$('sheet');
import db from './cards.mjs?v=09';
const groups=locations.map((l,i)=>i===GENERAL?general:db.cards.filter(c=>c.id.startsWith(l.key)));
let place=0,index=0,source='demo',camera='environment',stream,guide=true,epoch=0,stable=new Stable(),timer,cameraRequest=0;
let fileURL,clearReview,attempt=0,analyzing=false,scanID=0;
const analysisCanvas=document.createElement('canvas');
let reference=null,photoAnalysis=null;
let manual=false,autoTimer,liveWatch=null,report=null,measuredAt=0;
const poseGate=new RetryGate(4),sceneGate=new RetryGate(3);
let step=-1,activeField=null;
let autoTitle='',liveTip='',contextStable=new Stable();
let motionGeneration=0,staleTimer,statusTimer;
let basicTimer,basicVisible=false;
const lesson=()=>fieldLesson(card(),db.lessons[card().id],activeField);
const matching=()=>reference!==null&&source==='live';
const liveCaption='手动拍摄 · 辅助线不会出现在照片里';
const pixelsOf=canvas=>canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);
const playing=()=>video.readyState>=2&&!video.paused&&!video.ended;
const pauseMessage='点快门恢复取景',waitMessage='等待相机画面',accessMessage='请允许浏览器使用摄像头';
let lastPoseFrame=null;
function resumeModels(){
 if(source!=='live'||document.hidden||!guide)return;
 poseGate.resume();sceneGate.resume();
}
window.addEventListener('online',resumeModels);
const feed=new FrameFeed(video,videoStopped,()=>{restoreCaption();resumeModels()});
function interruption(){
 if(source!=='live')return '';
 // Before play() the video element starts paused, even with a healthy
 // camera. Once a frame has arrived, pause wins over low readyState.
 if(video.ended||video.paused&&(video.readyState>=2||Number.isFinite(feed.arrived)))return pauseMessage;
 return feed.waiting||video.readyState<2?waitMessage:'';
}
function showPause(){
 const message=interruption();
 if(!message)return false;
 clearTimeout(statusTimer);statusTimer=null;
 $('caption').textContent=message;
 return true;
}
function restoreCaption(){
 if(source==='live'&&[pauseMessage,waitMessage].includes($('caption').textContent)&&!showPause()){
  $('caption').textContent=defaultCaption();
  if(guide&&[waitMessage,'画面已暂停，点快门恢复'].includes($('hint').textContent)){
   hint(matching()&&!reference.target?'请按参考图手动对齐':'保持画面稳定');
  }
  updateLiveCaption();
 }
}
function canInspect(){
 if(source!=='live'||feed.read()!==null)return true;
 if(!showPause())$('caption').textContent=waitMessage;
 return false;
}
function defaultCaption(){
 if(step===0&&lesson().mark)return source==='demo'?'圆圈是建议位置 · 轻点快门开相机':'圆圈是建议位置，请自行对准地标';
 if(source==='demo')return '轻点快门开启相机 · 左侧导入照片';
 if(matching())return '参考图不会印在照片上';
 if(activeField&&guide)return step<0?activeField.setup:activeField.title+' · '+card().title;
 return source==='live'?liveCaption:'照片仅在本机分析 · 快门开启相机';
}
function offer(p,context,also,heading){
 const field=fieldFor(db,context);
 showSuggestions($('suggestions'),{groups,model:db.ranking,place:p,context,also,heading,
  field:p===GENERAL?field:null,
  select:(region,i,notice,teach)=>select(region,i,notice,region===GENERAL?field:null,teach),
  onReset(){
   if(!liveWatch)return;
   ++scanID;liveWatch.retry();clearSuggestion();
  }
 });
}
function discardReference(){
 reference=null;
 $('reference').getContext('2d').clearRect(0,0,720,960);
}
const card=()=>withField(groups[place][index],activeField);
const label=()=>locations[place];
const fallback=()=>['人物站右侧，给塔留出空间','人物站右侧，双手自然垂下','人物靠右下，举手打招呼','人靠左，留出大殿中轴','靠右侧身，抬手扶发','靠右站立，手臂避开屋檐','人和塔分居两侧','侧身抬手，保留明亮天空','亭子在左，人物在右','右侧叉腰，让开最亮的招牌','背向镜头，留出水面倒影','双手轻合，避开桥线','双手合在身前，留出塔尖','侧身扶发，露出远塔','人物靠右，一手叉腰','人物靠右，塔放左边','双手轻合，脸避开塔灯','举起双手，留出天空','站到右边，向左看','人物居中，双臂放松','站到左边，抬手挥一挥'][place*3+index];
function hint(text,interrupt=false){
 // A stopped or obscured camera takes precedence over a tutorial. Keep
 // the active step so fresh frames can resume it without a second tap.
 const reason=interruption();
 if(reason){interrupt=true;text=reason===pauseMessage?'画面已暂停，点快门恢复':waitMessage}
 const teaching=step>=0&&!interrupt;
 if(interrupt&&step>=0&&!statusTimer)$('caption').textContent=defaultCaption();
 $('hint').textContent=teaching?lesson().steps[step]:text;
 $('hint').classList.toggle('teaching',teaching);
 $('hint').classList.toggle('good',!teaching&&text==='位置和手势已对齐');
 if(!showPause()&&teaching&&source!=='demo'&&step>0&&!statusTimer)$('caption').textContent=text;
}
function updateLiveCaption(){
 if(!showPause()&&!statusTimer&&source==='live'&&guide&&!matching()&&step<0){
  const loading=basicVisible?(poseGate.count?'姿势暂不可用 · 仍可拍照':'姿势加载中 · 可以先拍照'):'';
  const next=autoTitle||liveTip||loading||activeField?.setup||liveCaption;
  if($('caption').textContent!==next)$('caption').textContent=next;
 }
}
function stopBasic(){
 clearTimeout(basicTimer);basicTimer=null;basicVisible=false;
}
// Show an actionable cue even before the first model download completes.
// Only luminance, colour and edges are used here, never guessed body points.
function startBasic(token){
 if(basicTimer!=null||source!=='live'||!guide||step>=0||matching()||report)return;
 let lastTime=-1,previous='',generation=motionGeneration;
 function tick(){
  if(token!==epoch||source!=='live'||!guide||step>=0||matching()||report)return;
  basicTimer=setTimeout(tick,450);
  if(generation!==motionGeneration){previous='';generation=motionGeneration;lastTime=-1}
  let next='';
  const frameId=!document.hidden&&!sheet.open?feed.read():null;
  if(frameId!==null&&frameId!==lastTime){
   lastTime=frameId;
   try{
    const frame=drawFrame(192);
    const context=composition(pixelsOf(frame));
    frame.width=frame.height=0;
    const field=!manual&&place===GENERAL?fieldFor(db,context):null;
    next=context.blocked?'先检查镜头和光线':(field&&liveLights(context))||field?.setup||fallback();
   }catch{ /* Retry a fresh frame without suppressing the shutter. */ }
  }
  if(next&&previous===next){
   if(!basicVisible){basicVisible=true;hint(next);updateLiveCaption()}
  }else if(basicVisible){
   basicVisible=false;
   if(!sheet.open&&playing())hint('保持画面稳定');
   updateLiveCaption();
  }
  previous=next;
 }
 basicTimer=setTimeout(tick,400);
}
function withdrawMotion(){
 if(source!=='live')return;
 ++motionGeneration;
 clearTimeout(staleTimer);stopBasic();
 $('move')?.setAttribute('visibility','hidden');
 stable=new Stable();contextStable=new Stable();liveTip='';
 report=null;measuredAt=0;
 if(guide)hint(matching()&&!reference.target?'请按参考图手动对齐':'保持画面稳定');
 updateLiveCaption();
 startBasic(epoch);
}
function videoStopped(){
 if(source!=='live')return;
 feed.interrupt();
 withdrawMotion();
 liveWatch?.retry();
 clearSuggestion();
 showPause();
}
for(const event of ['waiting','stalled','emptied','pause','ended'])video.addEventListener(event,videoStopped);
video.addEventListener('playing',()=>{if(source==='live'){feed.read();restoreCaption()}});
function guideMotion(people,consistent){
 const eligible=consistent&&guide&&step<0&&!matching()&&!report?.context?.blocked;
 const cue=eligible?lateral(people,card().target):null;
 const move=$('move');
 move?.setAttribute('visibility',cue?'visible':'hidden');
 if(cue&&move){
  const path=arrowPath(cue);
  for(const layer of move.children)layer.setAttribute('d',path);
 }
 if(source!=='live'||!guide||step>=0||matching())return;
 // Field coaching works on the small, local pose-analysis image even when
 // landmark matching is still loading. Never displace a motion correction.
 const field=!manual&&place===GENERAL?fieldFor(db,report?.context):null;
 const lights=field&&liveLights(report?.context);
 const next=eligible&&people?.length<=1&&!people[0]?.partial?
  (!people.length&&lights)||adjustment(report?.context,card().target)||lights||field?.setup||'':'';
 const current=contextStable.update(next,performance.now());
 liveTip=current===next?current:'';
 updateLiveCaption();
}
// A dialog's close event can arrive after the next shutter press. Release
// the old JPEG and its canvas before the next preview can take ownership.
function releaseReview(){
 clearReview?.();
 clearReview=null;
}
function modal(title,html){
 // Each replacement owns a new ID. A dismissed analysis must not mistake
 // a freshly reopened dialog (especially a photo) for its original panel.
 const id=++scanID;
 releaseReview();
 if(!sheet.open&&source==='live'){
  withdrawMotion();
  if(liveWatch){liveWatch.retry();clearSuggestion()}
 }
 $('heading').textContent=title;$('content').innerHTML=html;
 if(!sheet.open)sheet.showModal();
 sheet.scrollTop=0;
 return id;
}
function close(){releaseReview();sheet.close()}
function closeAnalysis(){
 if(!sheet.open||!['识别场景','画面分析','选择景点','挑选拍法'].includes($('heading').textContent))return;
 ++scanID;close();
}
$('close').onclick=close;
sheet.onclick=e=>{if(e.target===sheet){const r=sheet.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()}};
sheet.onclose=()=>{if(sheet.open)return;scanID++;releaseReview();$('content').replaceChildren()};
function details(){
 const c=card();
 return '<div class="meta">'+c.spot+'　/　'+(index+1)+' · 3</div><h1>'+c.title+'</h1>'+
 [['机位',c.place],['姿势',c.pose],['构图',c.frame]].map(([k,v])=>'<div class="tip"><b>'+k+'</b><p>'+v+'</p></div>').join('');
}
function guideInfo(){
 if(matching()){
  modal('参考图仿拍','<p>滑动快门上方的滑块，调节原图的透明度。让人物与原图重合，按快门拍摄。</p><p>'+(reference.target?'已提取人物位置和大小，手势只支持垂手、挥手、扶发、叉腰、双手合拢和上举。':'没有找到完整的单人姿态，当前只显示参考图。')+'</p><small>参考图只在本机内存中短暂使用，不会印在照片上。退出仿拍会清除参考层。</small>');
  return;
 }
 const c=card(),l=label();
 const day=db.gallery[l.key]||[],night=db.evening[l.key]||[];
 const shots=['SH02','CQ02'].includes(c.id)?[...night,...day]:[...day,...night];
const referenceHtml=shots.length?'<div class="gallery"><img id="angle" alt="" decoding="async"><div class="angles"><b id="angleName"></b><button id="angleNext">换张图 ↻</button></div><p id="angleTip" aria-live="polite" hidden></p></div>':'';
 const credit=shots.length?'<small>环境图已等比缩放，具体机位可能不同。<br><a id="author" rel="noreferrer" target="_blank"></a> · <a id="license" target="_blank" rel="noreferrer">许可</a></small>':'';
 const start='<button class="action" id="startLesson">'+(step<0?'三步跟拍 · '+c.title:'结束三步跟拍')+'</button>';
modal('拍摄攻略',start+referenceHtml+details()+'<p>'+c.fallback+'</p>'+credit+'<small>机位未实地复核，请遵守现场规定。位置和手势提示仅供参考，朝向、地标遮挡和表情需要自己确认。<br>图像在本机分析，不上传照片。退出照片模式即释放导入图。<br>MediaPipe · <a href="LICENSE.txt" target="_blank">许可</a> · <a href="NOTICE.txt" target="_blank">声明</a></small>');
 $('startLesson').onclick=()=>{
  step=step<0?0:-1;manual=true;guide=true;close();refresh();
 };
 if(!shots.length)return;
 let n=0;
 const showAngle=()=>{
  const shot=shots[n];
  $('angle').alt=l.name+' · '+shot.caption;
  $('angle').src='media/'+shot.id+'.jpg';
  $('angleName').textContent=(shots.length>1?(n+1)+'/'+shots.length+'　':'')+shot.caption;
  $('angleTip').textContent=shot.tip||'';
  $('angleTip').hidden=!shot.tip;
  $('author').textContent=shot.credit;
  $('author').href='https://commons.wikimedia.org/wiki/File:'+encodeURIComponent(shot.file);
  $('license').href=shot.license;
 };
 $('angleNext').hidden=shots.length<2;
 $('angleNext').onclick=()=>{n=(n+1)%shots.length;showAngle()};
 showAngle();
}
function render(){
 const demo=source==='demo',live=source==='live';
 $('city').textContent=label().name;
 const copying=matching();
 $('details').innerHTML=copying?'<div class="meta">本机参考图</div><h1>照着拍</h1><p>调节参考图透明度，将人物与原图对齐。快门只保存当前相机画面。</p>':details();
 $('outline').innerHTML=copying?'':silhouette(card().target,index);
 $('reference').hidden=!copying||!guide;
 $('blend').hidden=!copying;
 $('options').hidden=copying||step>=0;
 $('lesson').hidden=step<0;
 const marker=step===0?lesson().mark:null;
 $('marker').setAttribute('visibility',marker?'visible':'hidden');
 $('hint').classList.toggle('low',!!marker&&marker.y<.5);
 if(marker){
  $('marker').setAttribute('transform','translate('+marker.x*360+' '+marker.y*480+')');
  $('markName').textContent=marker.label;
 }
 if(step>=0){
  $('prevStep').textContent=step===0?'退出跟拍':'上一步';
  $('stepNumber').textContent=(step+1)+' / 3　'+['机位','姿势','抓拍'][step];
  $('nextStep').textContent=step===2?'完成':'下一步';
 }
 $('imitate').hidden=source!=='photo'||step>=0;
 $('options').innerHTML=groups[place].map((c,i)=>'<button aria-pressed="'+(i===index)+'">'+c.title+'</button>').join('');
 [...$('options').children].forEach((el,i)=>el.onclick=()=>{manual=true;index=i;refresh()});
 if(demo){
  img.src='media/'+(place===GENERAL?'SH':label().key)+'.jpg';
  img.style.objectPosition=place===GENERAL?'50%':label().left;
  img.alt='景点环境示例';
 }
 img.hidden=live;video.hidden=!live;
 $('mode').textContent=demo?'实景参考':copying?'参考仿拍':live?'实时取景':'照片练习';
 $('shot').firstElementChild.toggleAttribute('hidden',live);
 $('shot').style.color=live?'transparent':'#101112';
 $('shot').setAttribute('aria-label',live?'拍照':'打开相机');
 $('caption').textContent=defaultCaption();
 $('recognize').hidden=demo||copying;
 $('leave').hidden=demo;
 $('openCam').lastChild.textContent=live?'拍照':'打开相机';
 $('overlay').toggleAttribute('hidden',!guide);
 $('hint').hidden=!guide;
 $('lines').setAttribute('aria-pressed',String(guide));
 hint(demo?fallback():copying&&!reference.target?'请按参考图手动对齐':'正在准备本机识别…');
}
function refresh(){
 closeAnalysis();
 ++epoch;clearTimeout(timer);clearTimeout(autoTimer);stopBasic();
 liveWatch=null;report=null;measuredAt=0;poseGate.clear();sceneGate.clear();autoTitle='';liveTip='';contextStable=new Stable();
 clearTimeout(staleTimer);clearTimeout(statusTimer);statusTimer=null;
 $('move')?.setAttribute('visibility','hidden');
 $('recognize').lastChild.textContent='识景';
 stable=new Stable();render();
 if(guide&&source!=='demo')loop(epoch);
 startBasic(epoch);
 if(canWatch(epoch))watchScene(epoch);
}
function inspect(canvas,people){
 const pixels=pixelsOf(canvas);
 const result=inspectFrame(pixels,people,!matching()&&['SH02','HZ02','CQ02'].includes(card().id));
 result.context=composition(pixels,people);
 if(result.context.blocked)result.message='先检查镜头和光线';
 else if(!matching())result.message||=levelHint(result.context,card().id);
 return result;
}
// Wait for pose at most once, before rendering selectable rows. Late
// inference must never reorder a list the user is already interacting with.
async function snapshotPeople(frame){
 if(!guide)return null;
 let timeout;
 try{
  return await Promise.race([
   source==='photo'?importedPeople(frame):predict('pose',frame),
   new Promise(resolve=>{timeout=setTimeout(()=>resolve(null),1200)})
  ]);
 }catch{return null}finally{clearTimeout(timeout)}
}
async function meter(){
 if(!canInspect())return;
 const token=epoch;
 let latest=report;
 if(source==='demo'){
  modal('画面分析','<p>打开相机或导入照片后，可按现场光线、构图和人物姿势推荐拍法。</p><div id="suggestions"></div><small>以下是当前拍法的攻略。</small>'+details());
  offer(place,{});
  return;
 }
 if(!latest||source==='live'&&performance.now()-measuredAt>1800){
  const id=modal('画面分析','<p>正在检查光线、人物与背景…</p>');
  const current=()=>id===scanID&&token===epoch&&sheet.open;
  try{
   const frame=drawFrame(360);
   const people=await snapshotPeople(frame);
   if(!current())return;
   latest=inspect(frame,people||[]);
   if(!people){
    latest.context.poseUnavailable=true;
    latest.subject=guide?'本次未获得姿态，可关闭后重试':'辅助线已关闭，未分析人物';
    latest.background='本次未检查头顶背景';
   }
  }catch{if(current())modal('画面分析','<p>请等相机画面稳定后再试。</p>');return}
 }
 const message=latest.message||(latest.dimSilhouette?'检查剪影轮廓是否清晰':'光线合适，看看构图');
 const {tilt,space,diagonal}=latest.context;
 const layout=adjustment(latest.context,matching()?reference.target:card().target)||
  (tilt!=null?(Math.abs(tilt)>=4?'画面有偏斜的长横线，可参考网格调平':'长横线接近水平'):
  (diagonal>.62?'有较明显的斜线，可用来引导视线':space>.55?'上方有较多留白，可保留环境':'可对照网格检查人物与背景'));
 modal('画面分析','<div class="analysis"><h2>'+message+'</h2>'+
 [['光线',latest.exposure],['人物',latest.subject],['背景',latest.background],['构图',layout]]
 .map(([name,value])=>'<div class="tip"><b>'+name+'</b><p>'+value+'</p></div>').join('')+
 '</div>'+(matching()?'':'<div id="suggestions"></div>')+
 '<small>按当前画面估计，横线可能是栏杆或屋檐。'+(!guide?'打开辅助线后可分析人物。':'')+'</small>');
 if(!matching())offer(place,latest.context);
}
$('meter').onclick=meter;
function drawFrame(width){
 if(source==='live'&&!playing())throw Error('实时画面不可用');
 const from=source==='live'?video:img;
 const w=from.videoWidth||from.naturalWidth,h=from.videoHeight||from.naturalHeight;
 if(!w||!h)throw Error('无画面');
 // A photo can still be awaiting inference when the camera starts. Never let
 // the first live frame overwrite a reference being read by the same thread.
 const rect=crop(w,h),canvas=width===384&&source==='live'?analysisCanvas:document.createElement('canvas');
 const cw=width||Math.floor(rect[2]),ch=Math.round(cw/0.75);
 if(canvas.width!==cw||canvas.height!==ch){canvas.width=cw;canvas.height=ch}
 const ctx=canvas.getContext('2d',{willReadFrequently:!!width});
 ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,cw,ch);
 if(source==='live'&&camera==='user'){ctx.translate(canvas.width,0);ctx.scale(-1,1)}
 ctx.drawImage(from,...rect,0,0,canvas.width,canvas.height);
 return canvas;
}
function importedPeople(frame){
 if(!photoAnalysis){
  const pending=predict('pose',frame??drawFrame(384));
  photoAnalysis=pending;
  pending.catch(()=>{if(photoAnalysis===pending)photoAnalysis=null});
 }
 return photoAnalysis;
}
async function loop(token){
 if(token!==epoch||source==='demo'||!guide)return;
 if(analyzing||document.hidden||sheet.open||source==='live'&&!playing()){
  if(source==='live'&&!playing()&&report)videoStopped();
  timer=setTimeout(()=>loop(token),180);return;
 }
 if(source==='live'){
  // Never let a single frame count as several observations. This also
  // covers stalls without a 'waiting' event while readyState stays high.
  if(!poseGate.ready(navigator.onLine)){timer=setTimeout(()=>loop(token),1000);return}
  const serial=feed.read();
  if(serial===null||serial===lastPoseFrame){timer=setTimeout(()=>loop(token),150);return}
  lastPoseFrame=serial;
 }
 analyzing=true;
 const revision=motionGeneration;
 let delay=150;
 try{
  const frame=drawFrame(384);
  const captured=performance.now();
  const people=await (source==='photo'?importedPeople(frame):predict('pose',frame));
  if(token!==epoch||revision!==motionGeneration||source==='live'&&(sheet.open||feed.read()===null))return;
  poseGate.clear();
  if(source==='live'&&performance.now()-captured>1800){withdrawMotion();hint('正在刷新画面…');return}
  report=inspect(frame,people);measuredAt=captured;
  if(source==='live'){
   if(report.context.blocked&&liveWatch){liveWatch.retry();clearSuggestion()}
   stopBasic();
   clearTimeout(staleTimer);
   staleTimer=setTimeout(withdrawMotion,Math.max(0,1800-(performance.now()-captured)));
  }
  const result=composeHint(matching()&&!reference.target?'请按参考图手动对齐':
   advice(people,matching()?reference.target:card().target),report);
  if(report.context.blocked){stable=new Stable();contextStable=new Stable();liveTip=''}
  const tip=source==='live'&&!report.context.blocked?stable.update(result,performance.now()):result;
  hint(tip||'保持画面稳定',report.context.blocked);
  guideMotion(people,tip===result);
 }catch(err){
  if(token===epoch&&revision===motionGeneration){
   clearTimeout(staleTimer);
   hint('识别暂不可用，请参考轮廓');
   guideMotion([],false);
   report=null;stable=new Stable();
   const misses=poseGate.fail();
   delay=misses>=poseGate.limit?1000:900*2**(misses-1);
   stopBasic();startBasic(token);updateLiveCaption();
  }
  console.warn('pose',err);
 }finally{
  analyzing=false;
  if(token===epoch&&guide&&source==='live')timer=setTimeout(()=>loop(token),delay);
 }
}
function select(p,i=0,notice='',field=null,teach=false){
 activeField=p===GENERAL?field:null;
 step=teach&&activeField?0:-1;manual=true;discardReference();place=p;index=i;guide=true;close();refresh();
 if(notice&&!showPause()){
  $('caption').textContent=notice;
  if(source==='live'||activeField)statusTimer=setTimeout(()=>{
   statusTimer=null;
   if(showPause())return;
   if(activeField&&(step===0||source==='photo'))$('caption').textContent=defaultCaption();
   else updateLiveCaption();
  },2800);
 }
}
// A location correction replaces only the candidate group. Keep the small
// measurements on this sheet so a change of place does not retake the photo.
function choose(context,ordering,direct=null){
 const token=epoch;
 const prefs=context?readTaste().taste:null;
 const order=ordering||lookupOrder();
 function byPlace(p){
  if(!sheet.open||token!==epoch)return;
  if(!context){select(p);return}
  modal('挑选拍法','<div id="suggestions"></div><button id="backPlaces" class="wide">换个地点</button>'+
   '<small>根据点识景时的画面重新推荐。选定拍法后再调整取景。</small>');
  offer(p,context);
  $('backPlaces').onclick=()=>choose(context,ordering);
 }
 if(direct!==null){byPlace(direct);return}
 modal('选择景点','<button id="gps" class="action">查找附近景点</button><small id="gpsMessage">'+
 (ordering?'地点按画面相似度排列，请核对。只在点击上方按钮时定位。':
  context?'按刚才的画面推荐。点上方按钮才使用你现在的位置。':'只在点击时读取位置，在本机匹配六个景点。')+'</small>'+
 (!context&&manual&&!matching()?'<button class="wide" id="automatic">恢复后摄自动识景</button>':'')+
 order.map(p=>{
  const l=locations[p];
  const preview=context?rankShots(groups[p],context,db.ranking,prefs)[0]:null;
  const thumb=p===GENERAL?'<span class="generic">3:4</span>':'<img alt="" src="thumb/'+l.key+'.jpg">';
  const title=preview?'<span class="regionName">'+l.name+'<span>试试「'+preview.card.title+'」</span></span>':l.name;
  return '<button class="choice" aria-pressed="'+(place===p)+'">'+thumb+title+'</button>';
 }).join(''));
 if($('automatic'))$('automatic').onclick=()=>{
  activeField=null;step=-1;manual=false;place=GENERAL;index=1;guide=true;close();refresh();
 };
 document.querySelectorAll('.choice').forEach((b,i)=>b.onclick=()=>byPlace(order[i]));
 $('gps').onclick=()=>{
  const msg=$('gpsMessage'),btn=$('gps');
  if(!navigator.geolocation||!isSecureContext){msg.textContent='定位不可用，请手动选择。';return}
  const valid=()=>msg.isConnected&&sheet.open&&!document.hidden&&token===epoch;
  const fail=()=>{if(valid()){btn.disabled=false;msg.textContent='无法定位，请手动选择。'}};
  msg.textContent='寻找附近的景点…';btn.disabled=true;
  try{navigator.geolocation.getCurrentPosition(({coords:c})=>{
   if(!valid())return;
   const p=nearby(c.latitude,c.longitude,c.accuracy);
   btn.disabled=false;
   if(p===-1){msg.textContent='附近没有匹配的攻略，或定位精度不足。可以选择通用人像。';return}
   msg.textContent='根据大致位置推荐，请确认。';btn.textContent='使用 '+locations[p].name;btn.onclick=()=>byPlace(p);
  },fail,{maximumAge:60000,timeout:7500})}catch{fail()}
 };
}
// Only run the scene model when the rear view changes and settles. A manual
// choice always wins. Neither suggestions nor the shutter request location.
function canWatch(token){
 return token===epoch&&!manual&&source==='live'&&!matching()&&guide&&camera!=='user';
}
function clearSuggestion(){
 $('recognize').lastChild.textContent='识景';
 autoTitle='';updateLiveCaption();
}
function watchScene(token){
 const tracker=new SceneWatch();
 liveWatch=tracker;
 let busy=false,shown=null,misses=0,lastFrame=null;
 const sample=()=>drawFrame(24).getContext('2d').getImageData(0,0,24,32).data;
 function forget(){
  tracker.retry();shown=null;misses=0;clearSuggestion();
 }
 function stillSupported(result){
  if(result.pick<0)return true;
  // Only uncertain waterside candidates need an additional full-size read.
  // Small exposure changes can cross the dim-light boundary even though
  // the low-resolution change detector still sees the same composition.
  let pixels;
  function currentPixels(){
   if(pixels)return pixels;
   const fresh=drawFrame(360);
   try{pixels=pixelsOf(fresh);return pixels}finally{fresh.width=fresh.height=0}
  }
  if(result.viewMatch){
   const actual=composition(currentPixels());
   if(actual.blocked||!actual.hasDetail||!(actual.night>0))return false;
  }
  if(result.nightMatch){
   const actual=composition(currentPixels());
   return !actual.blocked&&actual.hasDetail&&actual.night>0;
  }
  if(reviewPlace(result,{night:1}).riverPair){
   const actual=composition(currentPixels());
   if(actual.blocked||reviewPlace(result,actual).riverPair)return false;
  }
  return !verifyRiver(result,currentPixels).uncertainRiver;
 }
 async function tick(){
  if(!canWatch(token))return;
  // Continue tiny change checks while downloads or prediction are pending.
  // Never create a second concurrent scene inference from this watcher.
  autoTimer=setTimeout(tick,550);
  if(!sceneGate.ready(navigator.onLine))return;
  try{
   if(sheet.open||document.hidden)return;
   const serial=feed.read();
   if(serial===null||serial===lastFrame)return;
   lastFrame=serial;
   const view=sample();
   if(obscured(view)){forget();return}
   if(busy){if(!tracker.current(view))forget();return}
   const event=tracker.sample(view,performance.now());
   if(event.changed){shown=null;misses=0;clearSuggestion()}
   if(shown){
    if(stillSupported(shown))misses=0;
    else if(++misses>=2){forget();return}
   }
   if(!event.scan)return;
   const id=scanID;
   const frame=drawFrame(360),context=composition(pixelsOf(frame));
   // Flat frames cannot support a landmark. Leave the watch eligible
   // for a fresh scan when texture returns, even at the same brightness.
   if(context.blocked||!context.hasDetail){forget();return}
   if(report&&performance.now()-measuredAt<900)context.person=report.context.person;
   busy=true;
   let result;
   try{result=reviewPlace(await predict('scene',frame),context)}finally{busy=false}
   const {pick}=result;
   if(!canWatch(token))return;
   sceneGate.clear();
   if(sheet.open||document.hidden||feed.read()===null||id!==scanID){tracker.retry();return}
   const latest=sample();
   if(obscured(latest)||!tracker.current(latest)||!stillSupported(result)){forget();return}
   const field=pick<0?fieldFor(db,context):null;
   if(pick<0&&!field&&!context.person&&Math.abs(context.quietSide)<.5)return;
   const [shot]=rankShots(groups[pick<0?GENERAL:pick],context,db.ranking,readTaste().taste);
   shown=pick>=0?result:null;
   if(pick>=0)$('recognize').lastChild.textContent='像'+locations[pick].name.split(' · ')[1];
   autoTitle=field?'':'试试「'+shot.card.title+'」 · 点左上角确认';
   updateLiveCaption();
  }catch{if(canWatch(token)){forget();sceneGate.fail()}}
 }
 autoTimer=setTimeout(tick,550);
}
async function scan(){
 if(!canInspect())return;
 const token=epoch;
 const knownPhoto=source==='photo'&&guide?report?.context:null;
 const id=modal('识别场景','<p id="progress">正在本机对照六个景点的参考照片…</p>'+
   '<button class="wide" id="quickChoice">直接按当前画面推荐</button>');
 const valid=()=>id===scanID&&token===epoch&&sheet.open;
 try{
  clearSuggestion();
  const frame=drawFrame(360);
  const samePicture=()=>knownPhoto||composition(pixelsOf(frame));
  const show=(pick,context,note='',scores,points=0,pair=false,views=false)=>{
   if(!valid())return;
   if(context.blocked){pick=-1;note='画面太暗或太亮，可先手选景点'}
   const p=pick<0?GENERAL:pick;
   const keep=manual&&place!==GENERAL&&place!==p;
   const compare=pair&&!keep&&!context.blocked;
   const title=note||(pick<0?'未匹配到景点':'画面可能是'+locations[p].name);
   const heading=keep?'已选 '+label().name:pick<0?locations[p].name:title;
   const evidence=pick>=0&&views?'夜景全貌和中间的灯楼与多张参考图相似，请核对地点。':pick>=0&&points>=6?'画面和参考图中的多处细节位置相符，请核对地点。':'对照六个景点的参考图，地点和拍摄条件请以现场为准。';
   modal('识别场景',((keep||pick<0)?'<p>'+title+'</p>':'')+
    (compare?'<div class="placePair" role="group" aria-label="可手选地点，也可直接使用下方通用拍法">'+
     riverPlaces.map(i=>'<button class="pairChoice">'+locations[i].name+'</button>').join('')+
     '<button id="other" aria-label="其他景点或查找附近">其他</button></div>':'')+
    '<div id="suggestions"></div>'+(compare?'':'<button id="other" class="wide">手选景点或查找附近</button>')+
    '<small>'+evidence+'</small>');
   offer(keep?place:p,context,keep?p:undefined,heading);
   if(compare)document.querySelectorAll('.pairChoice').forEach((b,i)=>b.onclick=()=>choose(context,null,riverPlaces[i]));
   const order=!context.blocked&&scores&&Math.max(...scores)>=.3?lookupOrder(scores):null;
   $('other').onclick=()=>choose(context,order);
  };
  $('quickChoice').onclick=()=>show(-1,samePicture(),'已跳过识景，按当前画面推荐');
  const result=await predict('scene',frame).catch(()=>null);
  if(!valid())return;
  if(!result){show(-1,samePicture(),'景点识别暂不可用，可按画面选拍法');return}
  $('progress').textContent='正在分析光线、构图和人物姿势…';
  const people=await snapshotPeople(frame);
  if(!valid())return;
  const context=composition(pixelsOf(frame),people||[]);
  const decision=reviewPlace(result,context);
  const note=decision.uncertainRiver?'楼群细节不足，先按画面推荐':
   decision.riverPair?'地点不确定，可手选或直接拍人像':'';
  show(decision.pick,context,note,decision.uncertainRiver||decision.riverPair||decision.nightMatch||decision.viewMatch?null:decision.scores,decision.points,decision.riverPair,decision.viewMatch);
 }catch(error){
  if(valid()){modal('识别场景','<p>场景模型暂不可用。可以手动选择景点。</p><button class="wide" id="other">选择景点</button>');$('other').onclick=()=>choose()}
  console.warn(error);
 }
}
function release(keepReference=false){
 feed.stop();
 closeAnalysis();
 stopBasic();
 if(activeField){activeField=null;step=-1}
 if(!keepReference)discardReference();
 photoAnalysis=null;
 analysisCanvas.width=analysisCanvas.height=0;
 cameraRequest++;attempt++;stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;
 if(fileURL){URL.revokeObjectURL(fileURL);fileURL=null}
 source='demo';
}
function exit(){
 step=-1;
 release();refresh()
}
function cameraError(err,facing){
 const denied=err?.name==='NotAllowedError';
 modal('未能打开相机','<p>'+(denied?'请在 Safari 的网站设置中允许相机，然后重试。':'请在 Safari 中打开 HTTPS 页面，确认摄像头可用。')+'</p><p>也可以导入一张全身照，试试位置和手势提示。</p><button class="action" id="pick">导入照片</button><button class="wide" id="retry">重试相机</button>');
 $('pick').onclick=()=>{close();$('file').click()};$('retry').onclick=()=>{close();startCamera(facing,!!reference)};
}
async function startCamera(facing,keepReference=false){
 if(!keepReference)discardReference();
 if(!navigator.mediaDevices?.getUserMedia||!isSecureContext){cameraError(null,facing);return}
 if(source==='live'){release(keepReference);refresh()}
 const ticket=++cameraRequest;
 ++attempt;
 $('caption').textContent=accessMessage;
 try{
  const result=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:facing},width:{ideal:1920},height:{ideal:1440}},audio:false});
  if(ticket!==cameraRequest||document.hidden){result.getTracks().forEach(t=>t.stop());return}
  closeAnalysis();
  if(fileURL){
   URL.revokeObjectURL(fileURL);fileURL=null;img.removeAttribute('src');photoAnalysis=null;
   analysisCanvas.width=analysisCanvas.height=0;
   // A lesson explicitly started from a still can continue on the camera.
   // Passive suggestions and imitation overlays must not carry old lighting.
   if(step<0||keepReference)activeField=null;
  }
  stream=result;
  const track=stream.getVideoTracks()[0];
  camera=track.getSettings?.().facingMode||facing;
  track.onended=()=>{if(stream===result)exit()};
  video.style.transform=camera==='user'?'scaleX(-1)':'none';
  if(!manual&&!reference){place=GENERAL;index=1}
  video.srcObject=result;source='live';feed.start();refresh();
  await video.play();
 }catch(err){
  if(ticket!==cameraRequest)return;
  if(stream)exit();else {if(source==='demo')discardReference();refresh()}
  cameraError(err,facing);
 }
}
async function loadPhoto(){
 const file=$('file').files[0];$('file').value='';if(!file)return;
 const url=URL.createObjectURL(file),id=++attempt;
 cameraRequest++;
 try{
  const test=new Image();test.src=url;await test.decode();
  if(attempt!==id){URL.revokeObjectURL(url);return}
  release();step=-1;fileURL=url;source='photo';img.src=url;img.style.objectPosition='50%';img.alt='导入照片';
  if(!manual){place=GENERAL;index=1}
  const seq=attempt;await img.decode();if(attempt===seq)refresh();
 }catch{
  URL.revokeObjectURL(url);
  if(fileURL===url)exit();else if(attempt!==id)return;
  modal('照片无法打开','<p>请换一张 JPEG 或 PNG 格式的全身照。</p>');
 }
}
async function shutter(){
 if(sheet.open)return;
 if(source!=='live'){startCamera('environment');return}
 if(video.paused||video.ended){
  const ticket=cameraRequest;
  try{await video.play()}
  catch{if(ticket===cameraRequest&&source==='live')startCamera(camera,matching())}
  return;
 }
 // A readable last frame is not proof of a live stream. Check only the
 // camera, never model availability, before committing an exposure.
 if(!canInspect())return;
 // Claim the preview immediately. Changes to guidance (including async
 // reference results) must never discard an already exposed photograph.
 modal('拍摄预览','<p id="encoding" role="status">正在生成照片…</p>');
 const slot=$('encoding');
 try{
  const frame=drawFrame();
  const thumb=document.createElement('canvas');thumb.width=60;thumb.height=80;
  const ctx=thumb.getContext('2d');ctx.drawImage(frame,0,0,60,80);
  const recommended=suggestTone(lighting(ctx.getImageData(0,0,60,80).data));
  const blob=await encode(frame,0);
  if(!slot.isConnected||!sheet.open){frame.width=frame.height=0;return}
  modal('拍摄预览','<img class="preview" alt="拍摄结果"><div class="tones" aria-label="滤镜"></div><small></small><button class="action" id="share" hidden>分享或存储图像</button><div class="save"><a class="wide">下载照片</a><button class="wide" id="retake">继续拍摄</button></div>');
  $('retake').onclick=close;
  clearReview=review(frame,blob,recommended,$('content'));
 }catch{if(slot.isConnected&&sheet.open)modal('拍摄未完成','<p>无法生成照片，请稍后再试。</p>')}
}
$('place').onclick=()=>choose();$('help').onclick=guideInfo;
$('lines').onclick=()=>{step=-1;guide=!guide;refresh()};
$('prevStep').onclick=()=>{step=Math.max(-1,step-1);refresh()};
$('nextStep').onclick=()=>{step=step===2?-1:step+1;refresh()};
$('import').onclick=$('openImage').onclick=()=>$('file').click();$('file').onchange=loadPhoto;
$('switch').onclick=()=>startCamera(source==='live'&&camera==='user'?'environment':'user',matching());
$('imitate').onclick=()=>{
 if(source!=='photo'||!img.naturalWidth)return;
 step=-1;
 const ctx=$('reference').getContext('2d');
 ctx.clearRect(0,0,720,960);ctx.drawImage(drawFrame(720),0,0);
 const job={target:null};reference=job;guide=true;
 importedPeople().then(people=>{
  if(reference!==job)return;
  job.target=referenceTarget(people);
  if(job.target&&matching())refresh();
 }).catch(()=>{ /* A transparent overlay still works without a skeleton. */ });
 $('alpha').value='35';$('reference').style.opacity='.35';
 startCamera('environment',true);
};
$('alpha').oninput=()=>{
 $('reference').style.opacity=String(Number($('alpha').value)/100);
 if(!guide){guide=true;refresh()}
};
$('clearRef').onclick=()=>{discardReference();refresh()};
$('shot').onclick=$('openCam').onclick=shutter;$('leave').onclick=exit;$('recognize').onclick=scan;
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden)return;
 cameraRequest++;
 closeAnalysis();
 if(source==='live')exit();
 else if(reference){discardReference();refresh()}
 else if($('caption').textContent===accessMessage)$('caption').textContent=defaultCaption();
});
window.addEventListener('pagehide',()=>{exit();if(sheet.open)close()});
refresh();
