const c=window.questConfig;
const roles=['mom','dad','grandma'];
const storage='christmas-quest-pages-v1';
const fresh=()=>({step:0,game:false,sub:0,shared:false,part:false,victoryAt:null,ready:false,finished:false});
const load=()=>{try{return JSON.parse(localStorage.getItem(storage))||{}}catch{return {}}};
let db=load(),holding={};
const player=r=>db[r]??=fresh();
const save=()=>localStorage.setItem(storage,JSON.stringify(db));
const norm=s=>String(s??'').trim().toUpperCase().replace(/\s+/g,'').replace(/Ё/g,'Е');
function phase(p){if(p.finished)return 'finished';if(p.ready)return 'final';if(p.victoryAt!==null)return Date.now()-p.victoryAt<5000?'victory':'ready';if(p.part)return 'word';if(p.shared)return 'shared';return 'individual'}
function view(r){const p=player(r),t=c.roles[r].tasks[p.step],ph=phase(p);let task=null;
 if(t){const puzzle=['word','choice','arrows','garland','frost','patience','snowball','snowman','memory','gifts','puzzle'].includes(t.type),pending=puzzle&&!p.game;
 task={title:t.title,type:t.type,puzzle,pending,clue:pending&&t.type!=='frost'?null:(p.sub&&t.secondClue?t.secondClue:t.clue),question:t.question,options:t.options,instruction:t.instruction,hint:pending?t.gameHint:t.hint||'Подумай, какой предмет описан. Если трудно — попроси организатора помочь.',sub:p.sub,photo:t.type==='photo'?c.photo:null}}
 return {phase:ph,players:Object.fromEntries(roles.map(k=>[k,{...player(k),holding:!!holding[k]}])),me:r,task,step:p.step,riddles:Object.fromEntries(roles.map(k=>[k,c.shared[k].clue])),holdProgress:holding[r]?Math.min(1,(Date.now()-holding[r])/5000):0,giftClue:ph==='finished'?c.giftClue:null,message:ph==='finished'?c.messages[r]:null};
}
export async function localApi(path,data){
 const r=data?.role||new URL(path,location.href).searchParams.get('role');
 if(!roles.includes(r))throw Error('Выбери участника');
 let p=player(r),t=c.roles[r].tasks[p.step],ph=phase(p);
 const fail=msg=>{throw Error(msg)};
 switch(path.split('?')[0]){
 case '/api/state':return view(r);
 case '/api/reset-local':db[r]=fresh();delete holding[r];break;
 case '/api/shared-local':if(p.step!==9)fail('Сначала заверши свой маршрут.');p.shared=true;break;
 case '/api/game':if(!t||data.step!==p.step)fail('Задание изменилось');if(t.answer&&norm(data.answer)!==norm(t.answer))fail('Не совсем так. Попробуй ещё раз!');p.game=true;break;
 case '/api/code':
  if(!t||data.step!==p.step)fail('Задание изменилось');
  if(view(r).task.pending)fail('Сначала выполни испытание');
  if(['split','decoy'].includes(t.type)&&p.sub===0){if(norm(data.code)!==norm(t.firstCode))fail('Хм, это не та записка. Проверь код!');p.sub=1;}
  else{if(norm(data.code)!==norm(t.code))fail('Хм, код не подошёл! Попробуй снова.');p.step++;p.sub=0;p.game=false;}break;
 case '/api/part':if(ph!=='shared')fail('Сначала заверши маршрут.');if(norm(data.code)!==norm(c.shared[r].part))fail('Проверь буквы на записке');p.part=true;break;
 case '/api/word':if(ph!=='word')fail('Сначала найди свою часть.');if(norm(data.code)!==norm(c.word))fail('Волшебное слово пока не совпало');p.victoryAt=Date.now();break;
 case '/api/ready':if(ph!=='ready'&&ph!=='final')fail('Подождите немного');p.ready=true;break;
 case '/api/hold':if(ph!=='final'&&ph!=='finished')fail('Сначала соберитесь вместе');if(data.active&&ph==='final'){holding[r]??=Date.now();if(Date.now()-holding[r]>=5000){p.finished=true;delete holding[r]}}else delete holding[r];break;
 default:fail('Не найдено');
 }
 save();return {ok:true,state:view(r)};
}
