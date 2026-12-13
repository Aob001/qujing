// These are observable conditions, independent of landmark classification.
// The application retains only the chosen lesson, never its input frame.
export function fieldKey(scene){
 if(!scene||scene.blocked||scene.hasDetail===false)return '';
 if(scene.night>=.32&&['left','right','spread'].includes(scene.lights))return 'lights';
 if(scene.night>=.68)return 'dim';
 if(scene.diagonal>=.66&&(scene.waterline<.68||scene.diagonal>scene.waterline+.06||scene.waterline==null))return 'diagonal';
 if(scene.waterline>=.68)return 'layers';
 if(scene.warm>=.61)return 'warm';
 if(scene.space>=.68)return 'space';
 if(Math.abs(scene.quietSide)>=.52)return 'simple';
 return '';
}

// Direction is transient. A user who keeps a lesson and moves the phone
// should never be asked to follow an old position from the first frame.
export function liveLights(scene){
 if(fieldKey(scene)!=='lights')return '';
 if(scene.lights==='left')return '左侧灯点密，让脸和亮灯错开';
 if(scene.lights==='right')return '右侧灯点密，让脸和亮灯错开';
 return '灯点分散，找一块暗处衬出脸部';
}
export function fieldFor(book,scene){
 const field=book?.fieldGuides?.[fieldKey(scene)];
 return field?.title&&field.setup&&field.place&&field.frame&&field.fallback&&field.moments?.length===3?field:null;
}

// Keep the ranker's pose and all three target coordinates. Only adapt
// the setup, framing and timing of the selected generic portrait.
export function withField(card,field){
 if(!field||!/^ANY[012]$/.test(card.id))return card;
 const {title:spot,place,frame,fallback}=field;
 return {...card,spot,place,frame,fallback};
}
export function fieldLesson(card,base,field){
 if(!field||!/^ANY[012]$/.test(card.id)||base?.steps?.length!==3)return base;
 return {steps:[field.setup,base.steps[1],field.moments[Number(card.id.at(-1))]]};
}
